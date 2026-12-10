import { NextRequest, NextResponse } from 'next/server';
import { INITIAL_KAMPALA_CORRIDORS } from '@/data/kampala-corridors';
import { getRequestProStatus } from '@/lib/pro-auth';
import { getCorridors } from '@/lib/traffic-store';

export async function GET(req: NextRequest) {
  try {
    const proStatus = await getRequestProStatus(req);

    if (!proStatus.isPro) {
      // Free users stay on the basic standard map view without live Pro incident/delay feed
      const basicPayload = INITIAL_KAMPALA_CORRIDORS.map((corridor) => ({
        ...corridor,
        status: corridor.baselineStatus,
        cause: null,
        causeReason: null,
        delayMinutes: null,
        bypasses: [],
      }));

      return NextResponse.json({
        corridors: basicPayload,
        isPro: false,
        serverTime: new Date().toISOString(),
      });
    }

    const corridors = await getCorridors();
    return NextResponse.json({
      corridors,
      isPro: true,
      serverTime: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to load traffic corridors' },
      { status: 500 }
    );
  }
}
