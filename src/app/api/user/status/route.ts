import { NextRequest, NextResponse } from 'next/server';
import {
  ensureOwnerProInRedis,
  getRequestProStatus,
  isOwnerPhone,
  OWNER_PRO_EXPIRES_AT,
  OWNER_PRO_PHONE,
  OWNER_PRO_PLAN,
  recoveryOnceRedisKey,
  setSessionCookie,
} from '@/lib/pro-auth';
import { redisDel, redisGet } from '@/lib/redis';

export async function GET(req: NextRequest) {
  try {
    const requestedPhone =
      req.nextUrl.searchParams.get('phone') ||
      req.headers.get('x-jamfree-phone') ||
      '';

    if (isOwnerPhone(requestedPhone)) {
      await ensureOwnerProInRedis();
      const res = NextResponse.json({
        isPro: true,
        plan: OWNER_PRO_PLAN,
        expiresAt: OWNER_PRO_EXPIRES_AT,
        phone: OWNER_PRO_PHONE,
        planType: OWNER_PRO_PLAN,
      });
      setSessionCookie(res, OWNER_PRO_PHONE);
      return res;
    }

    const { isPro, phone, user } = await getRequestProStatus(req);
    if (!phone || !user) {
      return NextResponse.json({
        isPro: false,
        expiresAt: null,
        phone: null,
        planType: null,
      });
    }

    if (isOwnerPhone(phone)) {
      await ensureOwnerProInRedis();
      return NextResponse.json({
        isPro: true,
        plan: OWNER_PRO_PLAN,
        expiresAt: OWNER_PRO_EXPIRES_AT,
        phone: OWNER_PRO_PHONE,
        planType: OWNER_PRO_PLAN,
      });
    }

    let recoveryCode: string | undefined;
    if (isPro) {
      const onceKey = recoveryOnceRedisKey(phone);
      const pendingCode = await redisGet(onceKey);
      if (pendingCode) {
        recoveryCode = pendingCode;
        await redisDel(onceKey);
      }
    }

    return NextResponse.json({
      isPro,
      expiresAt: user.proExpiresAt,
      phone: user.phone,
      planType: user.planType,
      ...(recoveryCode ? { recoveryCode } : {}),
    });
  } catch {
    return NextResponse.json({
      isPro: false,
      expiresAt: null,
      phone: null,
      planType: null,
    });
  }
}
