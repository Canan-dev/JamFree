import { INITIAL_KAMPALA_CORRIDORS } from '@/data/kampala-corridors';
import { redisCommand, redisSetJson } from '@/lib/redis';
import { evaluateSystemTraffic } from '@/lib/traffic-engine';
import {
  CauseTag,
  Corridor,
  CorridorReportPayload,
  REPORT_EXPIRY_MINUTES,
  TrafficStatus,
} from '@/types/traffic';

const REPORT_TTL_SECONDS = REPORT_EXPIRY_MINUTES * 60;

interface StoredCorridorReport {
  id: string;
  status: TrafficStatus;
  cause: CauseTag | null;
  causeReason: string;
  delayMinutes: number;
  updatedAt: string;
}

function reportKey(id: string): string {
  return `corridor:report:${id}`;
}

function defaultDelayForStatus(status: TrafficStatus): number {
  if (status === 'jammed') return 18;
  if (status === 'slow') return 8;
  return 0;
}

function defaultReasonForReport(
  corridor: Corridor,
  status: TrafficStatus,
  cause: CauseTag | null
): string {
  if (status === 'clear') {
    return `Commuters report traffic is now clear along ${corridor.segment}.`;
  }
  if (cause) {
    return `Live commuter report: ${cause} affecting ${corridor.segment}.`;
  }
  return status === 'jammed'
    ? `Live commuter report: Heavy jam on ${corridor.segment}.`
    : `Live commuter report: Slow-moving traffic on ${corridor.segment}.`;
}

/**
 * Pure decay helper: if a corridor report is older than 45 minutes,
 * automatically revert it to its baseline status and clear the cause tag.
 */
export function applyReportDecay(
  corridors: Corridor[],
  nowMs = Date.now()
): {
  corridors: Corridor[];
  changed: boolean;
} {
  const expiryMs = REPORT_EXPIRY_MINUTES * 60_000;
  let changed = false;
  const next = corridors.map((corridor) => {
    const updatedMs = Date.parse(corridor.updatedAt);
    const isStale = Number.isNaN(updatedMs) || nowMs - updatedMs > expiryMs;

    if (
      isStale &&
      (corridor.status !== corridor.baselineStatus || corridor.cause !== null)
    ) {
      changed = true;
      return {
        ...corridor,
        status: corridor.baselineStatus,
        cause: null,
        delayMinutes: 0,
        updatedAt: new Date(nowMs).toISOString(),
      };
    }
    return corridor;
  });

  return { corridors: next, changed };
}

async function getActiveRedisReports(
  corridors: Corridor[]
): Promise<Map<string, StoredCorridorReport>> {
  const map = new Map<string, StoredCorridorReport>();
  if (corridors.length === 0) return map;

  try {
    const keys = corridors.map((c) => reportKey(c.id));
    const rawList = await redisCommand<(string | null)[]>(['MGET', ...keys]);
    if (!Array.isArray(rawList)) return map;

    for (const raw of rawList) {
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as StoredCorridorReport;
        if (parsed?.id) {
          map.set(parsed.id, parsed);
        }
      } catch {
        // Ignore malformed report entry
      }
    }
  } catch {
    // Fall back gracefully if Redis is unavailable
  }

  return map;
}

/**
 * Live traffic evaluation: combines real-time speed/weather/roadworks
 * with active commuter/incident reports stored in Upstash Redis (with TTL).
 */
export async function getCorridors(): Promise<Corridor[]> {
  const [evaluated, activeReports] = await Promise.all([
    evaluateSystemTraffic(INITIAL_KAMPALA_CORRIDORS),
    getActiveRedisReports(INITIAL_KAMPALA_CORRIDORS),
  ]);

  if (activeReports.size === 0) {
    return evaluated;
  }

  return evaluated.map((corridor) => {
    const report = activeReports.get(corridor.id);
    if (!report) return corridor;
    return {
      ...corridor,
      status: report.status,
      cause: report.status === 'clear' ? null : report.cause,
      causeReason: report.causeReason,
      delayMinutes: report.delayMinutes,
      updatedAt: report.updatedAt,
    };
  });
}

export async function reportCorridor(
  id: string,
  payload: CorridorReportPayload
): Promise<Corridor | null> {
  const base = INITIAL_KAMPALA_CORRIDORS.find((c) => c.id === id);
  if (!base) return null;

  const cause = payload.status === 'clear' ? null : (payload.cause ?? null);
  const nowIso = new Date().toISOString();
  const delayMinutes = defaultDelayForStatus(payload.status);
  const causeReason = defaultReasonForReport(base, payload.status, cause);

  const report: StoredCorridorReport = {
    id: base.id,
    status: payload.status,
    cause,
    causeReason,
    delayMinutes,
    updatedAt: nowIso,
  };

  await redisSetJson(reportKey(base.id), report, REPORT_TTL_SECONDS);

  return {
    ...base,
    status: report.status,
    cause: report.cause,
    causeReason: report.causeReason,
    delayMinutes: report.delayMinutes,
    updatedAt: report.updatedAt,
  };
}
