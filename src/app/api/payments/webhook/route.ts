import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  generateRecoveryCode,
  getUserRecord,
  hashSecret,
  orderRedisKey,
  PendingOrderRecord,
  PRO_PLANS,
  ProUserRecord,
  recoveryOnceRedisKey,
  saveUserRecord,
} from '@/lib/pro-auth';
import { redisGetJson, redisSet, redisSetJson, redisSetNx } from '@/lib/redis';

const TX_REPLAY_TTL_SECONDS = 30 * 24 * 60 * 60;
const RECOVERY_ONCE_TTL_SECONDS = 60 * 60;

function verifyNardoSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader) return false;
  const cleanedSig = signatureHeader.trim().replace(/^sha256=/i, '');
  if (!/^[0-9a-f]+$/i.test(cleanedSig)) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const sigBuf = Buffer.from(cleanedSig.toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.NARDOPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json(
      { error: 'Webhook secret not configured' },
      { status: 503 }
    );
  }

  const rawBuf = Buffer.from(await req.arrayBuffer());
  const rawBody = rawBuf.toString('utf8');

  const signature = req.headers.get('x-nardopay-signature');
  if (!verifyNardoSignature(rawBody, signature, webhookSecret)) {
    console.error('NardoPay webhook rejected: Invalid X-NardoPay-Signature');
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const eventVal = String(payload.event ?? payload.type ?? '').toLowerCase();
  if (eventVal === 'webhook.test') {
    return NextResponse.json({ received: true, test: true }, { status: 200 });
  }

  const dataObj =
    payload.data && typeof payload.data === 'object'
      ? (payload.data as Record<string, unknown>)
      : payload;

  const statusVal = String(
    dataObj.status ?? payload.status ?? ''
  ).toLowerCase();

  const isSuccess =
    ['completed', 'paid', 'succeeded', 'success'].includes(statusVal) ||
    [
      'payment.completed',
      'payment.succeeded',
      'charge.succeeded',
      'checkout.session.completed',
    ].includes(eventVal);

  if (!isSuccess) {
    console.log('NardoPay webhook ignored non-success event:', eventVal, statusVal);
    return NextResponse.json({ received: true, ignored: true });
  }

  const metadata =
    (dataObj.metadata as Record<string, unknown> | undefined) ??
    (payload.metadata as Record<string, unknown> | undefined) ??
    {};

  const reference =
    typeof metadata.reference === 'string'
      ? metadata.reference
      : typeof metadata.orderId === 'string'
        ? metadata.orderId
        : typeof metadata.order_id === 'string'
          ? metadata.order_id
          : typeof dataObj.client_reference_id === 'string'
            ? dataObj.client_reference_id
            : typeof payload.client_reference_id === 'string'
              ? payload.client_reference_id
              : typeof dataObj.orderId === 'string'
                ? dataObj.orderId
                : '';

  if (!reference) {
    console.error('NardoPay webhook missing reference. Payload:', rawBody);
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 });
  }

  const transactionId = String(
    dataObj.transaction_id ??
      payload.transaction_id ??
      dataObj.id ??
      payload.id ??
      ''
  ).trim();

  if (transactionId) {
    const firstTime = await redisSetNx(
      `tx:${transactionId}`,
      '1',
      TX_REPLAY_TTL_SECONDS
    );
    if (!firstTime) {
      return NextResponse.json({ received: true, duplicate: true });
    }
  }

  const order = await redisGetJson<PendingOrderRecord>(orderRedisKey(reference));
  if (!order) {
    console.error('NardoPay webhook order not found in Redis:', reference);
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (order.status === 'paid') {
    return NextResponse.json({ received: true, alreadyProcessed: true });
  }

  const paidCurrency = String(
    dataObj.currency ?? payload.currency ?? order.currency ?? 'UGX'
  )
    .trim()
    .toUpperCase();
  const expectedCurrency = (order.currency ?? 'UGX').toUpperCase();
  if (paidCurrency !== expectedCurrency) {
    console.error(
      `NardoPay webhook currency mismatch for ${reference}: received=${paidCurrency}, expected=${expectedCurrency}`
    );
    return NextResponse.json({ error: 'Currency mismatch' }, { status: 400 });
  }

  const expectedAmount = order.amount ?? order.amountUgx ?? 0;
  const paidAmountRaw = dataObj.amount ?? payload.amount;
  const paidAmount =
    typeof paidAmountRaw === 'number'
      ? paidAmountRaw
      : typeof paidAmountRaw === 'string'
        ? Number.parseFloat(paidAmountRaw)
        : NaN;

  if (!Number.isFinite(paidAmount) || Math.round(paidAmount) < expectedAmount) {
    console.error(
      `NardoPay webhook amount mismatch for ${reference}: received=${paidAmountRaw}, expected=${expectedAmount}`
    );
    return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
  }

  const planConfig = PRO_PLANS[order.plan];
  const nowMs = Date.now();
  const existingUser = await getUserRecord(order.phone);
  const baseMs =
    existingUser?.proExpiresAt &&
    new Date(existingUser.proExpiresAt).getTime() > nowMs
      ? new Date(existingUser.proExpiresAt).getTime()
      : nowMs;

  const newExpiresAt = new Date(
    baseMs + planConfig.durationHours * 60 * 60 * 1000
  ).toISOString();

  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashSecret(recoveryCode);
  const nowIso = new Date().toISOString();

  const updatedUser: ProUserRecord = existingUser
    ? {
        ...existingUser,
        recoveryCodeHash,
        proExpiresAt: newExpiresAt,
        planType: order.plan,
        updatedAt: nowIso,
      }
    : {
        phone: order.phone,
        pinHash: order.pinHash,
        recoveryCodeHash,
        proExpiresAt: newExpiresAt,
        planType: order.plan,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  await saveUserRecord(updatedUser);
  await redisSet(
    recoveryOnceRedisKey(order.phone),
    recoveryCode,
    RECOVERY_ONCE_TTL_SECONDS
  );
  await redisSetJson(
    orderRedisKey(reference),
    { ...order, status: 'paid' },
    24 * 60 * 60
  );

  return NextResponse.json({
    received: true,
    orderId: reference,
    recoveryCode,
    proExpiresAt: newExpiresAt,
  });
}
