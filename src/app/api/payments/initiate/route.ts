import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { formatE164Phone } from '@/lib/phone';
import {
  clearAuthFailures,
  getSessionPhone,
  getUserRecord,
  hashSecret,
  isAuthRateLimited,
  isValidPin,
  orderRedisKey,
  PendingOrderRecord,
  PRO_PLANS,
  ProPlanId,
  recordAuthFailure,
  setSessionCookie,
  verifySecret,
} from '@/lib/pro-auth';
import { redisSetJson } from '@/lib/redis';
import { getClientIp, parseJsonBodyWithLimit } from '@/lib/security';

const ORDER_TTL_SECONDS = 2 * 60 * 60;
const MARZPAY_COLLECT_URL = 'https://wallet.wearemarz.com/api/v1/collect-money';

export const maxDuration = 60;

function hasNonByteStringChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 255) return true;
  }
  return false;
}

export async function POST(req: NextRequest) {
  const marzCredentials = process.env.MARZPAY_API_CREDENTIALS?.trim();
  const webhookSecret = process.env.MARZPAY_WEBHOOK_SECRET?.trim();
  if (!marzCredentials || !webhookSecret) {
    return NextResponse.json(
      { error: 'MarzPay payments are not configured on the server yet.' },
      { status: 503 }
    );
  }
  if (hasNonByteStringChar(marzCredentials)) {
    return NextResponse.json(
      {
        error:
          'Server configuration error: MARZPAY_API_CREDENTIALS contains invalid or masked characters (e.g. "•"). Please re-paste the plain-text Base64 credentials in Vercel.',
      },
      { status: 500 }
    );
  }
  if (hasNonByteStringChar(webhookSecret)) {
    return NextResponse.json(
      {
        error:
          'Server configuration error: MARZPAY_WEBHOOK_SECRET contains invalid or masked characters (e.g. "•"). Please re-paste the plain-text secret in Vercel.',
      },
      { status: 500 }
    );
  }

  const parsed = await parseJsonBodyWithLimit<{
    phone?: unknown;
    dialCode?: unknown;
    pin?: unknown;
    plan?: unknown;
  }>(req);

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status }
    );
  }

  const rawPhone =
    typeof parsed.data.phone === 'string' ? parsed.data.phone : '';
  const dialCode =
    typeof parsed.data.dialCode === 'string' && parsed.data.dialCode.trim()
      ? parsed.data.dialCode.trim()
      : '+256';
  const rawPin = typeof parsed.data.pin === 'string' ? parsed.data.pin : '';
  const rawPlan = typeof parsed.data.plan === 'string' ? parsed.data.plan : '';

  const e164Phone = formatE164Phone(dialCode, rawPhone);
  if (!e164Phone) {
    return NextResponse.json(
      { error: 'Enter a valid phone number (e.g. 0768 939 806).' },
      { status: 400 }
    );
  }

  if (!isValidPin(rawPin)) {
    return NextResponse.json(
      { error: 'Create a 4-digit Security PIN to protect your Pro pass.' },
      { status: 400 }
    );
  }

  if (rawPlan !== 'daily' && rawPlan !== 'weekly' && rawPlan !== 'monthly') {
    return NextResponse.json(
      { error: 'Select a valid pass: daily, weekly, or monthly.' },
      { status: 400 }
    );
  }

  const plan = rawPlan as ProPlanId;
  const amount = PRO_PLANS[plan].amountUgx;
  const ip = getClientIp(req);

  const existingUser = await getUserRecord(e164Phone);
  let pinHash: string;

  if (existingUser) {
    const sessionPhone = getSessionPhone(req);
    if (sessionPhone !== e164Phone) {
      if (await isAuthRateLimited(e164Phone, ip)) {
        return NextResponse.json(
          { error: 'Too many failed PIN attempts. Please wait 15 minutes or use your Recovery Code.' },
          { status: 429 }
        );
      }
      const pinMatches = await verifySecret(rawPin.trim(), existingUser.pinHash);
      if (!pinMatches) {
        await recordAuthFailure(e164Phone, ip);
        return NextResponse.json(
          { error: 'This phone number already has a JamFree account. Enter your existing 4-digit PIN.' },
          { status: 401 }
        );
      }
      await clearAuthFailures(e164Phone, ip);
    }
    pinHash = existingUser.pinHash;
  } else {
    pinHash = await hashSecret(rawPin.trim());
  }

  const reference = crypto.randomUUID();
  const pendingOrder: PendingOrderRecord = {
    reference,
    phone: e164Phone,
    pinHash,
    plan,
    amount,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  await redisSetJson(orderRedisKey(reference), pendingOrder, ORDER_TTL_SECONDS);

  const callbackUrl = `https://jamfree.vercel.app/api/payments/webhook?token=${encodeURIComponent(webhookSecret)}`;
  const relayBaseUrl = process.env.MARZPAY_RELAY_URL?.trim().replace(/\/+$/, '');
  const collectUrl = relayBaseUrl
    ? `${relayBaseUrl}/collect-money`
    : MARZPAY_COLLECT_URL;

  try {
    const marzRes = await fetch(collectUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${marzCredentials}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(relayBaseUrl ? { 'x-relay-secret': webhookSecret } : {}),
      },
      body: JSON.stringify({
        phone_number: e164Phone,
        amount,
        country: 'UG',
        reference,
        description: 'JamFree Pro Pass',
        callback_url: callbackUrl,
      }),
    });

    const rawText = await marzRes.text();
    let marzData: {
      status?: string;
      success?: boolean;
      message?: string;
      error?: string;
      details?: string;
    } = {};
    try {
      marzData = JSON.parse(rawText) as typeof marzData;
    } catch {
      // Non-JSON response
    }

    const explicitFailure =
      marzData.success === false ||
      String(marzData.status ?? '').toLowerCase() === 'error' ||
      String(marzData.status ?? '').toLowerCase() === 'failed';

    if (!marzRes.ok || explicitFailure) {
      const targetLabel = relayBaseUrl ? 'MARZPAY_RELAY_URL' : 'wallet.wearemarz.com';
      console.error(
        `MarzPay collect-money error via ${targetLabel} (HTTP ${marzRes.status}):`,
        rawText
      );
      const specificError =
        marzData.error ||
        marzData.message ||
        marzData.details ||
        (rawText ? rawText.slice(0, 500) : 'Empty response');
      return NextResponse.json(
        {
          error: `${targetLabel} HTTP ${marzRes.status}: ${specificError}`,
          statusCode: marzRes.status,
          upstreamError: specificError,
        },
        { status: marzRes.ok ? 502 : marzRes.status }
      );
    }

    const res = NextResponse.json({
      ok: true,
      reference,
    });
    setSessionCookie(res, e164Phone);
    return res;
  } catch (err) {
    const targetLabel = relayBaseUrl ? 'MARZPAY_RELAY_URL' : 'wallet.wearemarz.com';
    const errMsg = err instanceof Error ? err.message : String(err);
    const causeMsg =
      err instanceof Error && err.cause instanceof Error
        ? ` (${err.cause.message})`
        : '';
    console.error(`MarzPay network error (${targetLabel}):`, err);
    return NextResponse.json(
      {
        error: `Payment gateway error (${targetLabel}): ${errMsg}${causeMsg}`,
      },
      { status: 502 }
    );
  }
}
