import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  redisDel,
  redisGet,
  redisGetJson,
  redisIncrWithTtl,
  redisSetJson,
} from '@/lib/redis';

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
    amountUgx: 2000,
    durationHours: 24,
    subtitle: '24 hrs • Short trips',
  },
  weekly: {
    id: 'weekly',
    name: 'Weekly Pass',
    amountUgx: 6000,
    durationHours: 24 * 7,
    badge: 'Most Popular',
    subtitle: '7 days • Full rush-hour cover',
  },
  monthly: {
    id: 'monthly',
    name: 'Monthly Pass',
    amountUgx: 18000,
    durationHours: 24 * 30,
    badge: 'Best Value',
    subtitle: '30 days • Lowest daily cost',
  },
};

export interface ProUserRecord {
  phone: string;
  pinHash: string;
  recoveryCodeHash: string;
  proExpiresAt: string | null;
  planType: ProPlanId | null;
  createdAt: string;
  updatedAt: string;
}

export interface PendingOrderRecord {
  orderId: string;
  phone: string;
  pinHash: string;
  plan: ProPlanId;
  amountUgx: number;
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

/**
 * Normalizes Ugandan phone numbers to +2567XXXXXXXX / +2563XXXXXXXX format.
 */
export function normalizeUgandaPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  let normalized = cleaned;
  if (normalized.startsWith('00256')) {
    normalized = `+256${normalized.slice(5)}`;
  } else if (normalized.startsWith('256')) {
    normalized = `+${normalized}`;
  } else if (normalized.startsWith('0')) {
    normalized = `+256${normalized.slice(1)}`;
  } else if (/^[37]\d{8}$/.test(normalized)) {
    normalized = `+256${normalized}`;
  }

  if (!/^\+256[37]\d{8}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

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
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(secret, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifySecret(
  secret: string,
  storedHash: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(secret, salt, 64, (err, derivedKey) => {
      if (err || derivedKey.length !== keyBuf.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(derivedKey, keyBuf));
    });
  });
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

export function isUserProActive(user: ProUserRecord | null): boolean {
  if (!user?.proExpiresAt) return false;
  const ms = new Date(user.proExpiresAt).getTime();
  return Number.isFinite(ms) && ms > Date.now();
}

export async function getRequestProStatus(req: NextRequest): Promise<{
  isPro: boolean;
  phone: string | null;
  user: ProUserRecord | null;
}> {
  const phone = getSessionPhone(req);
  if (!phone) {
    return { isPro: false, phone: null, user: null };
  }
  const user = await getUserRecord(phone);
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
