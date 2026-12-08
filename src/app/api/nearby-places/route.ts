import { NextRequest, NextResponse } from 'next/server';
import { isValidLatitude, isValidLongitude } from '@/lib/security';

export interface NearbyPlace {
  id: string;
  name: string;
  typeLabel: string;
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

function formatTagLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function classifyPlace(tags: Record<string, string | undefined>): {
  category: NearbyPlace['category'];
  typeLabel: string;
} {
  const amenity = tags.amenity ?? '';
  const healthcare = tags.healthcare ?? '';
  const shop = tags.shop ?? '';
  const tourism = tags.tourism ?? '';
  const office = tags.office ?? '';
  const building = tags.building ?? '';
  const leisure = tags.leisure ?? '';

  if (
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    amenity === 'pharmacy' ||
    healthcare !== ''
  ) {
    return {
      category: 'hospital',
      typeLabel: formatTagLabel(amenity || healthcare || 'Hospital'),
    };
  }
  if (
    amenity === 'school' ||
    amenity === 'university' ||
    amenity === 'college' ||
    amenity === 'kindergarten'
  ) {
    return {
      category: 'school',
      typeLabel: formatTagLabel(amenity),
    };
  }
  if (amenity === 'fuel' || amenity === 'charging_station') {
    return {
      category: 'fuel',
      typeLabel: 'Fuel Station',
    };
  }
  if (amenity === 'place_of_worship') {
    const religion = tags.religion ? formatTagLabel(tags.religion) : '';
    return {
      category: 'worship',
      typeLabel: religion ? `${religion} Worship` : 'Place of Worship',
    };
  }
  if (
    shop !== '' ||
    amenity === 'marketplace' ||
    amenity === 'bank' ||
    amenity === 'restaurant'
  ) {
    return {
      category: 'shop',
      typeLabel: formatTagLabel(shop || amenity),
    };
  }
  if (tourism !== '') {
    return { category: 'landmark', typeLabel: formatTagLabel(tourism) };
  }
  if (office !== '') {
    return { category: 'landmark', typeLabel: `${formatTagLabel(office)} Office` };
  }
  if (leisure !== '') {
    return { category: 'landmark', typeLabel: formatTagLabel(leisure) };
  }
  if (building !== '' && building !== 'yes') {
    return { category: 'landmark', typeLabel: formatTagLabel(building) };
  }
  return { category: 'landmark', typeLabel: 'Building' };
}

export async function GET(req: NextRequest) {
  const latParam = req.nextUrl.searchParams.get('lat');
  const lngParam = req.nextUrl.searchParams.get('lng');

  const lat = latParam ? Number.parseFloat(latParam) : NaN;
  const lng = lngParam ? Number.parseFloat(lngParam) : NaN;

  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return NextResponse.json({ places: [] }, { status: 400 });
  }

  const cacheKey = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ places: cached.places });
  }

  const radiusMeters = 1000;
  const query = `
    [out:json][timeout:8];
    (
      nwr["amenity"~"hospital|clinic|pharmacy|school|university|college|fuel|marketplace|bank|place_of_worship|police|restaurant|bus_station"](around:${radiusMeters},${lat},${lng});
      nwr["shop"~"supermarket|mall|department_store"](around:${radiusMeters},${lat},${lng});
      nwr["tourism"~"hotel|guest_house|hostel"](around:${radiusMeters},${lat},${lng});
      nwr["building"]["name"](around:${radiusMeters},${lat},${lng});
      nwr["office"]["name"](around:${radiusMeters},${lat},${lng});
      nwr["leisure"~"park|stadium|sports_centre"]["name"](around:${radiusMeters},${lat},${lng});
    );
    out center 75;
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
      const { category, typeLabel } = classifyPlace(el.tags ?? {});
      places.push({
        id: `${el.type}-${el.id}`,
        name,
        typeLabel,
        category,
        lat: pLat as number,
        lng: pLng as number,
      });

      if (places.length >= 65) break;
    }

    if (cache.size >= 300) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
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
