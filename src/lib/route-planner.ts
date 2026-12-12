import {
  distanceToCorridorKm,
  formatDistance,
  haversineKm,
  NearbyCorridorMatch,
  UserCoordinates,
} from '@/lib/location-traffic';
import { Corridor, TrafficStatus } from '@/types/traffic';

export interface DestinationPlace {
  id: string;
  name: string;
  subtitle?: string;
  lat: number;
  lng: number;
}

export interface AlternativeRoadOption {
  corridor: Corridor;
  jamLevel: 'clear' | 'slow';
  distanceKm: number;
  etaMinutes: number;
  reason: string;
}

export interface DestinationRouteAnalysis {
  destination: DestinationPlace;
  origin: { lat: number; lng: number; label: string };
  directDistanceKm: number;
  roadDistanceKm: number;
  etaMinutes: number;
  arrivalTimeLabel: string;
  destinationCorridor: NearbyCorridorMatch;
  currentCorridor: NearbyCorridorMatch;
  currentReachedName: string;
  routeCorridors: NearbyCorridorMatch[];
  jammedRouteNames: string[];
  slowRouteNames: string[];
  hasJam: boolean;
  overallStatus: TrafficStatus;
  statusHeadline: string;
  statusDetail: string;
  alternativeRoads: AlternativeRoadOption[];
  bestAlternativeEtaMinutes: number | null;
  timeSavedMinutes: number;
  arrived: boolean;
}

const KAMPALA_CBD_ORIGIN = {
  lat: 0.3136,
  lng: 32.5811,
  label: 'Kampala CBD',
};

const SPEED_KMH: Record<TrafficStatus, number> = {
  clear: 34,
  slow: 18,
  jammed: 9,
};

export function formatEtaDuration(minutes: number): string {
  if (minutes <= 1) return '1 min';
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export function formatRemainingDistance(km: number): string {
  if (km < 1) {
    return `${Math.max(0, Math.round(km * 1000))} m`;
  }
  return `${km.toFixed(1)} km`;
}

function polylineDistanceKm(coords: [number, number][]): number {
  let total = 0;
  for (let i = 0; i < coords.length - 1; i += 1) {
    total += haversineKm(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]);
  }
  return total;
}

function formatArrivalClock(minutesFromNow: number): string {
  const arrival = new Date(Date.now() + minutesFromNow * 60_000);
  const timeStr = arrival.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Kampala',
  });
  return `${timeStr} EAT`;
}

function estimateTravelMinutes(
  roadDistanceKm: number,
  status: TrafficStatus,
  routeCorridors: NearbyCorridorMatch[]
): number {
  if (roadDistanceKm <= 0.045) return 0;

  let effectiveSpeed = SPEED_KMH[status];
  if (routeCorridors.length > 0) {
    const avgSpeed =
      routeCorridors.reduce((sum, item) => sum + SPEED_KMH[item.corridor.status], 0) /
      routeCorridors.length;
    effectiveSpeed = avgSpeed * 0.65 + SPEED_KMH[status] * 0.35;
  }

  return Math.max(1, Math.round((roadDistanceKm / Math.max(6, effectiveSpeed)) * 60));
}

export function trimRouteToOrigin(
  routeCoordinates: [number, number][],
  origin: { lat: number; lng: number }
): [number, number][] {
  if (routeCoordinates.length < 2) return routeCoordinates;

  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < routeCoordinates.length; i += 1) {
    const [lng, lat] = routeCoordinates[i];
    const d = haversineKm(origin.lat, origin.lng, lat, lng);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }

  // Keep remaining points from the next vertex onward so the line never backtracks
  const nextIdx = Math.min(routeCoordinates.length - 1, bestIdx + 1);
  return [[origin.lng, origin.lat], ...routeCoordinates.slice(nextIdx)];
}

