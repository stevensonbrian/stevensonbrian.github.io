// Builds src/scene/pacificLand.json: the Natural Earth 1:50m land (world-atlas) cut down to the
// North Pacific window the seat-back flight map shows, so the site does not ship the whole world.
// Run after changing the map's window in screens.ts: node scripts/pacific-land.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-50m.json', import.meta.url)));
// a little wider than the map (lon 112..254, lat -8..58) so the clip edges never show
const BOX = { x0: 108, x1: 258, y0: -12, y1: 62 };
const land = feature(topo, topo.objects.land);
const polys = land.type === 'FeatureCollection'
  ? land.features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates))
  : land.geometry.type === 'Polygon' ? [land.geometry.coordinates] : land.geometry.coordinates;

/** Sutherland–Hodgman against one edge of the box */
function clipEdge(pts, inside, cross) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) out.push(cross(a, b));
  }
  return out;
}
const lerpX = (a, b, x) => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
const lerpY = (a, b, y) => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
function clip(ring) {
  let p = ring;
  p = clipEdge(p, (q) => q[0] >= BOX.x0, (a, b) => lerpX(a, b, BOX.x0)); if (p.length < 3) return null;
  p = clipEdge(p, (q) => q[0] <= BOX.x1, (a, b) => lerpX(a, b, BOX.x1)); if (p.length < 3) return null;
  p = clipEdge(p, (q) => q[1] >= BOX.y0, (a, b) => lerpY(a, b, BOX.y0)); if (p.length < 3) return null;
  p = clipEdge(p, (q) => q[1] <= BOX.y1, (a, b) => lerpY(a, b, BOX.y1)); if (p.length < 3) return null;
  return p;
}

const rings = [];
// rings are cut at +-180, so each is taken as-is and again shifted by 360 degrees (longitudes 0..360)
for (const shift of [0, 360]) for (const poly of polys) for (const ring of poly) {
  const c = clip(ring.map(([lon, lat]) => [lon + shift, lat]));
  if (!c) continue;
  const flat = [];
  let px, py;
  for (const [x, y] of c) {
    const rx = Math.round(x * 50) / 50, ry = Math.round(y * 50) / 50; // 0.02 degrees: far below one map pixel
    if (rx === px && ry === py) continue;
    flat.push(rx, ry); px = rx; py = ry;
  }
  if (flat.length >= 6) rings.push(flat);
}
writeFileSync(new URL('../src/scene/pacificLand.json', import.meta.url), JSON.stringify({
  note: 'Natural Earth 1:50m land (public domain) via world-atlas (ISC), clipped by scripts/pacific-land.mjs. Rings are flat [lon, lat, ...] lists, longitudes 0..360.',
  rings,
}));
console.log(rings.length, 'rings');
