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

const PLAN_PRICE_MAP: Record<ProPlanId, number> = {
  daily: 1000,
  weekly: 4500,
  monthly: 14000,
};

export async function POST(req: NextRequest) {
  const apiKey = process.env.NARDOPAY_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'NardoPay payments are not configured on the server yet.' },
      { status: 503 }
    );
  }

  const parsed = await parseJsonBodyWithLimit<{
    fullName?: unknown;
    name?: unknown;
    email?: unknown;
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

  const rawName =
    typeof parsed.data.fullName === 'string'
      ? parsed.data.fullName.trim()
      : typeof parsed.data.name === 'string'
        ? parsed.data.name.trim()
        : '';
  const rawEmail =
    typeof parsed.data.email === 'string' ? parsed.data.email.trim() : '';
  const rawPhone =
    typeof parsed.data.phone === 'string' ? parsed.data.phone : '';
  const dialCode =
    typeof parsed.data.dialCode === 'string' && parsed.data.dialCode.trim()
      ? parsed.data.dialCode.trim()
      : '+256';
  const rawPin = typeof parsed.data.pin === 'string' ? parsed.data.pin : '';
  const rawPlan = typeof parsed.data.plan === 'string' ? parsed.data.plan : '';

  if (rawName.length < 2 || rawName.length > 80) {
    return NextResponse.json(
      { error: 'Enter your full name (e.g. Tamale Canan).' },
      { status: 400 }
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 120) {
    return NextResponse.json(
      { error: 'Enter a valid email address for your receipt.' },
      { status: 400 }
    );
  }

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
  const planConfig = PRO_PLANS[plan];
  const amount = PLAN_PRICE_MAP[plan];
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

  const reference = `jf_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  const pendingOrder: PendingOrderRecord = {
    reference,
    orderId: reference,
    phone: e164Phone,
    name: rawName,
    email: rawEmail,
    pinHash,
    plan,
    amount,
    amountUgx: amount,
    currency: 'UGX',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  await redisSetJson(orderRedisKey(reference), pendingOrder, ORDER_TTL_SECONDS);

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://jamfree.vercel.app'
  ).replace(/\/+$/, '');
  const nardoEndpoint =
    process.env.NARDOPAY_API_URL?.trim() ||
    'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1/create-payment-link-api';

  try {
    const nardoRes = await fetch(nardoEndpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        link_type: 'payment',
        product_name: `JamFree Pro — ${planConfig.name}`,
        amount_mode: 'fixed',
        amount,
        currency: 'UGX',
        description: `JamFree Pro (${planConfig.subtitle})`,
        phone: e164Phone,
        customer_phone: e164Phone,
        redirect_url: `${appUrl}/?payment=success&ref=${encodeURIComponent(reference)}`,
        webhook_url: 'https://jamfree.vercel.app/api/payments/webhook',
        metadata: {
          orderId: reference,
          reference,
          phone: e164Phone,
          plan,
        },
      }),
    });

    const rawText = await nardoRes.text();
    let nardoData: {
      url?: string;
      checkout_url?: string;
      payment_url?: string;
      link?: string;
      link_code?: string;
      payment_link?: { url?: string; checkout_url?: string; link_code?: string };
      data?: {
        url?: string;
        checkout_url?: string;
        payment_url?: string;
        link?: string;
        link_code?: string;
      };
      message?: string;
      error?: string;
      details?: string;
    } = {};
    try {
      nardoData = JSON.parse(rawText) as typeof nardoData;
    } catch {
      // Non-JSON response
    }

    const baseCheckoutUrl =
      nardoData.url ||
      nardoData.checkout_url ||
      nardoData.payment_url ||
      nardoData.link ||
      nardoData.payment_link?.url ||
      nardoData.payment_link?.checkout_url ||
      nardoData.data?.url ||
      nardoData.data?.checkout_url ||
      nardoData.data?.payment_url ||
      nardoData.data?.link;

    if (!nardoRes.ok || !baseCheckoutUrl) {
      console.error(
        `NardoPay create-payment-link error (HTTP ${nardoRes.status}):`,
        rawText
      );
      const specificError =
        nardoData.error ||
        nardoData.message ||
        nardoData.details ||
        (rawText && rawText.length < 300 ? rawText : '') ||
        `NardoPay returned HTTP ${nardoRes.status}`;
      return NextResponse.json(
        { error: specificError },
        { status: nardoRes.ok ? 502 : nardoRes.status }
      );
    }

    let finalCheckoutUrl = baseCheckoutUrl;
    const linkCode =
      nardoData.link_code ||
      nardoData.payment_link?.link_code ||
      nardoData.data?.link_code ||
      baseCheckoutUrl.match(/\/p\/([^/?#]+)/)?.[1];

    if (linkCode) {
      try {
        const sessionEndpoint =
          'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1/create-checkout-session';
        const sessionRes = await fetch(sessionEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            link_code: linkCode,
            amount,
            currency: 'UGX',
            customer: {
              name: rawName,
              email: rawEmail,
              phone: e164Phone,
            },
            client_reference_id: reference,
            order_id: reference,
            customer_id: e164Phone,
            metadata: {
              orderId: reference,
              reference,
              phone: e164Phone,
              name: rawName,
              email: rawEmail,
              plan,
            },
            success_url: `${appUrl}/?payment=success&ref=${encodeURIComponent(reference)}`,
            cancel_url: `${appUrl}/?payment=cancelled`,
          }),
        });
        const sessionRaw = await sessionRes.text();
        if (sessionRes.ok) {
          const sessionData = JSON.parse(sessionRaw) as {
            id?: string;
            session_id?: string;
            url?: string;
            checkout_url?: string;
          };
          const sessionId = sessionData.id || sessionData.session_id;
          if (sessionId) {
            await redisSetJson(
              orderRedisKey(reference),
              { ...pendingOrder, sessionId },
              ORDER_TTL_SECONDS
            );
          }
          const sessionUrl = sessionData.url || sessionData.checkout_url;
          if (sessionUrl) {
            finalCheckoutUrl = sessionUrl;
          }
        } else {
          console.warn(
            `NardoPay create-checkout-session returned HTTP ${sessionRes.status}: ${sessionRaw}`
          );
        }
      } catch (sessionErr) {
        console.error('NardoPay create-checkout-session network error:', sessionErr);
      }
    }

    const res = NextResponse.json({
      ok: true,
      checkoutUrl: finalCheckoutUrl,
      checkout_url: finalCheckoutUrl,
      reference,
      orderId: reference,
    });
    setSessionCookie(res, e164Phone);
    return res;
  } catch (err) {
    console.error('NardoPay network error:', err);
    return NextResponse.json(
      { error: 'Payment gateway unreachable. Please try again.' },
      { status: 502 }
    );
  }
}
