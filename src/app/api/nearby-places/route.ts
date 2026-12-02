import { NextRequest, NextResponse } from 'next/server';

export interface NearbyPlace {
  id: string;
  name: string;
  category: 'hospital' | 'school' | 'fuel' | 'shop' | 'worship' | 'landmark';
  lat: number;
  lng: number;
}

interface CacheEntry {
  expiresAt: number;
  places: NearbyPlace[];
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 120_000;

function classifyPlace(tags: Record<string, string | undefined>): NearbyPlace['category'] {
  const amenity = tags.amenity ?? '';
  const healthcare = tags.healthcare ?? '';
  const shop = tags.shop ?? '';

  if (
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    amenity === 'pharmacy' ||
    healthcare !== ''
  ) {
    return 'hospital';
  }
  if (
    amenity === 'school' ||
    amenity === 'university' ||
    amenity === 'college' ||
    amenity === 'kindergarten'
  ) {
    return 'school';
  }
  if (amenity === 'fuel' || amenity === 'charging_station') {
    return 'fuel';
  }
  if (amenity === 'place_of_worship') {
    return 'worship';
  }
  if (
    shop !== '' ||
    amenity === 'marketplace' ||
    amenity === 'bank' ||
    amenity === 'restaurant'
  ) {
    return 'shop';
  }
  return 'landmark';
}

export async function GET(req: NextRequest) {
  const latParam = req.nextUrl.searchParams.get('lat');
  const lngParam = req.nextUrl.searchParams.get('lng');

  const lat = latParam ? Number.parseFloat(latParam) : NaN;
  const lng = lngParam ? Number.parseFloat(lngParam) : NaN;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ places: [] }, { status: 400 });
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ places: cached.places });
  }

  const radiusMeters = 1100;
  const query = `
    [out:json][timeout:8];
    (
      nwr["amenity"~"hospital|clinic|pharmacy|school|university|college|fuel|marketplace|bank|place_of_worship|police"](around:${radiusMeters},${lat},${lng});
      nwr["shop"~"supermarket|mall"](around:${radiusMeters},${lat},${lng});
    );
    out center 45;
  `;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(7000),
    });

    if (!res.ok) {
      return NextResponse.json({ places: [] });
    }

    const data = (await res.json()) as {
      elements?: Array<{
        id: number;
        type: string;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string | undefined>;
      }>;
    };

    const seenNames = new Set<string>();
    const places: NearbyPlace[] = [];

    for (const el of data.elements ?? []) {
      const name = el.tags?.name?.trim();
      if (!name || seenNames.has(name.toLowerCase())) continue;

      const pLat = el.lat ?? el.center?.lat;
      const pLng = el.lon ?? el.center?.lon;
      if (!Number.isFinite(pLat) || !Number.isFinite(pLng)) continue;

      seenNames.add(name.toLowerCase());
      places.push({
        id: `${el.type}-${el.id}`,
        name,
        category: classifyPlace(el.tags ?? {}),
        lat: pLat as number,
        lng: pLng as number,
      });

      if (places.length >= 35) break;
    }

    cache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      places,
    });

    return NextResponse.json({ places });
  } catch {
    return NextResponse.json({ places: [] });
  }
}
