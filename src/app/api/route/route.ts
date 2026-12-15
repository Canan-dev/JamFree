import { NextRequest, NextResponse } from 'next/server';
import { isValidLatitude, isValidLongitude } from '@/lib/security';

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance: number;
    duration: number;
    geometry?: {
      type: string;
      coordinates: [number, number][];
    };
  }>;
}

interface RouteGeometryItem {
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
}

interface CachedRoute extends RouteGeometryItem {
  expiresAt: number;
  alternatives: RouteGeometryItem[];
}

const routeCache = new Map<string, CachedRoute>();
const CACHE_TTL_MS = 120_000;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildInterpolatedPath(
  startLng: number,
  startLat: number,
  endLng: number,
  endLat: number,
  steps = 24
): [number, number][] {
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    coords.push([
      startLng + (endLng - startLng) * t,
      startLat + (endLat - startLat) * t,
    ]);
  }
  return coords;
}

export async function GET(req: NextRequest) {
  const rawStartLat = Number.parseFloat(
    req.nextUrl.searchParams.get('startLat') ??
      req.nextUrl.searchParams.get('fromLat') ??
      ''
  );
  const rawStartLng = Number.parseFloat(
    req.nextUrl.searchParams.get('startLng') ??
      req.nextUrl.searchParams.get('fromLng') ??
      ''
  );
  const startLat = isValidLatitude(rawStartLat) ? rawStartLat : 0.3136;
  const startLng = isValidLongitude(rawStartLng) ? rawStartLng : 32.5811;
  const endLat = Number.parseFloat(
    req.nextUrl.searchParams.get('endLat') ??
      req.nextUrl.searchParams.get('toLat') ??
      ''
  );
  const endLng = Number.parseFloat(
    req.nextUrl.searchParams.get('endLng') ??
      req.nextUrl.searchParams.get('toLng') ??
      ''
  );

  if (!isValidLatitude(endLat) || !isValidLongitude(endLng)) {
    return NextResponse.json({ error: 'Invalid destination coordinates' }, { status: 400 });
  }

  const cacheKey = `${startLat.toFixed(4)},${startLng.toFixed(4)}->${endLat.toFixed(4)},${endLng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({
      coordinates: cached.coordinates,
      distanceKm: cached.distanceKm,
      durationMinutes: cached.durationMinutes,
      alternatives: cached.alternatives,
      source: 'osrm-cache',
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&alternatives=true`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'JamFree-Kampala/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);

    if (res.ok) {
      const data = (await res.json()) as OsrmRouteResponse;
      const validRoutes: RouteGeometryItem[] = (data.routes ?? [])
        .filter(
          (r) =>
            Array.isArray(r.geometry?.coordinates) &&
            r.geometry.coordinates.length >= 2
        )
        .map((r) => ({
          coordinates: r.geometry!.coordinates,
          distanceKm: r.distance / 1000,
          durationMinutes: Math.max(1, Math.round(r.duration / 60)),
        }));

      if (validRoutes.length > 0) {
        const primary = validRoutes[0];
        const alternatives = validRoutes.slice(1, 3);

        if (routeCache.size >= 300) {
          const oldestKey = routeCache.keys().next().value;
          if (oldestKey) routeCache.delete(oldestKey);
        }
        routeCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          coordinates: primary.coordinates,
          distanceKm: primary.distanceKm,
          durationMinutes: primary.durationMinutes,
          alternatives,
        });

        return NextResponse.json({
          coordinates: primary.coordinates,
          distanceKm: primary.distanceKm,
          durationMinutes: primary.durationMinutes,
          alternatives,
          source: 'osrm',
        });
      }
    }
  } catch {
    // Gracefully handle OSRM network/timeout errors
  }

  const fallbackCoords = buildInterpolatedPath(startLng, startLat, endLng, endLat);
  const fallbackDistanceKm = Math.max(
    0.05,
    haversineKm(startLat, startLng, endLat, endLng) * 1.25
  );
  const fallbackDurationMinutes = Math.max(
    1,
    Math.round((fallbackDistanceKm / 26) * 60)
  );

  return NextResponse.json({
    coordinates: fallbackCoords,
    alternatives: [] as RouteGeometryItem[],
    distanceKm: fallbackDistanceKm,
    durationMinutes: fallbackDurationMinutes,
    source: 'interpolated-fallback',
  });
}
