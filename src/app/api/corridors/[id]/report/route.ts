import { NextRequest, NextResponse } from 'next/server';
import { reportCorridor } from '@/lib/traffic-store';
import { CAUSE_TAGS, CauseTag, TrafficStatus } from '@/types/traffic';

const VALID_STATUSES: TrafficStatus[] = ['clear', 'slow', 'jammed'];

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  let body: { status?: unknown; cause?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const status = body.status as TrafficStatus;
  if (!VALID_STATUSES.includes(status)) {
    return NextResponse.json(
      { error: 'Status must be clear, slow, or jammed' },
      { status: 400 }
    );
  }

  const rawCause = body.cause;
  let cause: CauseTag | null = null;
  if (rawCause !== null && rawCause !== undefined && rawCause !== '') {
    if (!CAUSE_TAGS.includes(rawCause as CauseTag)) {
      return NextResponse.json({ error: 'Invalid cause tag' }, { status: 400 });
    }
    cause = rawCause as CauseTag;
  }

  const updated = await reportCorridor(id, { status, cause });
  if (!updated) {
    return NextResponse.json({ error: 'Corridor not found' }, { status: 404 });
  }

  return NextResponse.json({ corridor: updated });
}
