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

interface CachedRoute {
  expiresAt: number;
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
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
      source: 'osrm-cache',
    });
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=full&geometries=geojson`;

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
      const route = data.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (route && Array.isArray(coords) && coords.length >= 2) {
        const distanceKm = route.distance / 1000;
        const durationMinutes = Math.max(1, Math.round(route.duration / 60));
        if (routeCache.size >= 300) {
          const oldestKey = routeCache.keys().next().value;
          if (oldestKey) routeCache.delete(oldestKey);
        }
        routeCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          coordinates: coords,
          distanceKm,
          durationMinutes,
        });
        return NextResponse.json({
          coordinates: coords,
          distanceKm,
          durationMinutes,
          source: 'osrm',
        });
      }
    }
  } catch {
    // Fall back gracefully if OSRM is unreachable
  }

  return NextResponse.json({
    coordinates: [
      [fromLng, fromLat],
      [toLng, toLat],
    ] as [number, number][],
    distanceKm: null,
    durationMinutes: null,
    source: 'fallback',
  });
}
