import fs from 'node:fs/promises';
import path from 'node:path';
import { INITIAL_KAMPALA_CORRIDORS } from '@/data/kampala-corridors';
import { evaluateSystemTraffic } from '@/lib/traffic-engine';
import {
  CauseTag,
  Corridor,
  CorridorReportPayload,
  REPORT_EXPIRY_MINUTES,
} from '@/types/traffic';

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'traffic.json');
const EXPIRY_MS = REPORT_EXPIRY_MINUTES * 60_000;

/**
 * Pure decay helper: if a corridor report is older than 45 minutes,
 * automatically revert it to its baseline status and clear the cause tag.
 */
export function applyReportDecay(corridors: Corridor[], nowMs = Date.now()): {
  corridors: Corridor[];
  changed: boolean;
} {
  let changed = false;
  const next = corridors.map((corridor) => {
    const updatedMs = Date.parse(corridor.updatedAt);
    const isStale = Number.isNaN(updatedMs) || nowMs - updatedMs > EXPIRY_MS;

    if (isStale && (corridor.status !== corridor.baselineStatus || corridor.cause !== null)) {
      changed = true;
      return {
        ...corridor,
        status: corridor.baselineStatus,
        cause: null,
        updatedAt: new Date(nowMs).toISOString(),
      };
    }
    return corridor;
  });

  return { corridors: next, changed };
}

async function readStore(): Promise<Corridor[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Corridor[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const storedById = new Map(parsed.map((c) => [c.id, c]));
      return INITIAL_KAMPALA_CORRIDORS.map((seed) => {
        const existing = storedById.get(seed.id);
        if (!existing) return seed;
        return {
          ...seed,
          status: existing.status,
          cause: existing.cause,
          updatedAt: existing.updatedAt,
        };
      });
    }
  } catch {
    // First run or unreadable file: seed with Kampala corridors
  }

  await writeStore(INITIAL_KAMPALA_CORRIDORS);
  return INITIAL_KAMPALA_CORRIDORS;
}

async function writeStore(corridors: Corridor[]): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(corridors, null, 2), 'utf8');
  } catch {
    // Read-only filesystem in serverless environments: fail gracefully without crashing
  }
}

/**
 * Automated system evaluation: computes live traffic status & cause for all corridors.
 */
export async function getCorridors(): Promise<Corridor[]> {
  const evaluated = await evaluateSystemTraffic(INITIAL_KAMPALA_CORRIDORS);
  return evaluated;
}

export async function reportCorridor(
  id: string,
  payload: CorridorReportPayload
): Promise<Corridor | null> {
  const stored = await readStore();
  const { corridors } = applyReportDecay(stored);

  const index = corridors.findIndex((c) => c.id === id);
  if (index === -1) return null;

  const updated: Corridor = {
    ...corridors[index],
    status: payload.status,
    cause: payload.status === 'clear' ? null : (payload.cause as CauseTag | null),
    updatedAt: new Date().toISOString(),
  };

  corridors[index] = updated;
  await writeStore(corridors);
  return updated;
}
