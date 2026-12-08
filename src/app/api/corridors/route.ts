import { NextResponse } from 'next/server';
import { getCorridors } from '@/lib/traffic-store';

export async function GET() {
  try {
    const corridors = await getCorridors();
    return NextResponse.json({
      corridors,
      serverTime: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { error: 'Unable to load traffic corridors' },
      { status: 500 },
    );
  }
}
