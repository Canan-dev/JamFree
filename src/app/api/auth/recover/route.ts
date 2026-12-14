import { NextRequest, NextResponse } from 'next/server';
import { formatE164Phone } from '@/lib/phone';
import {
  clearAuthFailures,
  ensureOwnerProInRedis,
  getUserRecord,
  hashSecret,
  isAuthRateLimited,
  isOwnerPhone,
  isUserProActive,
  isValidPin,
  normalizeRecoveryCode,
  OWNER_PRO_EXPIRES_AT,
  OWNER_PRO_PLAN,
  recordAuthFailure,
  saveUserRecord,
  setSessionCookie,
  verifySecret,
} from '@/lib/pro-auth';
import { getClientIp, parseJsonBodyWithLimit } from '@/lib/security';

export async function POST(req: NextRequest) {
  const parsed = await parseJsonBodyWithLimit<{
    phone?: unknown;
    dialCode?: unknown;
    recoveryCode?: unknown;
    newPin?: unknown;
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
  const rawCode =
    typeof parsed.data.recoveryCode === 'string'
      ? parsed.data.recoveryCode
      : '';
  const rawNewPin =
    typeof parsed.data.newPin === 'string' ? parsed.data.newPin : '';

  const phone = formatE164Phone(dialCode, rawPhone);
  if (!phone) {
    return NextResponse.json(
      { error: 'Enter a valid phone number (e.g. 0768 939 806).' },
      { status: 400 }
    );
  }

  const recoveryCode = normalizeRecoveryCode(rawCode);
  if (recoveryCode.length < 6) {
    return NextResponse.json(
      { error: 'Enter your Backup Recovery Code (e.g. JF-8492-KLA).' },
      { status: 400 }
    );
  }

  if (rawNewPin && !isValidPin(rawNewPin)) {
    return NextResponse.json(
      { error: 'New PIN must be exactly 4 digits.' },
      { status: 400 }
    );
  }

  const ip = getClientIp(req);
  if (await isAuthRateLimited(phone, ip)) {
    return NextResponse.json(
      { error: 'Too many failed recovery attempts. Please wait 15 minutes.' },
      { status: 429 }
    );
  }

  const user = await getUserRecord(phone);
  if (!user) {
    await recordAuthFailure(phone, ip);
    return NextResponse.json(
      { error: 'No JamFree account found for this phone number.' },
      { status: 404 }
    );
  }

  const validCode = await verifySecret(recoveryCode, user.recoveryCodeHash);
  if (!validCode) {
    await recordAuthFailure(phone, ip);
    return NextResponse.json(
      { error: 'Invalid Backup Recovery Code.' },
      { status: 401 }
    );
  }

  let updatedUser = user;
  let pinReset = false;
  if (rawNewPin) {
    const nextPinHash = await hashSecret(rawNewPin.trim());
    updatedUser = {
      ...user,
      pinHash: nextPinHash,
      updatedAt: new Date().toISOString(),
    };
    await saveUserRecord(updatedUser);
    pinReset = true;
  }

  await clearAuthFailures(phone, ip);
  const isOwner = isOwnerPhone(updatedUser.phone);
  if (isOwner) {
    await ensureOwnerProInRedis();
  }
  const isPro = isUserProActive(updatedUser);

  const res = NextResponse.json({
    ok: true,
    isPro,
    ...(isOwner ? { plan: OWNER_PRO_PLAN } : {}),
    expiresAt: isOwner ? OWNER_PRO_EXPIRES_AT : updatedUser.proExpiresAt,
    planType: isOwner ? OWNER_PRO_PLAN : updatedUser.planType,
    phone: updatedUser.phone,
    pinReset,
  });
  setSessionCookie(res, updatedUser.phone);
  return res;
}