export function analyzeDestinationRoute(
  userLocation: UserCoordinates | null,
  destination: DestinationPlace,
  corridors: Corridor[],
  routeCoordinates?: [number, number][] | null,
  roadDistanceOverrideKm?: number | null
): DestinationRouteAnalysis | null {
  if (corridors.length === 0) return null;

  const origin = userLocation
    ? {
        lat: userLocation.lat,
        lng: userLocation.lng,
        label: userLocation.label ?? 'Your Location',
      }
    : KAMPALA_CBD_ORIGIN;

  const directDistanceKm = haversineKm(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng
  );
  const arrived = Boolean(userLocation) && directDistanceKm <= 0.045;
  const livePolylineKm =
    routeCoordinates && routeCoordinates.length >= 2
      ? polylineDistanceKm(routeCoordinates)
      : null;
  const roadDistanceKm = arrived
    ? 0
    : typeof livePolylineKm === 'number' &&
        Number.isFinite(livePolylineKm) &&
        livePolylineKm > 0.045
      ? livePolylineKm
      : typeof roadDistanceOverrideKm === 'number' &&
          Number.isFinite(roadDistanceOverrideKm) &&
          roadDistanceOverrideKm > 0
        ? Math.max(0.05, roadDistanceOverrideKm)
        : Math.max(0.05, directDistanceKm * 1.32);

  // Closest corridor to user's current position ("where I have reached")
  const originRanked: NearbyCorridorMatch[] = corridors
    .map((corridor) => ({
      corridor,
      distanceKm: distanceToCorridorKm(origin.lat, origin.lng, corridor),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const currentCorridor = originRanked[0];
  const currentReachedName =
    currentCorridor.distanceKm <= 2.5
      ? `${currentCorridor.corridor.name} (${currentCorridor.corridor.segment})`
      : origin.label;

  // Closest corridor to the destination
  const destRanked: NearbyCorridorMatch[] = corridors
    .map((corridor) => ({
      corridor,
      distanceKm: distanceToCorridorKm(destination.lat, destination.lng, corridor),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const destinationCorridor = destRanked[0];

  // Sample points along the actual road polyline (or straight-line fallback) to detect corridors on the way
  const corridorById = new Map(corridors.map((c) => [c.id, c]));
  const minPathDist = new Map<string, number>();

  if (routeCoordinates && routeCoordinates.length >= 2) {
    const step = Math.max(1, Math.floor(routeCoordinates.length / 24));
    for (let i = 0; i < routeCoordinates.length; i += step) {
      const [sLng, sLat] = routeCoordinates[i];
      for (const c of corridors) {
        const d = distanceToCorridorKm(sLat, sLng, c);
        const prev = minPathDist.get(c.id);
        if (prev === undefined || d < prev) {
          minPathDist.set(c.id, d);
        }
      }
    }
    const [endLng, endLat] = routeCoordinates[routeCoordinates.length - 1];
    for (const c of corridors) {
      const d = distanceToCorridorKm(endLat, endLng, c);
      const prev = minPathDist.get(c.id);
      if (prev === undefined || d < prev) {
        minPathDist.set(c.id, d);
      }
    }
  } else {
    const sampleCount = Math.min(8, Math.max(3, Math.ceil(directDistanceKm / 1.5)));
    for (let i = 0; i <= sampleCount; i += 1) {
      const t = i / sampleCount;
      const sLat = origin.lat + (destination.lat - origin.lat) * t;
      const sLng = origin.lng + (destination.lng - origin.lng) * t;
      for (const c of corridors) {
        const d = distanceToCorridorKm(sLat, sLng, c);
        const prev = minPathDist.get(c.id);
        if (prev === undefined || d < prev) {
          minPathDist.set(c.id, d);
        }
      }
    }
  }

  const routeCorridors: NearbyCorridorMatch[] = Array.from(minPathDist.entries())
    .filter(([, dist]) => dist <= 1.8)
    .map(([id, distanceKm]) => ({
      corridor: corridorById.get(id)!,
      distanceKm,
    }))
    .sort((a, b) => {
      const rank = { jammed: 0, slow: 1, clear: 2 };
      if (rank[a.corridor.status] !== rank[b.corridor.status]) {
        return rank[a.corridor.status] - rank[b.corridor.status];
      }
      return a.distanceKm - b.distanceKm;
    });

  const jammedOnRoute = routeCorridors.filter((r) => r.corridor.status === 'jammed');
  const slowOnRoute = routeCorridors.filter((r) => r.corridor.status === 'slow');

  let overallStatus: TrafficStatus = destinationCorridor.corridor.status;
  if (jammedOnRoute.length > 0 || destinationCorridor.corridor.status === 'jammed') {
    overallStatus = 'jammed';
  } else if (slowOnRoute.length > 0 || destinationCorridor.corridor.status === 'slow') {
    overallStatus = 'slow';
  }

  const hasJam = overallStatus !== 'clear';
  const etaMinutes = estimateTravelMinutes(roadDistanceKm, overallStatus, routeCorridors);
  const arrivalTimeLabel = formatArrivalClock(etaMinutes);

  // Suggest alternative roads with NO jam (clear) first, then LOWER jam (slow)
  const alternativeRoads: AlternativeRoadOption[] = [];
  const addedAltIds = new Set<string>();

  const congestedSources = [
    ...(destinationCorridor.corridor.status !== 'clear'
      ? [destinationCorridor.corridor]
      : []),
    ...jammedOnRoute.map((r) => r.corridor),
    ...slowOnRoute.map((r) => r.corridor),
  ];

  // 1. Direct bypasses of jammed/slow corridors (clear first, then slow if source is jammed)
  for (const source of congestedSources) {
    for (const bypass of source.bypasses) {
      if (addedAltIds.has(bypass.corridorId)) continue;
      const candidate = corridorById.get(bypass.corridorId);
      if (!candidate) continue;
      const isBetter =
        candidate.status === 'clear' ||
        (source.status === 'jammed' && candidate.status === 'slow');
      if (!isBetter) continue;

      addedAltIds.add(candidate.id);
      const distKm = minPathDist.get(candidate.id) ?? distanceToCorridorKm(destination.lat, destination.lng, candidate);
      const altDistance = roadDistanceKm * 1.12;
      const altEta = Math.max(
        2,
        Math.round((altDistance / SPEED_KMH[candidate.status]) * 60)
      );
      alternativeRoads.push({
        corridor: candidate,
        jamLevel: candidate.status === 'clear' ? 'clear' : 'slow',
        distanceKm: distKm,
        etaMinutes: altEta,
        reason: bypass.hint,
      });
    }
  }

  // 2. Other clear (no jam) or lower-jam (slow) corridors near the destination or route
  if (hasJam) {
    const fallbackCandidates = destRanked
      .filter((item) => {
        if (addedAltIds.has(item.corridor.id)) return false;
        if (item.corridor.id === destinationCorridor.corridor.id) return false;
        if (item.corridor.status === 'clear') return true;
        return overallStatus === 'jammed' && item.corridor.status === 'slow';
      })
      .slice(0, 4);

    for (const item of fallbackCandidates) {
      addedAltIds.add(item.corridor.id);
      const altDistance = roadDistanceKm * 1.15;
      const altEta = Math.max(
        2,
        Math.round((altDistance / SPEED_KMH[item.corridor.status]) * 60)
      );
      alternativeRoads.push({
        corridor: item.corridor,
        jamLevel: item.corridor.status === 'clear' ? 'clear' : 'slow',
        distanceKm: item.distanceKm,
        etaMinutes: altEta,
        reason: `${item.corridor.segment} (${formatDistance(item.distanceKm)} from destination)`,
      });
    }
  }

  // Sort: No Jam (clear) first, then Lower Jam (slow), then shortest ETA
  alternativeRoads.sort((a, b) => {
    if (a.jamLevel !== b.jamLevel) return a.jamLevel === 'clear' ? -1 : 1;
    return a.etaMinutes - b.etaMinutes;
  });

  const topAlternatives = alternativeRoads.slice(0, 3);
  const bestAlternativeEtaMinutes =
    topAlternatives.length > 0 ? topAlternatives[0].etaMinutes : null;
  const timeSavedMinutes =
    bestAlternativeEtaMinutes !== null && etaMinutes > bestAlternativeEtaMinutes
      ? etaMinutes - bestAlternativeEtaMinutes
      : 0;

  let statusHeadline = `Road to ${destination.name} is Clear`;
  let statusDetail = `No jam detected near ${destinationCorridor.corridor.name}. Estimated ${formatEtaDuration(
    etaMinutes
  )} (${roadDistanceKm.toFixed(1)} km).`;

  if (arrived) {
    statusHeadline = `You have reached ${destination.name}`;
    statusDetail = `You are within 150m of ${destination.name}.`;
  } else if (overallStatus === 'jammed') {
    const mainJam =
      destinationCorridor.corridor.status === 'jammed'
        ? destinationCorridor.corridor
        : jammedOnRoute[0]?.corridor ?? destinationCorridor.corridor;
    const causePart = mainJam.cause ? ` due to ${mainJam.cause}` : '';
    statusHeadline = `Heavy Jam going to ${destination.name}`;
    statusDetail = `${mainJam.name} is jammed${causePart}. Estimated ${formatEtaDuration(
      etaMinutes
    )}${
      topAlternatives.length > 0
        ? ` — try ${topAlternatives[0].corridor.name} (${
            topAlternatives[0].jamLevel === 'clear' ? 'No Jam' : 'Lower Jam'
          }).`
        : '.'
    }`;
  } else if (overallStatus === 'slow') {
    const mainSlow =
      destinationCorridor.corridor.status === 'slow'
        ? destinationCorridor.corridor
        : slowOnRoute[0]?.corridor ?? destinationCorridor.corridor;
    const causePart = mainSlow.cause ? ` (${mainSlow.cause})` : '';
    statusHeadline = `Slow Traffic toward ${destination.name}`;
    statusDetail = `${mainSlow.name} has slow flow${causePart}. Estimated ${formatEtaDuration(
      etaMinutes
    )}.`;
  }

  return {
    destination,
    origin,
    directDistanceKm,
    roadDistanceKm,
    etaMinutes,
    arrivalTimeLabel,
    destinationCorridor,
    currentCorridor,
    currentReachedName,
    routeCorridors,
    jammedRouteNames: jammedOnRoute.map((r) => r.corridor.name),
    slowRouteNames: slowOnRoute.map((r) => r.corridor.name),
    hasJam,
    overallStatus,
    statusHeadline,
    statusDetail,
    alternativeRoads: topAlternatives,
    bestAlternativeEtaMinutes,
    timeSavedMinutes,
    arrived,
  };
}
