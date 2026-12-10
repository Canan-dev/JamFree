import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getRequestProStatus } from '@/lib/pro-auth';
import { redisGetJson, redisSetJson } from '@/lib/redis';
import {
  isValidCorridorId,
  isValidLatitude,
  isValidLongitude,
  parseJsonBodyWithLimit,
} from '@/lib/security';
import type { RoutePoint, SavedRushHourRoute } from '@/types/traffic';

export type { RoutePoint, SavedRushHourRoute };

function savedRoutesKey(phone: string): string {
  return `user:${phone}:routes`;
}

function sanitizeRoutePoint(raw: unknown): RoutePoint | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const name =
    typeof record.name === 'string'
      ? record.name.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 80)
      : '';
  if (!name) return null;

  const lat =
    typeof record.lat === 'number' && isValidLatitude(record.lat)
      ? Number(record.lat.toFixed(6))
      : null;
  const lng =
    typeof record.lng === 'number' && isValidLongitude(record.lng)
      ? Number(record.lng.toFixed(6))
      : null;

  return {
    name,
    lat: lat !== null && lng !== null ? lat : null,
    lng: lat !== null && lng !== null ? lng : null,
  };
}

export async function GET(req: NextRequest) {
  const { isPro, phone } = await getRequestProStatus(req);
  if (!isPro || !phone) {
    return NextResponse.json(
      { error: 'JamFree Pro is required for saved rush-hour routes.' },
      { status: 403 }
    );
  }

  const routes =
    (await redisGetJson<SavedRushHourRoute[]>(savedRoutesKey(phone))) ?? [];
  return NextResponse.json({ routes });
}

export async function POST(req: NextRequest) {
  const { isPro, phone } = await getRequestProStatus(req);
  if (!isPro || !phone) {
    return NextResponse.json(
      { error: 'JamFree Pro is required to save rush-hour routes.' },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBodyWithLimit<{
    origin?: unknown;
    destination?: unknown;
    label?: unknown;
    name?: unknown;
    corridorId?: unknown;
    corridorName?: unknown;
  }>(req);

  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.error },
      { status: parsed.status }
    );
  }

  const origin = sanitizeRoutePoint(parsed.data.origin);
  const destination = sanitizeRoutePoint(parsed.data.destination);

  const existing =
    (await redisGetJson<SavedRushHourRoute[]>(savedRoutesKey(phone))) ?? [];

  if (origin && destination) {
    const label = `${origin.name} → ${destination.name}`;
    const normalizedLabel = label.toLowerCase();

    if (
      existing.some(
        (r) => (r.label ?? r.name ?? '').toLowerCase() === normalizedLabel
      )
    ) {
      return NextResponse.json({ routes: existing });
    }

    const nextRoute: SavedRushHourRoute = {
      id: `rt_${crypto.randomBytes(4).toString('hex')}`,
      label,
      origin,
      destination,
      createdAt: new Date().toISOString(),
    };

    const updated = [nextRoute, ...existing].slice(0, 10);
    await redisSetJson(savedRoutesKey(phone), updated);
    return NextResponse.json({ routes: updated });
  }

  // Legacy corridor-based fallback
  const corridorId =
    typeof parsed.data.corridorId === 'string'
      ? parsed.data.corridorId.trim()
      : '';
  const corridorName =
    typeof parsed.data.corridorName === 'string'
      ? parsed.data.corridorName.trim().slice(0, 80)
      : '';
  const name =
    typeof parsed.data.name === 'string' && parsed.data.name.trim()
      ? parsed.data.name.trim().slice(0, 80)
      : corridorName || 'My Daily Route';

  if (!isValidCorridorId(corridorId)) {
    return NextResponse.json(
      { error: 'Please provide both a starting place and a destination.' },
      { status: 400 }
    );
  }

  if (existing.some((r) => r.corridorId === corridorId)) {
    return NextResponse.json({ routes: existing });
  }

  const nextRoute: SavedRushHourRoute = {
    id: `rt_${crypto.randomBytes(4).toString('hex')}`,
    label: name,
    origin: { name: corridorName || corridorId, lat: null, lng: null },
    destination: { name: 'Destination', lat: null, lng: null },
    name,
    corridorId,
    corridorName: corridorName || corridorId,
    createdAt: new Date().toISOString(),
  };

  const updated = [nextRoute, ...existing].slice(0, 10);
  await redisSetJson(savedRoutesKey(phone), updated);
  return NextResponse.json({ routes: updated });
}

export async function DELETE(req: NextRequest) {
  const { isPro, phone } = await getRequestProStatus(req);
  if (!isPro || !phone) {
    return NextResponse.json(
      { error: 'JamFree Pro is required.' },
      { status: 403 }
    );
  }

  const id = req.nextUrl.searchParams.get('id')?.trim() ?? '';
  if (!id) {
    return NextResponse.json({ error: 'Missing route id' }, { status: 400 });
  }

  const existing =
    (await redisGetJson<SavedRushHourRoute[]>(savedRoutesKey(phone))) ?? [];
  const updated = existing.filter((r) => r.id !== id);
  await redisSetJson(savedRoutesKey(phone), updated);
  return NextResponse.json({ routes: updated });
}
