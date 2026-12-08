import crypto from 'node:crypto';
import { NextRequest } from 'next/server';

export const MAX_JSON_BODY_BYTES = 10 * 1024; // 10 KB

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

export function isValidLatitude(val: number): boolean {
  return Number.isFinite(val) && val >= -90 && val <= 90;
}

export function isValidLongitude(val: number): boolean {
  return Number.isFinite(val) && val >= -180 && val <= 180;
}

export function isValidCorridorId(id: string): boolean {
  return /^[a-z0-9-]{1,64}$/.test(id);
}

export type BodyParseResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400 | 413; error: string };

/**
 * Parses a JSON request body while enforcing a strict byte-size limit
 * and rejecting non-object payloads or prototype pollution keys.
 */
export async function parseJsonBodyWithLimit<T extends Record<string, unknown>>(
  req: NextRequest,
  maxBytes = MAX_JSON_BODY_BYTES,
): Promise<BodyParseResult<T>> {
  const contentLength = req.headers.get('content-length');
  if (contentLength) {
    const declared = Number.parseInt(contentLength, 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large' };
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body' };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: 'JSON body must be an object' };
  }

  const record = parsed as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(record, '__proto__') ||
    Object.prototype.hasOwnProperty.call(record, 'constructor') ||
    Object.prototype.hasOwnProperty.call(record, 'prototype')
  ) {
    return { ok: false, status: 400, error: 'Invalid payload keys' };
  }

  return { ok: true, data: record as T };
}

export function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawList = process.env.ALLOWED_ORIGINS ?? '';
  for (const item of rawList.split(',')) {
    const trimmed = item.trim().replace(/\/+$/, '');
    if (trimmed) origins.add(trimmed);
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  if (appUrl) origins.add(appUrl);

  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
  }

  return origins;
}

/**
 * Constant-time bearer token check for protected admin/moderation routes.
 */
export function verifyAdminSecret(req: NextRequest): boolean {
  const secret = process.env.ADMIN_API_SECRET?.trim();
  if (!secret) return false;

  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!token) return false;

  const a = Buffer.from(token, 'utf8');
  const b = Buffer.from(secret, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
