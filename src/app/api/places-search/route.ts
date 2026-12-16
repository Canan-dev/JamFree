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

export const UGANDA_PRO_PLACES: PlaceSuggestion[] = [
  { id: 'bukomansimbi', name: 'Bukomansimbi', subtitle: 'Bukomansimbi District, Central Uganda', lat: 0.1456, lng: 31.6019, source: 'osm' },
  { id: 'buwama-hc3', name: 'Buwama Health Centre III', subtitle: 'Buwama, Mpigi District', lat: 0.0322, lng: 32.1142, source: 'osm' },
  { id: 'buwama', name: 'Buwama', subtitle: 'Masaka Rd, Mpigi District', lat: 0.0333, lng: 32.1156, source: 'osm' },
  { id: 'masaka', name: 'Masaka', subtitle: 'Masaka City, Central Uganda', lat: -0.3411, lng: 31.7361, source: 'osm' },
  { id: 'entebbe', name: 'Entebbe', subtitle: 'Entebbe Municipality, Wakiso', lat: 0.0512, lng: 32.4637, source: 'osm' },
  { id: 'mpigi', name: 'Mpigi', subtitle: 'Mpigi Town, Central Uganda', lat: 0.225, lng: 32.3136, source: 'osm' },
  { id: 'mukono', name: 'Mukono', subtitle: 'Mukono Municipality, Jinja Rd', lat: 0.3533, lng: 32.7553, source: 'osm' },
  { id: 'jinja', name: 'Jinja', subtitle: 'Jinja City, Eastern Uganda', lat: 0.439, lng: 33.2032, source: 'osm' },
  { id: 'mbarara', name: 'Mbarara', subtitle: 'Mbarara City, Western Uganda', lat: -0.6072, lng: 30.6545, source: 'osm' },
  { id: 'gulu', name: 'Gulu', subtitle: 'Gulu City, Northern Uganda', lat: 2.7724, lng: 32.2881, source: 'osm' },
  { id: 'mbale', name: 'Mbale', subtitle: 'Mbale City, Eastern Uganda', lat: 1.0821, lng: 34.175, source: 'osm' },
  { id: 'lira', name: 'Lira', subtitle: 'Lira City, Northern Uganda', lat: 2.2499, lng: 32.8998, source: 'osm' },
  { id: 'fort-portal', name: 'Fort Portal', subtitle: 'Fort Portal City, Western Uganda', lat: 0.671, lng: 30.275, source: 'osm' },
];

interface CacheEntry {
  expiresAt: number;
  results: PlaceSuggestion[];
}

const searchCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 300_000;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) prev[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j];
  }
  return prev[b.length];
}

function maxAllowedTypos(len: number): number {
  if (len >= 7) return 2;
  if (len >= 4) return 1;
  return 0;
}

function tokenSimilarity(qToken: string, tToken: string): number {
  if (!qToken || !tToken) return 0;
  if (tToken === qToken) return 1.0;
  if (tToken.startsWith(qToken) || qToken.startsWith(tToken)) {
    const minLen = Math.min(qToken.length, tToken.length);
    const maxLen = Math.max(qToken.length, tToken.length);
    if (minLen >= 3) return 0.92 * (minLen / maxLen) + 0.08;
  }

  const maxLen = Math.max(qToken.length, tToken.length);
  const allowed = maxAllowedTypos(maxLen);
  if (allowed === 0) return 0;

  const dist = levenshtein(qToken, tToken);
  if (dist <= allowed) {
    return Math.max(0.45, 1 - dist / (maxLen + 1));
  }

  // Also allow prefix-typo match (e.g. "bukomansimb" vs "bukomansimbi")
  if (tToken.length > qToken.length && qToken.length >= 4) {
    const prefixDist = levenshtein(qToken, tToken.slice(0, qToken.length));
    if (prefixDist <= maxAllowedTypos(qToken.length)) {
      return Math.max(0.5, 0.9 - prefixDist / (qToken.length + 1));
    }
  }

  return 0;
}

function fuzzyScore(query: string, target: string): number {
  const qNorm = normalizeText(query);
  const tNorm = normalizeText(target);
  if (!qNorm || !tNorm) return 0;

  if (tNorm === qNorm || tNorm.startsWith(qNorm) || tNorm.includes(qNorm)) {
    return 1.0;
  }

  const qTokens = qNorm.split(' ').filter(Boolean);
  const tTokens = tNorm.split(' ').filter(Boolean);
  if (qTokens.length === 0 || tTokens.length === 0) return 0;

  let matchedCount = 0;
  let scoreSum = 0;

  for (const qt of qTokens) {
    let bestForToken = 0;
    for (const tt of tTokens) {
      const s = tokenSimilarity(qt, tt);
      if (s > bestForToken) bestForToken = s;
    }
    if (bestForToken > 0) {
      matchedCount += 1;
      scoreSum += bestForToken;
    }
  }

  if (matchedCount === 0) return 0;
  const coverage = matchedCount / qTokens.length;
  // Require at least half of query tokens (or 1 for single/two-word queries) to match
  if (qTokens.length >= 3 && coverage < 0.5) return 0;
  return (scoreSum / qTokens.length) * (0.65 + 0.35 * coverage);
}

