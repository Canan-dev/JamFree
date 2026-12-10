import { NextRequest, NextResponse } from 'next/server';
import { formatE164Phone } from '@/lib/phone';
import {
  clearAuthFailures,
  generateRecoveryCode,
  getUserRecord,
  hashSecret,
  isAuthRateLimited,
  isUserProActive,
  isValidPin,
  ProUserRecord,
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

  const phone = formatE164Phone(dialCode, rawPhone);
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
      { error: 'Too many failed PIN attempts. Please wait 15 minutes or use your Recovery Code.' },
      { status: 429 }
    );
  }

  const existing = await getUserRecord(phone);
  if (existing) {
    const valid = await verifySecret(rawPin.trim(), existing.pinHash);
    if (!valid) {
      await recordAuthFailure(phone, ip);
      return NextResponse.json(
        { error: 'Incorrect PIN for this phone number.' },
        { status: 401 }
      );
    }

    await clearAuthFailures(phone, ip);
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

  if (mode === 'login') {
    await recordAuthFailure(phone, ip);
    return NextResponse.json(
      { error: 'No JamFree account found for this phone number.' },
      { status: 404 }
    );
  }

  const recoveryCode = generateRecoveryCode();
  const [pinHash, recoveryCodeHash] = await Promise.all([
    hashSecret(rawPin.trim()),
    hashSecret(recoveryCode),
  ]);

  const now = new Date().toISOString();
  const newUser: ProUserRecord = {
    phone,
    pinHash,
    recoveryCodeHash,
    proExpiresAt: null,
    planType: null,
    createdAt: now,
    updatedAt: now,
  };

  await saveUserRecord(newUser);
  await clearAuthFailures(phone, ip);

  const res = NextResponse.json({
    ok: true,
    isPro: false,
    expiresAt: null,
    planType: null,
    phone: newUser.phone,
    recoveryCode,
  });
  setSessionCookie(res, newUser.phone);
  return res;
}
