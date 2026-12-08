import { NextRequest, NextResponse } from 'next/server';
import {
  isValidCorridorId,
  parseJsonBodyWithLimit,
} from '@/lib/security';
import { reportCorridor } from '@/lib/traffic-store';
import { CAUSE_TAGS, CauseTag, TrafficStatus } from '@/types/traffic';

const VALID_STATUSES: TrafficStatus[] = ['clear', 'slow', 'jammed'];

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!isValidCorridorId(id)) {
      return NextResponse.json({ error: 'Invalid corridor ID' }, { status: 400 });
    }

    const parsed = await parseJsonBodyWithLimit<{
      status?: unknown;
      cause?: unknown;
    }>(request);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: parsed.status },
      );
    }

    const body = parsed.data;
    if (
      typeof body.status !== 'string' ||
      !VALID_STATUSES.includes(body.status as TrafficStatus)
    ) {
      return NextResponse.json(
        { error: 'Status must be clear, slow, or jammed' },
        { status: 400 },
      );
    }
    const status = body.status as TrafficStatus;

    const rawCause = body.cause;
    let cause: CauseTag | null = null;
    if (rawCause !== null && rawCause !== undefined && rawCause !== '') {
      if (
        typeof rawCause !== 'string' ||
        !CAUSE_TAGS.includes(rawCause as CauseTag)
      ) {
        return NextResponse.json({ error: 'Invalid cause tag' }, { status: 400 });
      }
      cause = rawCause as CauseTag;
    }

    const updated = await reportCorridor(id, { status, cause });
    if (!updated) {
      return NextResponse.json({ error: 'Corridor not found' }, { status: 404 });
    }

    return NextResponse.json({ corridor: updated });
  } catch {
    return NextResponse.json(
      { error: 'Unable to submit report right now' },
      { status: 500 },
    );
  }
}