function isInsideUganda(lat: number, lng: number): boolean {
  return lat >= -1.55 && lat <= 4.35 && lng >= 29.5 && lng <= 35.1;
}

async function fetchPhotonUganda(searchTerm: string): Promise<PlaceSuggestion[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3800);
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      searchTerm
    )}&lat=0.3136&lon=32.5811&limit=8`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'JamFree-Uganda/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          name?: string;
          city?: string;
          town?: string;
          village?: string;
          county?: string;
          state?: string;
          country?: string;
          countrycode?: string;
          street?: string;
        };
      }>;
    };

    const results: PlaceSuggestion[] = [];
    for (const feat of data.features ?? []) {
      const coords = feat.geometry?.coordinates;
      const props = feat.properties;
      if (!coords || coords.length < 2 || !props) continue;
      const [lng, lat] = coords;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const cc = props.countrycode?.toUpperCase();
      const country = props.country?.toLowerCase();
      if (cc && cc !== 'UG') continue;
      if (!cc && country && country !== 'uganda') continue;
      if (!isInsideUganda(lat, lng)) continue;

      const name = props.name || props.street || props.town || props.village || searchTerm;
      const subtitleParts = [
        props.street && props.street !== name ? props.street : null,
        props.town || props.village || props.city || props.county || props.state,
        'Uganda',
      ].filter((v, i, arr): v is string => Boolean(v) && arr.indexOf(v) === i);

      results.push({
        id: `photon-${props.osm_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}`,
        name,
        subtitle: subtitleParts.slice(0, 2).join(', ') || 'Uganda',
        lat,
        lng,
        source: 'osm',
      });
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchNominatimUganda(searchTerm: string): Promise<PlaceSuggestion[]> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4200);
    const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=ug&limit=8&q=${encodeURIComponent(
      searchTerm
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'JamFree-Uganda/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timeout);
    if (!res.ok) return [];

    const items = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
    }>;

    return items
      .map((item): PlaceSuggestion | null => {
        const lat = Number.parseFloat(item.lat);
        const lng = Number.parseFloat(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const parts = item.display_name.split(',').map((s) => s.trim());
        const name = parts[0] || searchTerm;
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
  } catch {
    return [];
  }
}

async function queryOnlineUgandaGeocoders(searchTerm: string): Promise<PlaceSuggestion[]> {
  const [photonRes, nominatimRes] = await Promise.allSettled([
    fetchPhotonUganda(searchTerm),
    fetchNominatimUganda(searchTerm),
  ]);
  const photon = photonRes.status === 'fulfilled' ? photonRes.value : [];
  const nominatim = nominatimRes.status === 'fulfilled' ? nominatimRes.value : [];
  return [...nominatim, ...photon];
}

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
  const builtInPool = isPro
    ? [...KAMPALA_POPULAR_PLACES, ...UGANDA_PRO_PLACES]
    : KAMPALA_POPULAR_PLACES;

  const localMatches = builtInPool
    .map((p) => ({
      place: p,
      score: Math.max(fuzzyScore(q, p.name), fuzzyScore(q, p.subtitle) * 0.92),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.place)
    .slice(0, 6);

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
    osmMatches = await queryOnlineUgandaGeocoders(q);

    // Smart keyword fallback when full query returns 0 results for a typo
    if (osmMatches.length === 0) {
      const words = normalizeText(q)
        .split(' ')
        .filter((w) => w.length >= 3)
        .sort((a, b) => b.length - a.length);
      const longestWord = words[0];

      if (longestWord && longestWord !== normalizeText(q)) {
        osmMatches = await queryOnlineUgandaGeocoders(longestWord);
      }

      if (osmMatches.length === 0 && longestWord && longestWord.length >= 5) {
        const trimmedPrefix = longestWord.slice(0, -1);
        osmMatches = await queryOnlineUgandaGeocoders(trimmedPrefix);
      }
    }

    // Rank online results by fuzzyScore against the user's original query
    osmMatches = osmMatches
      .map((place) => ({
        place,
        score: Math.max(
          fuzzyScore(q, `${place.name} ${place.subtitle}`),
          fuzzyScore(q, place.name)
        ),
      }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.place);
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
