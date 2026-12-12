import { Corridor } from '@/types/traffic';

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
  heading?: number | null;
  speed?: number | null;
  isSimulated?: boolean;
  label?: string;
}

export interface NearbyCorridorMatch {
  corridor: Corridor;
  distanceKm: number;
}

export interface FreeRoadOption {
  corridor: Corridor;
  distanceKm: number;
  hint: string;
}

export interface LocationTrafficSummary {
  nearest: NearbyCorridorMatch;
  nearbyCorridors: NearbyCorridorMatch[];
  nearbyIssues: NearbyCorridorMatch[];
  freeRoads: FreeRoadOption[];
  outsideKampala: boolean;
  headline: string;
  detail: string;
}

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Shortest distance in km from point P to segment AB using local equirectangular projection.
 */
function pointToSegmentDistanceKm(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number
): number {
  const cosLat = Math.cos(toRad(pLat));
  const px = pLng * cosLat;
  const py = pLat;
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return haversineKm(pLat, pLng, aLat, aLng);
  }

  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));

  const closestLng = (ax + t * dx) / cosLat;
  const closestLat = ay + t * dy;

  return haversineKm(pLat, pLng, closestLat, closestLng);
}

export function distanceToCorridorKm(
  lat: number,
  lng: number,
  corridor: Corridor
): number {
  const coords = corridor.coordinates;
  if (coords.length === 0) {
    return haversineKm(lat, lng, corridor.center[0], corridor.center[1]);
  }
  if (coords.length === 1) {
    return haversineKm(lat, lng, coords[0][0], coords[0][1]);
  }

  let minKm = Infinity;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const d = pointToSegmentDistanceKm(
      lat,
      lng,
      coords[i][0],
      coords[i][1],
      coords[i + 1][0],
      coords[i + 1][1]
    );
    if (d < minKm) minKm = d;
  }
  return minKm;
}

export function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    const meters = Math.max(50, Math.round((distanceKm * 1000) / 50) * 50);
    return `${meters}m away`;
  }
  return `${distanceKm.toFixed(1)} km away`;
}

export function analyzeLocationTraffic(
  coords: UserCoordinates,
  corridors: Corridor[]
): LocationTrafficSummary | null {
  if (corridors.length === 0) return null;

  const ranked: NearbyCorridorMatch[] = corridors
    .map((corridor) => ({
      corridor,
      distanceKm: distanceToCorridorKm(coords.lat, coords.lng, corridor),
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const nearest = ranked[0];
  const outsideKampala = nearest.distanceKm > 25;

  const nearbyCorridors = ranked.filter((item) => item.distanceKm <= 3.5);

  const nearbyIssues = nearbyCorridors
    .filter(
      (item) =>
        item.corridor.status === 'jammed' || item.corridor.status === 'slow'
    )
    .slice(0, 3);

  // Build list of Free (Clear) roads the user can take to pass through traffic
  const byId = new Map(ranked.map((r) => [r.corridor.id, r]));
  const freeRoads: FreeRoadOption[] = [];
  const addedFreeIds = new Set<string>();

  // 1. Prioritize direct clear bypasses of the nearest road (or nearby jammed roads)
  const issueSources =
    nearest.corridor.status !== 'clear'
      ? [nearest.corridor, ...nearbyIssues.map((i) => i.corridor)]
      : nearbyIssues.map((i) => i.corridor);

  for (const issueCorridor of issueSources) {
    for (const bypass of issueCorridor.bypasses) {
      if (addedFreeIds.has(bypass.corridorId)) continue;
      const match = byId.get(bypass.corridorId);
      if (match && match.corridor.status === 'clear') {
        addedFreeIds.add(bypass.corridorId);
        freeRoads.push({
          corridor: match.corridor,
          distanceKm: match.distanceKm,
          hint: bypass.hint,
        });
      }
    }
  }

  // 2. Fill up to 3 nearest Clear roads overall if needed
  for (const item of ranked) {
    if (freeRoads.length >= 3) break;
    if (
      item.corridor.status === 'clear' &&
      !addedFreeIds.has(item.corridor.id) &&
      item.corridor.id !== nearest.corridor.id
    ) {
      addedFreeIds.add(item.corridor.id);
      freeRoads.push({
        corridor: item.corridor,
        distanceKm: item.distanceKm,
        hint: item.corridor.segment,
      });
    }
  }

  const { corridor } = nearest;
  const distText = formatDistance(nearest.distanceKm);

  if (outsideKampala) {
    return {
      nearest,
      nearbyCorridors: [],
      nearbyIssues: [],
      freeRoads,
      outsideKampala: true,
      headline: `You are ${Math.round(nearest.distanceKm)} km from Kampala`,
      detail: `Closest monitored road is ${corridor.name} (${corridor.segment}), currently ${corridor.status.toUpperCase()}.`,
    };
  }

  if (corridor.status === 'jammed') {
    const causePart = corridor.cause ? ` due to ${corridor.cause}` : '';
    const bypass = freeRoads[0];
    return {
      nearest,
      nearbyCorridors,
      nearbyIssues,
      freeRoads,
      outsideKampala: false,
      headline: `Heavy traffic near you on ${corridor.name}`,
      detail: `${corridor.segment} (${distText}) is jammed${causePart}.${
        bypass ? ` Free road: ${bypass.corridor.name} (${bypass.hint}).` : ''
      }`,
    };
  }

  if (corridor.status === 'slow') {
    const causePart = corridor.cause ? ` (${corridor.cause})` : '';
    return {
      nearest,
      nearbyCorridors,
      nearbyIssues,
      freeRoads,
      outsideKampala: false,
      headline: `Slow flow near you on ${corridor.name}`,
      detail: `${corridor.segment} (${distText}) is moving slowly${causePart}.`,
    };
  }

  if (nearbyIssues.length > 0) {
    const issue = nearbyIssues[0];
    return {
      nearest,
      nearbyCorridors,
      nearbyIssues,
      freeRoads,
      outsideKampala: false,
      headline: `${corridor.name} near you is Clear`,
      detail: `Watch out: ${issue.corridor.name} (${formatDistance(
        issue.distanceKm
      )}) is ${issue.corridor.status}.`,
    };
  }

  return {
    nearest,
    nearbyCorridors,
    nearbyIssues,
    freeRoads,
    outsideKampala: false,
    headline: `Traffic near you is Clear on ${corridor.name}`,
    detail: `${corridor.segment} (${distText}) is flowing smoothly.`,
  };
}
