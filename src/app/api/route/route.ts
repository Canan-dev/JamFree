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

export async function GET(req: NextRequest) {
  const fromLat = Number.parseFloat(req.nextUrl.searchParams.get('fromLat') ?? '');
  const fromLng = Number.parseFloat(req.nextUrl.searchParams.get('fromLng') ?? '');
  const toLat = Number.parseFloat(req.nextUrl.searchParams.get('toLat') ?? '');
  const toLng = Number.parseFloat(req.nextUrl.searchParams.get('toLng') ?? '');

  if (
    !isValidLatitude(fromLat) ||
    !isValidLongitude(fromLng) ||
    !isValidLatitude(toLat) ||
    !isValidLongitude(toLng)
  ) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 });
  }

  const cacheKey = `${fromLat.toFixed(4)},${fromLng.toFixed(4)}->${toLat.toFixed(4)},${toLng.toFixed(4)}`;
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
    const timeout = setTimeout(() => controller.abort(), 8000);
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson&alternatives=true`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'JamFreePWA/1.0 (Kampala Traffic Assistant)',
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

  return NextResponse.json({
    coordinates: [] as [number, number][],
    alternatives: [] as RouteGeometryItem[],
    distanceKm: null,
    durationMinutes: null,
    source: 'unavailable',
    error: 'Road routing unavailable offline or while OSRM is unreachable.',
  });
}
