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

let weatherCache: WeatherSnapshot | null = null;
let roadworksCache: RoadworksSnapshot | null = null;

const WEATHER_TTL_MS = 5 * 60_000;
const ROADWORKS_TTL_MS = 10 * 60_000;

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
    const res = await fetch(url, { signal: AbortSignal.timeout(3500) });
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
      signal: AbortSignal.timeout(4000),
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
        // Match nearest corridor center within ~1.2 km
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

function getKampalaHourMinute(): { hour: number; minute: number; isWeekend: boolean } {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Mon';
  const isWeekend = weekday === 'Sat' || weekday === 'Sun';

  return { hour, minute, isWeekend };
}

/**
 * Automated system traffic & cause evaluator.
 * Determines whether each Kampala corridor is Clear, Slow, or Jammed and WHY,
 * using live weather, mapped roadworks, and Kampala time-of-day traffic patterns.
 */
export async function evaluateSystemTraffic(
  corridors: Corridor[]
): Promise<Corridor[]> {
  const [weather, roadworksIds] = await Promise.all([
    getKampalaWeather(),
    getMappedRoadworks(corridors),
  ]);

  const { hour, minute, isWeekend } = getKampalaHourMinute();
  const timeVal = hour + minute / 60;
  const nowIso = new Date().toISOString();

  const isMorningPeak = !isWeekend && timeVal >= 6.75 && timeVal <= 9.5;
  const isMiddayBusy = timeVal >= 11.0 && timeVal <= 15.5;
  const isEveningPeak = !isWeekend && timeVal >= 16.5 && timeVal <= 20.0;
  const isLateNight = timeVal >= 21.5 || timeVal < 6.0;

  return corridors.map((c) => {
    let status: TrafficStatus = 'clear';
    let cause: CauseTag | null = null;
    let causeReason = 'Traffic is flowing freely — no delays detected.';

    // 1. Live weather check (Flooding on low-lying corridors)
    if (weather.raining && FLOOD_PRONE_IDS.has(c.id)) {
      status = weather.heavyRain ? 'jammed' : 'slow';
      cause = 'Flooding';
      causeReason = `Live Kampala rain (${weather.precipitationMm.toFixed(
        1
      )} mm) causing surface water on ${c.segment}.`;
    }
    // 2. Live mapped roadworks check
    else if (roadworksIds.has(c.id)) {
      status = 'slow';
      cause = 'Roadworks';
      causeReason = `Active construction/roadworks detected along ${c.segment}.`;
    }
    // 3. Morning inbound CBD rush hour (06:45 - 09:30 EAT)
    else if (isMorningPeak && c.direction === 'inbound') {
      if (['entebbe-rd', 'jinja-rd', 'bombo-rd'].includes(c.id)) {
        status = 'jammed';
        cause = 'Rush Hour';
        causeReason = `Morning inbound commuter surge heading into Kampala CBD (${c.segment}).`;
      } else {
        status = 'slow';
        cause = 'Rush Hour';
        causeReason = `Heavy morning inbound volume toward city center.`;
      }
    }
    // 4. Evening outbound rush hour (16:30 - 20:00 EAT)
    else if (isEveningPeak) {
      if (['entebbe-rd', 'jinja-rd', 'northern-bypass'].includes(c.id)) {
        status = 'jammed';
        cause = 'Rush Hour';
        causeReason = `Evening peak commuter outflow causing bottlenecks at ${c.segment}.`;
      } else if (['gayaza-rd', 'kira-rd', 'masaka-rd', 'hoima-rd'].includes(c.id)) {
        status = 'slow';
        cause = 'Rush Hour';
        causeReason = `Steady evening rush-hour traffic along ${c.segment}.`;
      }
    }
    // 5. Midday market / junction friction (11:00 - 15:30 EAT)
    else if (isMiddayBusy) {
      if (['namirembe-rd', 'entebbe-rd'].includes(c.id)) {
        status = 'slow';
        cause = 'Checkpoint';
        causeReason = `Midday commercial & junction buildup near ${c.segment}.`;
      } else if (c.id === 'masaka-rd') {
        status = 'slow';
        cause = 'Roadworks';
        causeReason = `Heavy truck & junction merging delays at ${c.segment}.`;
      }
    }
    // 6. Late night / off-peak
    else if (isLateNight) {
      status = 'clear';
      cause = null;
      causeReason = 'Off-peak hours — road is clear and moving smoothly.';
    }

    return {
      ...c,
      status,
      cause,
      causeReason,
      updatedAt: nowIso,
    };
  });
}
