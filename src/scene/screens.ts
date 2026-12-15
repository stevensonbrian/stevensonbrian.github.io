import * as THREE from 'three';
import { feature } from 'topojson-client';
import landTopo from 'world-atlas/land-50m.json';
import { drawText, drawTextCentered, textWidth } from './pixelfont';
import { rng } from './textures';

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  return { c, g };
}

/** Two textures over one canvas: mip-mapped for the 3D pass, nearest for the crisp inset. */
function dualTextures(c: HTMLCanvasElement) {
  const world = new THREE.CanvasTexture(c);
  world.colorSpace = THREE.SRGBColorSpace;
  world.minFilter = THREE.LinearMipmapLinearFilter;
  world.magFilter = THREE.LinearFilter;
  world.anisotropy = 4;
  const crisp = new THREE.CanvasTexture(c);
  crisp.colorSpace = THREE.SRGBColorSpace;
  crisp.minFilter = THREE.NearestFilter;
  crisp.magFilter = THREE.NearestFilter;
  crisp.generateMipmaps = false;
  return { world, crisp };
}

// ======================================================================= Laptop
export class LaptopScreen {
  readonly w = 320; readonly h = 200;
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  readonly world: THREE.CanvasTexture;
  readonly crisp: THREE.CanvasTexture;
  hover = false;
  private bg: HTMLCanvasElement;
  private lastKey = '';

  constructor() {
    const { c, g } = makeCanvas(this.w, this.h);
    this.canvas = c; this.g = g;
    const t = dualTextures(c);
    this.world = t.world; this.crisp = t.crisp;
    this.bg = this.makeBackground();
    this.draw(0);
  }

  /** Button rectangle in screen-pixel coordinates (for hit testing via UV). */
  readonly button = { x: 0, y: 0, w: 0, h: 0 };

  private makeBackground() {
    const { c, g } = makeCanvas(this.w, this.h);
    const r = rng(7);
    // vertical midnight gradient, ordered-dithered between 4 tones
    const tones = ['#0a1024', '#0d1530', '#111b3b', '#172347'];
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const t = Math.pow(y / this.h, 1.3) * (tones.length - 1);
      const i = Math.floor(t), f = t - i;
      const th = (bayer[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
      g.fillStyle = tones[Math.min(tones.length - 1, i + (f > th ? 1 : 0))];
      g.fillRect(x, y, 1, 1);
    }
    // sparse stars in the upper half
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(r() * this.w), y = Math.floor(r() * this.h * 0.55);
      g.fillStyle = r() < 0.2 ? '#cfd8ff' : '#5c6a99';
      g.fillRect(x, y, 1, 1);
    }
    // a faint great-circle arc with a dotted trail, echoing the flight
    g.fillStyle = '#2a3a6a';
    for (let x = 20; x < this.w - 20; x += 3) {
      const u = (x - 20) / (this.w - 40);
      const y = 150 - Math.sin(u * Math.PI) * 34;
      g.fillRect(x, Math.round(y), 1, 1);
    }
    // low cloud band silhouette near the bottom
    g.fillStyle = '#0b1229';
    for (let x = 0; x < this.w; x++) {
      const y = 182 + Math.round(4 * Math.sin(x * 0.05) + 3 * Math.sin(x * 0.13 + 1));
      g.fillRect(x, y, 1, this.h - y);
    }
    g.fillStyle = '#1b2850';
    for (let x = 0; x < this.w; x++) {
      const y = 182 + Math.round(4 * Math.sin(x * 0.05) + 3 * Math.sin(x * 0.13 + 1));
      g.fillRect(x, y, 1, 1);
    }
    return c;
  }

