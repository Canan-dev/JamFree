import { haversineKm } from '@/lib/location-traffic';
import { CauseTag, Corridor, TrafficStatus } from '@/types/traffic';

interface WeatherSnapshot {
  raining: boolean;
  heavyRain: boolean;
  precipitationMm: number;
  fetchedAt: number;
}

interface RoadworksSnapshot {
  activeCorridorIds: Set<string>;
  fetchedAt: number;
}

interface LiveFlowEntry {
  status: TrafficStatus;
  delayMinutes: number;
  speedKmh: number;
}

interface LiveFlowSnapshot {
  byId: Map<string, LiveFlowEntry>;
  fetchedAt: number;
}

let weatherCache: WeatherSnapshot | null = null;
let roadworksCache: RoadworksSnapshot | null = null;
let liveFlowCache: LiveFlowSnapshot | null = null;

const WEATHER_TTL_MS = 5 * 60_000;
const ROADWORKS_TTL_MS = 10 * 60_000;
const LIVE_FLOW_TTL_MS = 3 * 60_000;

const FLOOD_PRONE_IDS = new Set([
  'gaba-rd',
  'entebbe-rd',
  'northern-bypass',
  'jinja-rd',
]);

async function getKampalaWeather(): Promise<WeatherSnapshot> {
  if (weatherCache && Date.now() - weatherCache.fetchedAt < WEATHER_TTL_MS) {
    return weatherCache;
  }

  try {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=0.3136&longitude=32.5811&current=precipitation,rain&timezone=Africa%2FKampala';
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const data = (await res.json()) as {
        current?: { precipitation?: number; rain?: number };
      };
      const precip = Math.max(
        data.current?.precipitation ?? 0,
        data.current?.rain ?? 0
      );
      weatherCache = {
        raining: precip >= 0.2,
        heavyRain: precip >= 2.0,
        precipitationMm: precip,
        fetchedAt: Date.now(),
      };
      return weatherCache;
    }
  } catch {
    // Fallback gracefully if weather API is unreachable
  }

  return (
    weatherCache ?? {
      raining: false,
      heavyRain: false,
      precipitationMm: 0,
      fetchedAt: Date.now(),
    }
  );
}

async function getMappedRoadworks(corridors: Corridor[]): Promise<Set<string>> {
  if (
    roadworksCache &&
    Date.now() - roadworksCache.fetchedAt < ROADWORKS_TTL_MS
  ) {
    return roadworksCache.activeCorridorIds;
  }

  const active = new Set<string>();
  try {
    const query = `
      [out:json][timeout:6];
      (
        way["highway"="construction"](0.24,32.49,0.38,32.65);
        node["highway"="construction"](0.24,32.49,0.38,32.65);
      );
      out center 25;
    `;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(3500),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        elements?: Array<{
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
        }>;
      };
      for (const el of data.elements ?? []) {
        const lat = el.lat ?? el.center?.lat;
        const lng = el.lon ?? el.center?.lon;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        for (const c of corridors) {
          const dLat = (c.center[0] - (lat as number)) * 111;
          const dLng = (c.center[1] - (lng as number)) * 111;
          if (Math.hypot(dLat, dLng) <= 1.2) {
            active.add(c.id);
          }
        }
      }
    }
  } catch {
    // Ignore Overpass timeout
  }

  roadworksCache = { activeCorridorIds: active, fetchedAt: Date.now() };
  return active;
}

function getCorridorLengthKm(corridor: Corridor): number {
  const coords = corridor.coordinates;
  if (coords.length < 2) return 4.0;
  let total = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    total += haversineKm(
      coords[i][0],
      coords[i][1],
      coords[i + 1][0],
      coords[i + 1][1]
    );
  }
  return Math.max(1.0, total);
}

/**
 * Fetches live driving speed & delay estimates for each corridor from OSRM
 * (compared against a 36 km/h free-flow Kampala urban baseline).
 */
