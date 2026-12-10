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
const MARZPAY_TRANSACTIONS_URL = 'https://wallet.wearemarz.com/api/v1/transactions';

function verifyWebhookToken(token: string, secret: string): boolean {
  if (!token || !secret) return false;
  const tokenBuf = Buffer.from(token, 'utf8');
  const secretBuf = Buffer.from(secret, 'utf8');
  if (tokenBuf.length !== secretBuf.length) return false;
  return crypto.timingSafeEqual(tokenBuf, secretBuf);
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function extractString(
  sources: Array<Record<string, unknown> | null>,
  keys: string[]
): string {
  for (const src of sources) {
    if (!src) continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
  }
  return '';
}

function extractNumber(
  sources: Array<Record<string, unknown> | null>,
  keys: string[]
): number {
  for (const src of sources) {
    if (!src) continue;
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string' && val.trim()) {
        const parsed = Number.parseFloat(val.trim());
        if (Number.isFinite(parsed)) return parsed;
      }
    }
  }
  return NaN;
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.MARZPAY_WEBHOOK_SECRET?.trim();
  const marzCredentials = process.env.MARZPAY_API_CREDENTIALS?.trim();
  if (!webhookSecret || !marzCredentials) {
    return NextResponse.json(
      { error: 'MarzPay webhook not configured' },
      { status: 503 }
    );
  }
  if (
    [...webhookSecret].some((ch) => ch.charCodeAt(0) > 255) ||
    [...marzCredentials].some((ch) => ch.charCodeAt(0) > 255)
  ) {
    return NextResponse.json(
      {
        error:
          'Server configuration error: MarzPay env var contains invalid or masked characters.',
      },
      { status: 500 }
    );
  }

  const token = req.nextUrl.searchParams.get('token')?.trim() ?? '';
  if (!verifyWebhookToken(token, webhookSecret)) {
    console.error('MarzPay webhook rejected: Invalid token');
    return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const dataObj = asRecord(payload.data);
  const txObj = asRecord(payload.transaction);
  const dataTxObj = asRecord(dataObj?.transaction);

  const reference = extractString(
    [payload, dataObj, txObj, dataTxObj],
    ['reference', 'tx_ref', 'orderId', 'order_id']
  );

  if (!reference) {
    console.error('MarzPay webhook missing reference');
    return NextResponse.json({ error: 'Missing reference' }, { status: 400 });
  }

  const order = await redisGetJson<PendingOrderRecord>(orderRedisKey(reference));
  if (!order) {
    console.error('MarzPay webhook order not found in Redis:', reference);
    return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  }

  if (order.status === 'paid') {
    return NextResponse.json({ received: true, alreadyProcessed: true });
  }

  // Verify transaction status & amount directly with MarzPay API (or via static-IP relay)
  const relayBaseUrl = process.env.MARZPAY_RELAY_URL?.trim().replace(/\/+$/, '');
  const transactionUrl = `${relayBaseUrl ? `${relayBaseUrl}/transactions` : MARZPAY_TRANSACTIONS_URL}/${encodeURIComponent(reference)}`;

  let verifyData: Record<string, unknown>;
  try {
    const verifyRes = await fetch(
      transactionUrl,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${marzCredentials}`,
          Accept: 'application/json',
          ...(relayBaseUrl ? { 'x-relay-secret': webhookSecret } : {}),
        },
        cache: 'no-store',
      }
    );

    if (!verifyRes.ok) {
      const errText = await verifyRes.text().catch(() => '');
      console.error(
        `MarzPay transaction verification failed (HTTP ${verifyRes.status}) for ${reference}:`,
        errText
      );
      return NextResponse.json(
        { error: 'Failed to verify transaction with MarzPay' },
        { status: 502 }
      );
    }

    verifyData = (await verifyRes.json()) as Record<string, unknown>;
  } catch (err) {
    console.error('MarzPay transaction verification network error:', err);
    return NextResponse.json(
      { error: 'Verification gateway unreachable' },
      { status: 502 }
    );
  }

  const vData = asRecord(verifyData.data);
  const vTx = asRecord(verifyData.transaction);
  const vDataTx = asRecord(vData?.transaction);
  const verifySources = [vDataTx, vTx, vData, verifyData];

  const verifiedStatus = extractString(verifySources, [
    'status',
    'transaction_status',
    'payment_status',
  ]).toLowerCase();

  const isSuccess = [
    'completed',
    'successful',
    'succeeded',
    'success',
    'paid',
  ].includes(verifiedStatus);

  if (!isSuccess) {
    console.log(
      `MarzPay transaction ${reference} not completed yet (status=${verifiedStatus || 'unknown'})`
    );
    return NextResponse.json({
      received: true,
      ignored: true,
      status: verifiedStatus || 'unknown',
    });
  }

  const expectedAmount = order.amount ?? order.amountUgx ?? 0;
  const verifiedAmount = extractNumber(verifySources, ['amount', 'total_amount']);

  if (
    !Number.isFinite(verifiedAmount) ||
    expectedAmount <= 0 ||
    Math.round(verifiedAmount) < expectedAmount
  ) {
    console.error(
      `MarzPay amount mismatch for ${reference}: verified=${verifiedAmount}, expected=${expectedAmount}`
    );
    return NextResponse.json({ error: 'Amount mismatch' }, { status: 400 });
  }

  const firstTime = await redisSetNx(
    `tx:${reference}`,
    '1',
    TX_REPLAY_TTL_SECONDS
  );
  if (!firstTime) {
    return NextResponse.json({ received: true, duplicate: true });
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
    reference,
    recoveryCode,
    proExpiresAt: newExpiresAt,
  });
}