  draw(time: number) {
    const blink = Math.floor(time * 1.6) % 2 === 0;
    const key = `${this.hover}|${blink}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const g = this.g;
    g.drawImage(this.bg, 0, 0);
    // menu bar
    g.fillStyle = '#070b19'; g.fillRect(0, 0, this.w, 9);
    drawText(g, 'MIDNIGHT FLIGHT', 4, 2, '#7f8bb3', 1, true);
    drawText(g, '02:14', this.w - 4 - textWidth('02:14', 1, true), 2, '#7f8bb3', 1, true);
    // battery glyph
    g.fillStyle = '#7f8bb3'; g.fillRect(this.w - 40, 2, 10, 5); g.fillStyle = '#070b19'; g.fillRect(this.w - 39, 3, 3, 3);
    g.fillStyle = '#7f8bb3'; g.fillRect(this.w - 30, 3, 1, 3);

    // centred identity block
    const cx = this.w / 2;
    drawTextCentered(g, 'BRIAN STEVENSON', cx, 54, '#f2e9d8', 2);
    g.fillStyle = '#d8a659'; g.fillRect(cx - 14, 74, 28, 1);
    drawTextCentered(g, 'Electrical & Computer Engineering', cx, 82, '#c9cbe0', 1);
    drawTextCentered(g, 'Rice University', cx, 93, '#8f96b8', 1);

    // button
    const label = 'Open Portfolio →';
    const bw = textWidth(label) + 16, bh = 15;
    const bx = Math.round(cx - bw / 2), by = 112;
    Object.assign(this.button, { x: bx, y: by, w: bw, h: bh });
    g.fillStyle = this.hover ? '#d8a659' : '#141d3d';
    g.fillRect(bx + 1, by, bw - 2, bh); g.fillRect(bx, by + 1, bw, bh - 2);
    g.fillStyle = this.hover ? '#f5d79c' : '#d8a659';
    g.fillRect(bx + 1, by, bw - 2, 1); g.fillRect(bx + 1, by + bh - 1, bw - 2, 1);
    g.fillRect(bx, by + 1, 1, bh - 2); g.fillRect(bx + bw - 1, by + 1, 1, bh - 2);
    drawText(g, label, bx + 8, by + 4, this.hover ? '#141a33' : '#f2e9d8', 1);
    if (blink) { g.fillStyle = '#d8a659'; g.fillRect(bx + bw + 4, by + 4, 1, 7); }

    drawTextCentered(g, 'or press ENTER', cx, 133, '#4c5786', 1, true);
    this.world.needsUpdate = true;
    this.crisp.needsUpdate = true;
  }
}

// ======================================================================= IFE map
const IAH = { lat: 29.984, lon: -95.341 };
const LHR = { lat: 51.47, lon: -0.454 };
const toVec = (lat: number, lon: number) => {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo));
};
const toLatLon = (v: THREE.Vector3) => ({
  lat: (Math.asin(THREE.MathUtils.clamp(v.y, -1, 1)) * 180) / Math.PI,
  lon: (Math.atan2(v.z, v.x) * 180) / Math.PI,
});
/** Great-circle interpolation (slerp on the unit sphere). */
export function greatCircle(f: number) {
  const a = toVec(IAH.lat, IAH.lon), b = toVec(LHR.lat, LHR.lon);
  const om = Math.acos(a.dot(b));
  const s = Math.sin(om);
  const p = a.clone().multiplyScalar(Math.sin((1 - f) * om) / s).add(b.clone().multiplyScalar(Math.sin(f * om) / s));
  return { ...toLatLon(p), distanceKm: om * 6371 };
}

export interface FlightState {
  progress: number; // 0..1
  altitudeFt: number;
  groundSpeedKt: number;
  remainingMin: number;
  outsideC: number;
  headingDeg: number;
  lat: number; lon: number;
}

export class IfeScreen {
  readonly w = 320; readonly h = 180;
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  readonly world: THREE.CanvasTexture;
  readonly crisp: THREE.CanvasTexture;
  private base: HTMLCanvasElement;
  // map view: lon -104..+8, lat 18..66, equirectangular scaled by cos(42deg)
  private lon0 = -101; private lon1 = 6; private latTop = 64; private latBot = 20;
  mode: 'map' | 'info' = 'map';
  private lastDrawn = -1;

  constructor() {
    const { c, g } = makeCanvas(this.w, this.h);
    this.canvas = c; this.g = g;
    const t = dualTextures(c);
    this.world = t.world; this.crisp = t.crisp;
    this.base = this.makeBase();
  }

  private proj(lat: number, lon: number) {
    const mapW = this.w, mapH = this.h;
    // simple Mercator for the North Atlantic window
    const merc = (la: number) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360));
    const x = ((lon - this.lon0) / (this.lon1 - this.lon0)) * mapW;
    const yT = merc(this.latTop), yB = merc(this.latBot);
    const y = ((yT - merc(lat)) / (yT - yB)) * mapH;
    return { x, y };
  }

  private makeBase() {
    const { c, g } = makeCanvas(this.w, this.h);
    g.fillStyle = '#06102a'; g.fillRect(0, 0, this.w, this.h);
    // graticule
    g.fillStyle = '#0c1a3c';
    for (let lon = -100; lon <= 0; lon += 10) { const p = this.proj(0, lon); for (let y = 0; y < this.h; y += 2) g.fillRect(Math.round(p.x), y, 1, 1); }
    for (let lat = 20; lat <= 60; lat += 10) { const p = this.proj(lat, 0); for (let x = 0; x < this.w; x += 2) g.fillRect(x, Math.round(p.y), 1, 1); }
    // land: rasterise Natural Earth 1:50m polygons via an offscreen path then threshold
    const { c: lc, g: lg } = makeCanvas(this.w, this.h);
    lg.fillStyle = '#fff';
    const land = feature(landTopo as any, (landTopo as any).objects.land) as any;
    const polys: number[][][][] = land.type === 'FeatureCollection'
      ? land.features.flatMap((f: any) => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
      : (land.geometry.type === 'Polygon' ? [land.geometry.coordinates] : land.geometry.coordinates);
    lg.beginPath();
    for (const poly of polys) for (const ringPts of poly) {
      let first = true;
      for (const [lon, lat] of ringPts) {
        if (lon < -140 || lon > 40) { first = true; continue; }
        const p = this.proj(lat, lon);
        if (first) { lg.moveTo(p.x, p.y); first = false; } else lg.lineTo(p.x, p.y);
      }
      lg.closePath();
    }
    lg.fill('evenodd');
    const data = lg.getImageData(0, 0, this.w, this.h).data;
    const isLand = (x: number, y: number) => x >= 0 && y >= 0 && x < this.w && y < this.h && data[(y * this.w + x) * 4] > 127;
    const r = rng(19);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!isLand(x, y)) continue;
      const edge = !isLand(x - 1, y) || !isLand(x + 1, y) || !isLand(x, y - 1) || !isLand(x, y + 1);
      g.fillStyle = edge ? '#3b4f7e' : ((x + y) % 2 === 0 ? '#16234a' : '#142046');
      g.fillRect(x, y, 1, 1);
    }
    // night city lights: denser in the eastern US and western Europe, sparse elsewhere
    const lightZones = [
      { lat: 40, lon: -78, r: 9, d: 0.22 }, { lat: 33, lon: -90, r: 9, d: 0.12 }, { lat: 30, lon: -96, r: 4, d: 0.2 },
      { lat: 42, lon: -84, r: 6, d: 0.16 }, { lat: 52, lon: 3, r: 7, d: 0.24 }, { lat: 46, lon: 2, r: 6, d: 0.14 },
      { lat: 45, lon: -74, r: 4, d: 0.12 }, { lat: 47.5, lon: -53, r: 1.5, d: 0.1 }, { lat: 53.5, lon: -7.5, r: 2.5, d: 0.12 },
    ];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (!isLand(x, y)) continue;
      const lon = this.lon0 + (x / this.w) * (this.lon1 - this.lon0);
      let p = 0.004;
      for (const z of lightZones) {
        const latAt = this.latTop - (y / this.h) * (this.latTop - this.latBot);
        const d = Math.hypot(lon - z.lon, (latAt - z.lat) * 1.3);
        p += z.d * Math.exp(-(d * d) / (z.r * z.r));
      }
      if (r() < p) { g.fillStyle = r() < 0.3 ? '#ffd58a' : '#c08a3e'; g.fillRect(x, y, 1, 1); }
    }
    // airports
    for (const [ap, code, dx] of [[IAH, 'IAH', -14], [LHR, 'LHR', 4]] as const) {
      const p = this.proj(ap.lat, ap.lon);
      g.fillStyle = '#f2e9d8'; g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      drawText(g, code, Math.round(p.x) + dx, Math.round(p.y) + 4, '#c9cbe0', 1, true);
    }
    return c;
  }

  draw(s: FlightState, focus = 0) {
    const key = Math.round(s.progress * 4000) + (this.mode === 'info' ? 100000 : 0) + Math.round(focus * 10) * 1e6;
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;
    const g = this.g;
    g.drawImage(this.base, 0, 0);
    // route: flown (solid amber) and remaining (dotted)
    let prev: { x: number; y: number } | null = null;
    for (let i = 0; i <= 200; i++) {
      const f = i / 200;
      const p = greatCircle(f);
      const q = this.proj(p.lat, p.lon);
      if (f <= s.progress) {
        g.fillStyle = '#e0a24c';
        if (prev) {
          const steps = Math.ceil(Math.hypot(q.x - prev.x, q.y - prev.y));
          for (let k = 0; k <= steps; k++) g.fillRect(Math.round(prev.x + ((q.x - prev.x) * k) / steps), Math.round(prev.y + ((q.y - prev.y) * k) / steps), 1, 1);
        }
      } else if (i % 3 === 0) {
        g.fillStyle = '#7d86ab'; g.fillRect(Math.round(q.x), Math.round(q.y), 1, 1);
      }
      prev = q;
    }
    // aircraft icon, rotated to the track
    const here = greatCircle(s.progress), ahead = greatCircle(Math.min(1, s.progress + 0.01));
    const p = this.proj(here.lat, here.lon), pa = this.proj(ahead.lat, ahead.lon);
    const ang = Math.atan2(pa.y - p.y, pa.x - p.x);
    this.drawPlane(Math.round(p.x), Math.round(p.y), ang);

    // info strip
    const panelY = this.mode === 'info' ? 96 : 146;
    g.fillStyle = 'rgba(4,9,24,0.86)'; g.fillRect(0, panelY, this.w, this.h - panelY);
    g.fillStyle = '#24335f'; g.fillRect(0, panelY, this.w, 1);
    const hh = Math.floor(s.remainingMin / 60), mm = Math.floor(s.remainingMin % 60);
    const cols: [string, string][] = [
      ['ALTITUDE', `${Math.round(s.altitudeFt).toLocaleString('en-US')} FT`],
      ['GROUND SPEED', `${Math.round(s.groundSpeedKt)} KT`],
      ['TIME TO LHR', `${hh}H ${String(mm).padStart(2, '0')}M`],
    ];
    cols.forEach(([k, v], i) => {
      const x = 10 + i * 104;
      drawText(g, k, x, panelY + 7, '#6f7aa6', 1, true);
      drawText(g, v, x, panelY + 15, '#f2e9d8', 1);
    });
    if (this.mode === 'info') {
      const rows: [string, string][] = [
        ['ROUTE', 'HOUSTON IAH → LONDON LHR'],
        ['POSITION', `${here.lat.toFixed(1)}°N  ${Math.abs(here.lon).toFixed(1)}°W`],
        ['HEADING', `${Math.round(s.headingDeg)}°  OUTSIDE ${Math.round(s.outsideC)}°C`],
        ['DISTANCE', `${Math.round(here.distanceKm * (1 - s.progress)).toLocaleString('en-US')} KM REMAINING`],
      ];
      rows.forEach(([k, v], i) => {
        drawText(g, k, 10, panelY + 34 + i * 11, '#6f7aa6', 1, true);
        drawText(g, v, 70, panelY + 33 + i * 11, '#c9cbe0', 1);
      });
    }
    drawText(g, 'SIMULATED FLIGHT DATA', this.w - 6 - textWidth('SIMULATED FLIGHT DATA', 1, true), 5, '#56628f', 1, true);
    drawText(g, 'IAH → LHR', 6, 5, '#c9cbe0', 1, true);
    this.world.needsUpdate = true;
    this.crisp.needsUpdate = true;
  }

  private drawPlane(x: number, y: number, ang: number) {
    const g = this.g;
    // 9x9 top-down airliner silhouette, rotated by nearest 8th
    const shape = [
      '....#....', '....#....', '...###...', '.#######.', '#########', '....#....', '....#....', '...###...', '....#....',
    ];
    const c = Math.cos(ang + Math.PI / 2), s = Math.sin(ang + Math.PI / 2);
    g.fillStyle = '#05080f';
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass === 0 ? '#05080f' : '#ffffff';
      for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) {
        if (shape[j][i] !== '#') continue;
        const u = i - 4, v = j - 4;
        const rx = Math.round(u * c - v * s), ry = Math.round(u * s + v * c);
        if (pass === 0) g.fillRect(x + rx - 1, y + ry - 1, 3, 3); else g.fillRect(x + rx, y + ry, 1, 1);
      }
    }
  }
}