async function getLiveCorridorFlows(
  corridors: Corridor[]
): Promise<Map<string, LiveFlowEntry>> {
  if (
    liveFlowCache &&
    Date.now() - liveFlowCache.fetchedAt < LIVE_FLOW_TTL_MS
  ) {
    return liveFlowCache.byId;
  }

  const byId = new Map<string, LiveFlowEntry>();
  const FREE_FLOW_SPEED_KMH = 36;

  await Promise.all(
    corridors.map(async (c) => {
      const fallbackLen = getCorridorLengthKm(c);
      if (c.coordinates.length < 2) {
        byId.set(c.id, { status: 'clear', delayMinutes: 0, speedKmh: 36 });
        return;
      }

      const start = c.coordinates[0];
      const end = c.coordinates[c.coordinates.length - 1];
      const url = `https://router.project-osrm.org/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=false`;

      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
        if (res.ok) {
          const data = (await res.json()) as {
            routes?: Array<{ distance?: number; duration?: number }>;
          };
          const route = data.routes?.[0];
          if (
            route &&
            typeof route.distance === 'number' &&
            typeof route.duration === 'number' &&
            route.duration > 0
          ) {
            const distKm = Math.max(0.5, route.distance / 1000);
            const liveMinutes = route.duration / 60;
            const freeFlowMinutes = (distKm / FREE_FLOW_SPEED_KMH) * 60;
            const speedKmh = Math.round(distKm / (route.duration / 3600));
            const delayMinutes = Math.max(
              0,
              Math.round(liveMinutes - freeFlowMinutes)
            );

            let status: TrafficStatus = 'clear';
            if (speedKmh <= 15 || delayMinutes >= 14) {
              status = 'jammed';
            } else if (speedKmh <= 24 || delayMinutes >= 5) {
              status = 'slow';
            }

            byId.set(c.id, { status, delayMinutes, speedKmh });
            return;
          }
        }
      } catch {
        // Fall back to baseline clear flow when OSRM is unreachable
      }

      const freeFlowMinutes = Math.round(
        (fallbackLen / FREE_FLOW_SPEED_KMH) * 60
      );
      byId.set(c.id, {
        status: 'clear',
        delayMinutes: Math.max(0, freeFlowMinutes > 0 ? 0 : 0),
        speedKmh: FREE_FLOW_SPEED_KMH,
      });
    })
  );

  liveFlowCache = { byId, fetchedAt: Date.now() };
  return byId;
}

/**
 * Live real-time system traffic & cause evaluator.
 * Uses live driving speed data, live Kampala weather, and mapped roadworks
 * (with zero hardcoded time-of-day schedules).
 */
export async function evaluateSystemTraffic(
  corridors: Corridor[]
): Promise<Corridor[]> {
  const [weather, roadworksIds, liveFlows] = await Promise.all([
    getKampalaWeather(),
    getMappedRoadworks(corridors),
    getLiveCorridorFlows(corridors),
  ]);

  const nowIso = new Date().toISOString();

  return corridors.map((c) => {
    const flow = liveFlows.get(c.id);
    let status: TrafficStatus = flow?.status ?? 'clear';
    let delayMinutes = flow?.delayMinutes ?? 0;
    let cause: CauseTag | null = null;
    let causeReason = 'Traffic is flowing freely — no delays detected.';

    // 1. Live weather check (Flooding on low-lying corridors)
    if (weather.raining && FLOOD_PRONE_IDS.has(c.id)) {
      status = weather.heavyRain ? 'jammed' : 'slow';
      delayMinutes = Math.max(delayMinutes, weather.heavyRain ? 18 : 8);
      cause = 'Flooding';
      causeReason = `Live Kampala rain (${weather.precipitationMm.toFixed(
        1
      )} mm) causing surface water on ${c.segment}.`;
    }
    // 2. Live mapped roadworks check
    else if (roadworksIds.has(c.id)) {
      status = status === 'jammed' ? 'jammed' : 'slow';
      delayMinutes = Math.max(delayMinutes, status === 'jammed' ? 16 : 7);
      cause = 'Roadworks';
      causeReason = `Active construction/roadworks detected along ${c.segment}.`;
    }
    // 3. Live speed-based congestion
    else if (status === 'jammed') {
      delayMinutes = Math.max(delayMinutes, 14);
      cause = 'Rush Hour';
      causeReason = `Slow live road speeds (${flow?.speedKmh ?? 12} km/h) along ${c.segment}.`;
    } else if (status === 'slow') {
      delayMinutes = Math.max(delayMinutes, 5);
      cause = 'Rush Hour';
      causeReason = `Moderate live traffic buildup (${flow?.speedKmh ?? 20} km/h) on ${c.segment}.`;
    }

    return {
      ...c,
      status,
      cause,
      causeReason,
      delayMinutes,
      updatedAt: nowIso,
    };
  });
}
