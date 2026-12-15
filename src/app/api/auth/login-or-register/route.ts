import { NextRequest, NextResponse } from 'next/server';
import { formatE164Phone, normalizeUgandanPhone } from '@/lib/phone';
import {
  clearAuthFailures,
  ensureOwnerProInRedis,
  generateRecoveryCode,
  getUserRecord,
  hashSecret,
  isAuthRateLimited,
  isOwnerPhone,
  isUserProActive,
  isValidPin,
  OWNER_PRO_EXPIRES_AT,
  OWNER_PRO_PHONE,
  OWNER_PRO_PLAN,
  ProUserRecord,
  recordAuthFailure,
  saveUserRecord,
  setSessionCookie,
  verifyPlaintextPinConstantTime,
  verifySecret,
} from '@/lib/pro-auth';
import { getClientIp, parseJsonBodyWithLimit } from '@/lib/security';

export async function POST(req: NextRequest) {
  const parsed = await parseJsonBodyWithLimit<{
    phone?: unknown;
    dialCode?: unknown;
    pin?: unknown;
    mode?: unknown;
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
  const mode = parsed.data.mode === 'login' ? 'login' : 'auto';

  const phone =
    normalizeUgandanPhone(rawPhone) || formatE164Phone(dialCode, rawPhone);
  if (!phone) {
    return NextResponse.json(
      { error: 'Enter a valid phone number (e.g. 0768 939 806).' },
      { status: 400 }
    );
  }

  if (!isValidPin(rawPin)) {
    return NextResponse.json(
      { error: 'Security PIN must be exactly 4 digits.' },
      { status: 400 }
    );
  }

  const ip = getClientIp(req);
  if (await isAuthRateLimited(phone, ip)) {
    return NextResponse.json(
      { error: 'Too many failed attempts. Try again in 15 minutes.' },
      { status: 429 }
    );
  }

  const isOwner = isOwnerPhone(phone);
  const envOwnerPin = process.env.OWNER_PIN?.trim() || '';
  const trimmedPin = rawPin.trim();
  const existing = await getUserRecord(phone);
  if (existing) {
    const hashValid = existing.pinHash
      ? await verifySecret(trimmedPin, existing.pinHash)
      : false;
    const envPinValid =
      isOwner &&
      isValidPin(envOwnerPin) &&
      verifyPlaintextPinConstantTime(trimmedPin, envOwnerPin);
    const needsInitialOwnerPinSet =
      isOwner && !existing.pinHash && !isValidPin(envOwnerPin);

    if (!hashValid && !envPinValid && !needsInitialOwnerPinSet) {
      await recordAuthFailure(phone, ip);
      return NextResponse.json(
        { error: 'Incorrect PIN for this phone number.' },
        { status: 401 }
      );
    }

    await clearAuthFailures(phone, ip);
    if (isOwner) {
      const updatedOwner: ProUserRecord = {
        ...existing,
        ...((envPinValid && !hashValid) || needsInitialOwnerPinSet
          ? { pinHash: await hashSecret(trimmedPin) }
          : {}),
        proExpiresAt: OWNER_PRO_EXPIRES_AT,
        planType: OWNER_PRO_PLAN,
        updatedAt: new Date().toISOString(),
      };
      await Promise.all([saveUserRecord(updatedOwner), ensureOwnerProInRedis()]);
      const res = NextResponse.json({
        ok: true,
        isPro: true,
        plan: OWNER_PRO_PLAN,
        expiresAt: OWNER_PRO_EXPIRES_AT,
        planType: OWNER_PRO_PLAN,
        phone: OWNER_PRO_PHONE,
      });
      setSessionCookie(res, OWNER_PRO_PHONE);
      return res;
    }

    const isPro = isUserProActive(existing);
    const res = NextResponse.json({
      ok: true,
      isPro,
      expiresAt: existing.proExpiresAt,
      planType: existing.planType,
      phone: existing.phone,
    });
    setSessionCookie(res, existing.phone);
    return res;
  }

  if (mode === 'login' && !isOwner) {
    await recordAuthFailure(phone, ip);
    return NextResponse.json(
      { error: 'No JamFree account found for this phone number.' },
      { status: 404 }
    );
  }

  if (
    isOwner &&
    isValidPin(envOwnerPin) &&
    !verifyPlaintextPinConstantTime(trimmedPin, envOwnerPin)
  ) {
    await recordAuthFailure(phone, ip);
    return NextResponse.json(
      { error: 'Incorrect PIN for this phone number.' },
      { status: 401 }
    );
  }

  const recoveryCode = generateRecoveryCode();
  const [pinHash, recoveryCodeHash] = await Promise.all([
    hashSecret(trimmedPin),
    hashSecret(recoveryCode),
  ]);

  const now = new Date().toISOString();
  const newUser: ProUserRecord = {
    phone,
    pinHash,
    recoveryCodeHash,
    proExpiresAt: isOwner ? OWNER_PRO_EXPIRES_AT : null,
    planType: isOwner ? OWNER_PRO_PLAN : null,
    createdAt: now,
    updatedAt: now,
  };

  await saveUserRecord(newUser);
  if (isOwner) {
    await ensureOwnerProInRedis();
  }
  await clearAuthFailures(phone, ip);

  const res = NextResponse.json({
    ok: true,
    isPro: isOwner,
    ...(isOwner ? { plan: OWNER_PRO_PLAN } : {}),
    expiresAt: newUser.proExpiresAt,
    planType: newUser.planType,
    phone: newUser.phone,
    recoveryCode,
  });
  setSessionCookie(res, newUser.phone);
  return res;
}
