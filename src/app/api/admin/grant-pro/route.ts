import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  generateRecoveryCode,
  getUserRecord,
  hashSecret,
  isValidPin,
  normalizeUgandanPhone,
  ProUserRecord,
  saveUserRecord,
} from '@/lib/pro-auth';
import { parseJsonBodyWithLimit } from '@/lib/security';

function isAuthorizedAdmin(req: NextRequest): boolean {
  const expectedKey = process.env.ADMIN_PUSH_KEY?.trim();
  if (!expectedKey) return false;

  const headerKey = req.headers.get('x-admin-push-key')?.trim() ?? '';
  if (!headerKey) return false;

  const a = Buffer.from(headerKey, 'utf8');
  const b = Buffer.from(expectedKey, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedAdmin(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const parsed = await parseJsonBodyWithLimit<{
    phone?: unknown;
    pin?: unknown;
    days?: unknown;
  }>(req);

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status }
    );
  }

  const rawPhone =
    typeof parsed.data.phone === 'string' ? parsed.data.phone : '';
  const rawPin = typeof parsed.data.pin === 'string' ? parsed.data.pin : '';
  const rawDays =
    typeof parsed.data.days === 'number'
      ? parsed.data.days
      : typeof parsed.data.days === 'string'
        ? Number.parseInt(parsed.data.days, 10)
        : 30;

  const phone = normalizeUgandanPhone(rawPhone);
  if (!phone) {
    return NextResponse.json(
      { error: 'Invalid Ugandan phone number (e.g. 0783759306 or +256783759306).' },
      { status: 400 }
    );
  }

  if (!isValidPin(rawPin)) {
    return NextResponse.json(
      { error: 'PIN must be exactly 4 digits.' },
      { status: 400 }
    );
  }

  const days =
    Number.isFinite(rawDays) && rawDays > 0 && rawDays <= 365
      ? Math.floor(rawDays)
      : 30;

  const existing = await getUserRecord(phone);
  const nowMs = Date.now();
  const baseMs =
    existing?.proExpiresAt && new Date(existing.proExpiresAt).getTime() > nowMs
      ? new Date(existing.proExpiresAt).getTime()
      : nowMs;

  const proExpiresAt = new Date(
    baseMs + days * 24 * 60 * 60 * 1000
  ).toISOString();

  const pinHash = await hashSecret(rawPin.trim());
  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashSecret(recoveryCode);
  const nowIso = new Date().toISOString();

  const updatedUser: ProUserRecord = existing
    ? {
        ...existing,
        pinHash,
        recoveryCodeHash: existing.recoveryCodeHash || recoveryCodeHash,
        proExpiresAt,
        planType: days >= 30 ? 'monthly' : days >= 7 ? 'weekly' : 'daily',
        updatedAt: nowIso,
      }
    : {
        phone,
        pinHash,
        recoveryCodeHash,
        proExpiresAt,
        planType: days >= 30 ? 'monthly' : days >= 7 ? 'weekly' : 'daily',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

  await saveUserRecord(updatedUser);

  return NextResponse.json({
    ok: true,
    phone,
    proExpiresAt,
    ...(existing?.recoveryCodeHash ? {} : { recoveryCode }),
  });
}
