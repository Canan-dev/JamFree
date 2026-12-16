import { NextRequest, NextResponse } from 'next/server';

export interface PlaceSuggestion {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lng: number;
  source: 'kampala' | 'osm';
}

export const KAMPALA_POPULAR_PLACES: PlaceSuggestion[] = [
  { id: 'cbd', name: 'Kampala CBD (City Square)', subtitle: 'Central Division, Kampala', lat: 0.3136, lng: 32.5811, source: 'kampala' },
  { id: 'clock-tower', name: 'Clock Tower', subtitle: 'Entebbe Rd / Queens Way', lat: 0.3088, lng: 32.5784, source: 'kampala' },
  { id: 'nakawa', name: 'Nakawa', subtitle: 'Jinja Rd, Kampala', lat: 0.3264, lng: 32.6175, source: 'kampala' },
  { id: 'wandegeya', name: 'Wandegeya', subtitle: 'Bombo Rd, Kampala', lat: 0.3316, lng: 32.5702, source: 'kampala' },
  { id: 'busega', name: 'Busega', subtitle: 'Masaka Rd / Northern Bypass', lat: 0.3025, lng: 32.5236, source: 'kampala' },
  { id: 'makerere', name: 'Makerere University', subtitle: 'Makerere Hill, Kampala', lat: 0.3335, lng: 32.5675, source: 'kampala' },
  { id: 'mulago', name: 'Mulago Hospital', subtitle: 'Mulago Hill, Kampala', lat: 0.3384, lng: 32.5762, source: 'kampala' },
  { id: 'acacia-mall', name: 'Acacia Mall', subtitle: 'Kololo / Kamwokya', lat: 0.3346, lng: 32.5869, source: 'kampala' },
  { id: 'kololo', name: 'Kololo', subtitle: 'Kololo Hill, Kampala', lat: 0.3268, lng: 32.5936, source: 'kampala' },
  { id: 'kamwokya', name: 'Kamwokya', subtitle: 'Kira Rd, Kampala', lat: 0.3388, lng: 32.5877, source: 'kampala' },
  { id: 'bukoto', name: 'Bukoto', subtitle: 'Kira Rd / Ntinda Rd', lat: 0.3478, lng: 32.5994, source: 'kampala' },
  { id: 'ntinda', name: 'Ntinda', subtitle: 'Ntinda Junction, Kampala', lat: 0.3547, lng: 32.6134, source: 'kampala' },
  { id: 'kiwatule', name: 'Kiwatule', subtitle: 'Northern Bypass / Ntinda', lat: 0.3638, lng: 32.6245, source: 'kampala' },
  { id: 'najjera', name: 'Najjera', subtitle: 'Kira Municipality', lat: 0.3865, lng: 32.6152, source: 'kampala' },
  { id: 'kyambogo', name: 'Kyambogo University', subtitle: 'Banda / Jinja Rd', lat: 0.3497, lng: 32.6285, source: 'kampala' },
  { id: 'bugolobi', name: 'Bugolobi', subtitle: 'Spring Rd, Kampala', lat: 0.3156, lng: 32.6177, source: 'kampala' },
  { id: 'luzira', name: 'Luzira', subtitle: 'Port Bell Rd, Kampala', lat: 0.3005, lng: 32.6425, source: 'kampala' },
  { id: 'kabalagala', name: 'Kabalagala', subtitle: 'Gaba Rd, Kampala', lat: 0.2981, lng: 32.6003, source: 'kampala' },
  { id: 'kansanga', name: 'Kansanga', subtitle: 'Gaba Rd, Kampala', lat: 0.2869, lng: 32.6077, source: 'kampala' },
  { id: 'bunga', name: 'Bunga', subtitle: 'Gaba Rd, Kampala', lat: 0.2742, lng: 32.6164, source: 'kampala' },
  { id: 'munyonyo', name: 'Munyonyo', subtitle: 'Speke Resort / Salama Rd', lat: 0.2424, lng: 32.6168, source: 'kampala' },
  { id: 'zana', name: 'Zana', subtitle: 'Entebbe Rd, Kampala', lat: 0.2624, lng: 32.5637, source: 'kampala' },
  { id: 'kibuye', name: 'Kibuye', subtitle: 'Entebbe Rd / Salama Rd', lat: 0.2948, lng: 32.5754, source: 'kampala' },
  { id: 'natete', name: 'Natete', subtitle: 'Masaka Rd / Rubaga Rd', lat: 0.2974, lng: 32.5416, source: 'kampala' },
  { id: 'rubaga', name: 'Rubaga Cathedral', subtitle: 'Rubaga Hill, Kampala', lat: 0.3025, lng: 32.5522, source: 'kampala' },
  { id: 'mengo', name: 'Mengo', subtitle: 'Mengo / Namirembe Rd', lat: 0.3086, lng: 32.5612, source: 'kampala' },
  { id: 'bakuli', name: 'Bakuli', subtitle: 'Hoima Rd / Namirembe Rd', lat: 0.3186, lng: 32.5618, source: 'kampala' },
  { id: 'nansana', name: 'Nansana', subtitle: 'Hoima Rd, Wakiso', lat: 0.3638, lng: 32.5284, source: 'kampala' },
  { id: 'kalerwe', name: 'Kalerwe', subtitle: 'Bombo Rd / Gayaza Rd', lat: 0.3514, lng: 32.5724, source: 'kampala' },
  { id: 'kawempe', name: 'Kawempe', subtitle: 'Bombo Rd, Kampala', lat: 0.3712, lng: 32.5635, source: 'kampala' },
  { id: 'gayaza', name: 'Gayaza', subtitle: 'Gayaza Rd, Wakiso', lat: 0.4495, lng: 32.6111, source: 'kampala' },
  { id: 'entebbe-airport', name: 'Entebbe International Airport', subtitle: 'Entebbe, Uganda', lat: 0.0424, lng: 32.4435, source: 'kampala' },
  { id: 'garden-city', name: 'Garden City Mall', subtitle: 'Yusuf Lule Rd, Kampala', lat: 0.3198, lng: 32.5912, source: 'kampala' },
  { id: 'arena-mall', name: 'Arena Mall', subtitle: 'Nsambya, Kampala', lat: 0.2994, lng: 32.5877, source: 'kampala' },
  { id: 'spear-motors', name: 'Spear Motors (Nakawa)', subtitle: 'Jinja Rd, Kampala', lat: 0.3316, lng: 32.6256, source: 'kampala' },
  { id: 'namboole', name: 'Namboole Stadium', subtitle: 'Bweyogerere, Jinja Rd', lat: 0.3472, lng: 32.6589, source: 'kampala' },
];

