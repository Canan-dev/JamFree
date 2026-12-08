import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from '@/lib/rate-limit';

function getAllowedOrigins(requestOrigin: string): Set<string> {
  const origins = new Set<string>([requestOrigin]);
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

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function proxy(req: NextRequest) {
  const origin = req.headers.get('origin')?.replace(/\/+$/, '');
  const allowedOrigins = getAllowedOrigins(req.nextUrl.origin);
  const isAllowedOrigin = !origin || allowedOrigins.has(origin);

  if (!isAllowedOrigin) {
    return NextResponse.json(
      { error: 'CORS policy: Origin not allowed' },
      { status: 403 },
    );
  }

  if (req.method === 'OPTIONS') {
    const preflight = new NextResponse(null, { status: 204 });
    if (origin) {
      preflight.headers.set('Access-Control-Allow-Origin', origin);
      preflight.headers.set('Vary', 'Origin');
    }
    preflight.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    preflight.headers.set(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization',
    );
    preflight.headers.set('Access-Control-Max-Age', '86400');
    return preflight;
  }

  const ip = getClientIp(req);
  const isReportMutation =
    req.method === 'POST' && req.nextUrl.pathname.endsWith('/report');

  const rate = isReportMutation
    ? checkRateLimit(`report:${ip}`, 10, 10 * 60_000)
    : checkRateLimit(`api:${ip}`, 60, 60_000);

  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please slow down and try again shortly.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rate.retryAfterSeconds),
          'X-RateLimit-Remaining': '0',
        },
      },
    );
  }

  const response = NextResponse.next();
  if (origin) {
    response.headers.set('Access-Control-Allow-Origin', origin);
    response.headers.set('Vary', 'Origin');
  }
  response.headers.set('X-RateLimit-Remaining', String(rate.remaining));
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
