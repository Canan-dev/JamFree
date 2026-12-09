import { NextRequest, NextResponse } from 'next/server';
import {
  getRequestProStatus,
  recoveryOnceRedisKey,
} from '@/lib/pro-auth';
import { redisDel, redisGet } from '@/lib/redis';

export async function GET(req: NextRequest) {
  try {
    const { isPro, phone, user } = await getRequestProStatus(req);
    if (!phone || !user) {
      return NextResponse.json({
        isPro: false,
        expiresAt: null,
        phone: null,
        planType: null,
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
