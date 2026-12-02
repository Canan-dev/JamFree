import fs from 'node:fs';
import path from 'node:path';

const filePath = path.resolve('src/data/kampala-corridors.ts');
let content = fs.readFileSync(filePath, 'utf8');

// Match each corridor block's id and coordinates array
const blockRegex = /id:\s*'([^']+)'[\s\S]*?coordinates:\s*\[([\s\S]*?)\n\s*\],/g;
const matches = [...content.matchAll(blockRegex)];

console.log(`Found ${matches.length} corridors to snap.`);

async function snapWaypoints(id, coords) {
  const coordStr = coords.map(([lat, lng]) => `${lng},${lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`OSRM failed for ${id}: ${res.status}`);
    return null;
  }
  const data = await res.json();
  const route = data.routes?.[0]?.geometry?.coordinates;
  if (!route || route.length < 2) {
    console.warn(`No route for ${id}`);
    return null;
  }
  // Convert [lng, lat] -> [lat, lng] rounded to 5 decimals
  return route.map(([lng, lat]) => [
    Number(lat.toFixed(5)),
    Number(lng.toFixed(5)),
  ]);
}

for (const match of matches) {
  const id = match[1];
  const rawBlock = match[2];
  const pairRegex = /\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/g;
  const waypoints = [...rawBlock.matchAll(pairRegex)].map((m) => [
    parseFloat(m[1]),
    parseFloat(m[2]),
  ]);

  if (waypoints.length < 2) continue;

  const snapped = await snapWaypoints(id, waypoints);
  if (snapped) {
    const formatted = snapped
      .map(([lat, lng]) => `      [${lat}, ${lng}],`)
      .join('\n');
    const replacement = match[0].replace(
      /coordinates:\s*\[[\s\S]*?\n\s*\],/,
      `coordinates: [\n${formatted}\n    ],`
    );
    content = content.replace(match[0], replacement);
    console.log(`Snapped ${id}: ${waypoints.length} pts -> ${snapped.length} road pts`);
  }
  await new Promise((r) => setTimeout(r, 250));
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('Done updating src/data/kampala-corridors.ts');
