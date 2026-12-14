import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { normalizeUgandanPhone } from '@/lib/phone';
import {
  redisDel,
  redisGet,
  redisGetJson,
  redisIncrWithTtl,
  redisSet,
  redisSetJson,
} from '@/lib/redis';

export { normalizeUgandanPhone };

export type ProPlanId = 'daily' | 'weekly' | 'monthly';

export interface ProPlanConfig {
  id: ProPlanId;
  name: string;
  amountUgx: number;
  durationHours: number;
  badge?: string;
  subtitle: string;
}

export const PRO_PLANS: Record<ProPlanId, ProPlanConfig> = {
  daily: {
    id: 'daily',
    name: 'Daily Commuter Pass',
    amountUgx: 1000,
    durationHours: 24,
    badge: 'Starts at UGX 1,000',
    subtitle: '24 hrs • Short trips',
  },
  weekly: {
    id: 'weekly',
    name: 'Weekly Pass',
    amountUgx: 4500,
    durationHours: 24 * 7,
    badge: 'BEST VALUE • SAVE 36%',
    subtitle: '7 days • Full rush-hour cover',
  },
  monthly: {
    id: 'monthly',
    name: 'Monthly VIP Pass',
    amountUgx: 14000,
    durationHours: 24 * 30,
    badge: 'SAVE 53%',
    subtitle: '30 days • Everyday drivers & boda riders',
  },
};

export const OWNER_PRO_PHONE = '+256768939806';
export const OWNER_PRO_PLAN = 'Owner Lifetime Pro';
export const OWNER_PRO_EXPIRES_AT = '2099-12-31T23:59:59.000Z';

export function isOwnerPhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const trimmed = phone.trim();
  if (trimmed === OWNER_PRO_PHONE) return true;
  return normalizeUgandanPhone(trimmed) === OWNER_PRO_PHONE;
}

export function proRedisKey(phone: string): string {
  return `pro:${phone}`;
}

export async function ensureOwnerProInRedis(): Promise<void> {
  try {
    await redisSetJson(proRedisKey(OWNER_PRO_PHONE), {
      isPro: true,
      phone: OWNER_PRO_PHONE,
      plan: OWNER_PRO_PLAN,
      planType: OWNER_PRO_PLAN,
      expiresAt: OWNER_PRO_EXPIRES_AT,
    });
  } catch {
    // Ignore Redis errors so owner bypass still works if Redis is unavailable
  }
}

export interface ProUserRecord {
  phone: string;
  pinHash: string;
  recoveryCodeHash: string;
  proExpiresAt: string | null;
  planType: ProPlanId | string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PendingOrderRecord {
  reference: string;
  orderId?: string;
  sessionId?: string;
  phone: string;
  name?: string;
  email?: string;
  pinHash: string;
  plan: ProPlanId;
  amount: number;
  amountUgx?: number;
  currency?: string;
  status: 'pending' | 'paid' | 'failed';
  createdAt: string;
}

export const SESSION_COOKIE_NAME = 'jamfree_session';
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const AUTH_RATE_LIMIT_MAX = 5;
const AUTH_RATE_LIMIT_WINDOW_SEC = 15 * 60;

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.ADMIN_API_SECRET?.trim() ||
    'jamfree-dev-session-secret-change-in-production'
  );
}

export const normalizeUgandaPhone = normalizeUgandanPhone;

export function isValidPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

export function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '');
}

export function generateRecoveryCode(): string {
  const num = crypto.randomInt(1000, 10000);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  for (let i = 0; i < 3; i += 1) {
    suffix += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `JF-${num}-${suffix}`;
}

export function hashSecret(secret: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(secret, salt, 64);
  return Promise.resolve(`${salt}:${derivedKey.toString('hex')}`);
}

export function verifySecret(
  secret: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return Promise.resolve(false);
  }
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) {
    return Promise.resolve(false);
  }
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedKey = crypto.scryptSync(secret, salt, 64);
  if (derivedKey.length !== keyBuf.length) {
    return Promise.resolve(false);
  }
  return Promise.resolve(crypto.timingSafeEqual(derivedKey, keyBuf));
}

