import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getRequestProStatus } from '@/lib/pro-auth';
import { redisGetJson, redisSetJson } from '@/lib/redis';
import { isValidCorridorId, parseJsonBodyWithLimit } from '@/lib/security';

export interface SavedRushHourRoute {
  id: string;
  name: string;
  corridorId: string;
  corridorName: string;
  createdAt: string;
}

function savedRoutesKey(phone: string): string {
  return `user:${phone}:routes`;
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
      { error: 'Invalid corridor ID' },
      { status: 400 }
    );
  }

  const existing =
    (await redisGetJson<SavedRushHourRoute[]>(savedRoutesKey(phone))) ?? [];

  if (existing.some((r) => r.corridorId === corridorId)) {
    return NextResponse.json({ routes: existing });
  }

  const nextRoute: SavedRushHourRoute = {
    id: `rt_${crypto.randomBytes(4).toString('hex')}`,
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
