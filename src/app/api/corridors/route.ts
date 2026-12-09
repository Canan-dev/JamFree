import { NextRequest, NextResponse } from 'next/server';
import { getRequestProStatus } from '@/lib/pro-auth';
import { getCorridors } from '@/lib/traffic-store';

export async function GET(req: NextRequest) {
  try {
    const [corridors, proStatus] = await Promise.all([
      getCorridors(),
      getRequestProStatus(req),
    ]);

    const payload = proStatus.isPro
      ? corridors
      : corridors.map((corridor) => ({
          ...corridor,
          cause: null,
          causeReason: null,
          bypasses: [],
        }));

    return NextResponse.json({
      corridors: payload,
      isPro: proStatus.isPro,
      serverTime: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to load traffic corridors' },
      { status: 500 },
    );
  }
}