export function verifyPlaintextPinConstantTime(
  candidate: string,
  expected: string
): boolean {
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(phone: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ phone, iat: now, exp: now + SESSION_TTL_SECONDS }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { phone: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { phone?: string; exp?: number };
    if (
      !parsed.phone ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { phone: parsed.phone };
  } catch {
    return null;
  }
}

export function getSessionPhone(req: NextRequest): string | null {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const session = verifySessionToken(token);
  return session?.phone ?? null;
}

export function setSessionCookie(res: NextResponse, phone: string): void {
  const token = createSessionToken(phone);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function userRedisKey(phone: string): string {
  return `user:${phone}`;
}

export function orderRedisKey(orderId: string): string {
  return `order:${orderId}`;
}

export function recoveryOnceRedisKey(phone: string): string {
  return `recovery_once:${phone}`;
}

export async function getUserRecord(
  phone: string
): Promise<ProUserRecord | null> {
  return redisGetJson<ProUserRecord>(userRedisKey(phone));
}

export async function saveUserRecord(user: ProUserRecord): Promise<void> {
  await redisSetJson(userRedisKey(user.phone), user);
}

const RECOVERY_ONCE_TTL_SECONDS = 60 * 60;

export async function activateProFromOrder(
  order: PendingOrderRecord
): Promise<{ recoveryCode: string; proExpiresAt: string }> {
  const planConfig = PRO_PLANS[order.plan];
  const nowMs = Date.now();
  const existingUser = await getUserRecord(order.phone);
  const baseMs =
    existingUser?.proExpiresAt &&
    new Date(existingUser.proExpiresAt).getTime() > nowMs
      ? new Date(existingUser.proExpiresAt).getTime()
      : nowMs;

  const proExpiresAt = new Date(
    baseMs + planConfig.durationHours * 60 * 60 * 1000
  ).toISOString();

  const recoveryCode = generateRecoveryCode();
  const recoveryCodeHash = await hashSecret(recoveryCode);
  const nowIso = new Date().toISOString();

  const updatedUser: ProUserRecord = existingUser
    ? {
        ...existingUser,
        recoveryCodeHash,
        proExpiresAt,
        planType: order.plan,
        updatedAt: nowIso,
      }
    : {
        phone: order.phone,
        pinHash: order.pinHash,
        recoveryCodeHash,
        proExpiresAt,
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
    orderRedisKey(order.reference),
    { ...order, status: 'paid' },
    24 * 60 * 60
  );

  return { recoveryCode, proExpiresAt };
}

export function isUserProActive(user: ProUserRecord | null): boolean {
  if (!user) return false;
  if (isOwnerPhone(user.phone)) return true;
  if (!user.proExpiresAt) return false;
  const ms = new Date(user.proExpiresAt).getTime();
  return Number.isFinite(ms) && ms > Date.now();
}

export async function getRequestProStatus(req: NextRequest): Promise<{
  isPro: boolean;
  phone: string | null;
  user: ProUserRecord | null;
}> {
  const rawPhone = getSessionPhone(req);
  const phone = rawPhone ? normalizeUgandanPhone(rawPhone) ?? rawPhone : null;
  if (!phone) {
    return { isPro: false, phone: null, user: null };
  }
  const user = await getUserRecord(phone);
  if (isOwnerPhone(phone)) {
    await ensureOwnerProInRedis();
    const nowIso = new Date().toISOString();
    const ownerUser: ProUserRecord = user
      ? {
          ...user,
          phone: OWNER_PRO_PHONE,
          proExpiresAt: OWNER_PRO_EXPIRES_AT,
          planType: OWNER_PRO_PLAN,
        }
      : {
          phone: OWNER_PRO_PHONE,
          pinHash: '',
          recoveryCodeHash: '',
          proExpiresAt: OWNER_PRO_EXPIRES_AT,
          planType: OWNER_PRO_PLAN,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
    return {
      isPro: true,
      phone: OWNER_PRO_PHONE,
      user: ownerUser,
    };
  }
  return {
    isPro: isUserProActive(user),
    phone,
    user,
  };
}

export async function isAuthRateLimited(
  phone: string,
  ip: string
): Promise<boolean> {
  const [phoneRaw, ipRaw] = await Promise.all([
    redisGet(`ratelimit:auth:phone:${phone}`),
    redisGet(`ratelimit:auth:ip:${ip}`),
  ]);
  const phoneCount = phoneRaw ? Number.parseInt(phoneRaw, 10) : 0;
  const ipCount = ipRaw ? Number.parseInt(ipRaw, 10) : 0;
  return phoneCount >= AUTH_RATE_LIMIT_MAX || ipCount >= AUTH_RATE_LIMIT_MAX;
}

export async function recordAuthFailure(
  phone: string,
  ip: string
): Promise<void> {
  await Promise.all([
    redisIncrWithTtl(`ratelimit:auth:phone:${phone}`, AUTH_RATE_LIMIT_WINDOW_SEC),
    redisIncrWithTtl(`ratelimit:auth:ip:${ip}`, AUTH_RATE_LIMIT_WINDOW_SEC),
  ]);
}

export async function clearAuthFailures(
  phone: string,
  ip: string
): Promise<void> {
  await Promise.all([
    redisDel(`ratelimit:auth:phone:${phone}`),
    redisDel(`ratelimit:auth:ip:${ip}`),
  ]);
}
