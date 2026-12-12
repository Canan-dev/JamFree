import { NextRequest, NextResponse } from 'next/server';
import {
  activateProFromOrder,
  getUserRecord,
  isUserProActive,
  orderRedisKey,
  PendingOrderRecord,
  recoveryOnceRedisKey,
  setSessionCookie,
} from '@/lib/pro-auth';
import { redisGet, redisGetJson } from '@/lib/redis';

const NARDOPAY_SESSION_STATUS_URL =
  'https://mczqwqsvumfsneoknlep.supabase.co/functions/v1/get-checkout-session';

export async function GET(req: NextRequest) {
  const ref = (
    req.nextUrl.searchParams.get('ref') ??
    req.nextUrl.searchParams.get('orderId') ??
    ''
  ).trim();

  if (!ref) {
    return NextResponse.json(
      { paid: false, isPro: false, error: 'Missing payment reference' },
      { status: 400 }
    );
  }

  const order = await redisGetJson<PendingOrderRecord>(orderRedisKey(ref));
  if (!order) {
    return NextResponse.json(
      { paid: false, isPro: false, error: 'Order not found' },
      { status: 404 }
    );
  }

  // 1. If webhook already marked this order paid, return active Pro status + recovery code immediately
  if (order.status === 'paid') {
    const user = await getUserRecord(order.phone);
    const recoveryCode = await redisGet(recoveryOnceRedisKey(order.phone));
    const res = NextResponse.json({
      paid: true,
      isPro: isUserProActive(user),
      phone: order.phone,
      planType: user?.planType ?? order.plan,
      expiresAt: user?.proExpiresAt ?? null,
      ...(recoveryCode ? { recoveryCode } : {}),
    });
    setSessionCookie(res, order.phone);
    return res;
  }

  // 2. Otherwise query NardoPay's session/transaction status API in case the webhook hasn't arrived yet
  const apiKey = process.env.NARDOPAY_API_KEY?.trim();
  if (apiKey && order.sessionId) {
    try {
      const checkRes = await fetch(
        `${NARDOPAY_SESSION_STATUS_URL}?session_id=${encodeURIComponent(order.sessionId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: 'application/json',
          },
          cache: 'no-store',
          signal: AbortSignal.timeout(4500),
        }
      );

      if (checkRes.ok) {
        const data = (await checkRes.json()) as {
          status?: string;
          payment_status?: string;
          data?: { status?: string; payment_status?: string };
        };
        const statusVal = String(
          data.payment_status ??
            data.status ??
            data.data?.payment_status ??
            data.data?.status ??
            ''
        ).toLowerCase();

        if (['completed', 'paid', 'succeeded', 'success'].includes(statusVal)) {
          const { recoveryCode, proExpiresAt } = await activateProFromOrder(order);
          const res = NextResponse.json({
            paid: true,
            isPro: true,
            phone: order.phone,
            planType: order.plan,
            expiresAt: proExpiresAt,
            recoveryCode,
          });
          setSessionCookie(res, order.phone);
          return res;
        }
      }
    } catch {
      // Non-fatal: webhook polling will still catch it
    }
  }

  return NextResponse.json({
    paid: false,
    isPro: false,
    status: order.status,
  });
}