interface CacheEntry {
  expiresAt: number;
  results: PlaceSuggestion[];
}

const searchCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 300_000;

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 100);
  const proParam = req.nextUrl.searchParams.get('pro');
  const isPro = proParam === '1' || proParam === 'true';

  if (!q) {
    return NextResponse.json({ places: KAMPALA_POPULAR_PLACES.slice(0, 8) });
  }

  const normalized = q.toLowerCase();
  const localMatches = KAMPALA_POPULAR_PLACES.filter(
    (p) =>
      p.name.toLowerCase().includes(normalized) ||
      p.subtitle.toLowerCase().includes(normalized)
  ).slice(0, 6);

  if (!isPro) {
    return NextResponse.json({ places: localMatches.slice(0, 8) });
  }

  const cacheKey = `pro:${normalized}`;
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ places: cached.results });
  }

  let osmMatches: PlaceSuggestion[] = [];
  if (q.length >= 2) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ug&limit=8&q=${encodeURIComponent(
        q
      )}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'JamFree-Uganda/1.0',
          Accept: 'application/json',
        },
      });
      clearTimeout(timeout);

      if (res.ok) {
        const items = (await res.json()) as Array<{
          place_id: number;
          display_name: string;
          lat: string;
          lon: string;
        }>;
        osmMatches = items
          .map((item): PlaceSuggestion | null => {
            const lat = Number.parseFloat(item.lat);
            const lng = Number.parseFloat(item.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            const parts = item.display_name.split(',').map((s) => s.trim());
            const name = parts[0] || q;
            const subtitle = parts.slice(1, 3).join(', ') || 'Uganda';
            return {
              id: `osm-${item.place_id}`,
              name,
              subtitle,
              lat,
              lng,
              source: 'osm',
            };
          })
          .filter((p): p is PlaceSuggestion => p !== null);
      }
    } catch {
      // Fall back gracefully to built-in Kampala places
    }
  }

  // Merge local matches first, then deduplicated OSM matches
  const merged: PlaceSuggestion[] = [...localMatches];
  for (const osm of osmMatches) {
    const duplicate = merged.some(
      (m) =>
        m.name.toLowerCase() === osm.name.toLowerCase() ||
        (Math.abs(m.lat - osm.lat) < 0.002 && Math.abs(m.lng - osm.lng) < 0.002)
    );
    if (!duplicate) merged.push(osm);
  }

  const finalResults = merged.slice(0, 8);
  if (searchCache.size >= 300) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    results: finalResults,
  });

  return NextResponse.json({ places: finalResults });
}
