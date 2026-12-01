import { NextResponse } from 'next/server';
import { getCorridors } from '@/lib/traffic-store';

export async function GET() {
  const corridors = await getCorridors();
  return NextResponse.json({
    corridors,
    serverTime: new Date().toISOString(),
  });
}
