import * as THREE from 'three';
import { feature } from 'topojson-client';
import landTopo from 'world-atlas/land-50m.json';
import { drawText, textWidth, drawTextCentered } from './pixelfont';
import { rng } from './textures';
import type { SkyId } from './exterior';
import { renderDesert, DESERT_INK } from './desertScene';
import { site } from '../content/site';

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
/** The screensaver clock: Inter, self-hosted (public/fonts), with system fallbacks. */
const CLOCK_FONT = '"Inter", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
/** the rendered scene is a little larger than the screen so it can drift slowly */
const OVERSCAN = 1.06;
/** screen pixels per scene pixel: the desert is pixel art, the clock is not */
const PIX = 4;

/** The desktop's dock: generic pixel-art apps. Only the portfolio opens (the rest are offline). */
export type LaptopApp = 'files' | 'mail' | 'music' | 'notes' | 'terminal' | 'portfolio';
const APP_NAMES: Record<Exclude<LaptopApp, 'portfolio'>, string> = { files: 'Files', mail: 'Mail', music: 'Music', notes: 'Notes', terminal: 'Terminal' };
/** 8x8 glyph on a 12x12 rounded tile; letters index the palette, '.' shows the tile */
const APP_ICONS: Record<LaptopApp, { bg: string; shade: string; pal: Record<string, string>; px: string[] }> = {
  files: { bg: '#3f7fd8', shade: '#2f66b8', pal: { l: '#d4e6ff', m: '#a9cbf7' }, px: [
    '........', 'mmm.....', 'llllllll', 'llllllll', 'llllllll', 'llllllll', 'llllllll', '........'] },
  mail: { bg: '#4aa6ee', shade: '#3488cf', pal: { w: '#ffffff', b: '#9fcdf2' }, px: [
    '........', 'wwwwwwww', 'wbwwwwbw', 'wwbwwbww', 'wwwbbwww', 'wwwwwwww', 'wwwwwwww', '........'] },
  music: { bg: '#ef5161', shade: '#cc3a4c', pal: { w: '#ffffff' }, px: [
    '...wwwww', '...wwwww', '...w...w', '...w...w', '...w...w', '.www.www', 'wwww.www', '.ww..ww.'] },
  notes: { bg: '#f6cd4b', shade: '#d9ae2c', pal: { d: '#8a6a1c' }, px: [
    '........', 'dddddd..', '........', 'ddddddd.', '........', 'ddddd...', '........', 'dddddd..'] },
  terminal: { bg: '#242a36', shade: '#161a22', pal: { g: '#7ee08a' }, px: [
    '........', 'g.......', '.g......', '..g.....', '.g......', 'g...ggg.', '........', '........'] },
  portfolio: { bg: '#3540c4', shade: '#262f8f', pal: { w: '#ffffff' }, px: [
    '...ww...', '...ww...', '.wwwwww.', 'wwwwwwww', '...ww...', '...ww...', '..wwww..', '........'] },
};
const DOCK_APPS: LaptopApp[] = ['files', 'mail', 'music', 'notes', 'terminal', 'portfolio'];
/** desktop layout, in screen pixels (the canvas is 640x400) */
const ICON = 48, ICON_GAP = 12, DOCK_PAD = 10, MENU_H = 22;

export class LaptopScreen {
  readonly w = 640; readonly h = 400;
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  readonly world: THREE.CanvasTexture;
  readonly crisp: THREE.CanvasTexture;
  hover = false;
  /** the desktop (after you lean in), or the lock screen with its clock */
  desktop = false;
  private wakeAt = -1e9;
  private hoverApp: LaptopApp | null = null;
  private bounce: { app: LaptopApp; t0: number } | null = null;
  private toastAt = -1e9;
  private launchTimer = 0;
  /** the portfolio app was opened (after its launch bounce) */
  onLaunch: () => void = () => {};
  /** the screensaver follows the view outside */
  sky: SkyId = 'sunset';
  private scenes = new Map<SkyId, HTMLCanvasElement>();
  private lastKey = '';
  private clockCanvas?: HTMLCanvasElement;
  /** draw centred text at 1/cp resolution with hard pixel edges and a soft 1px drop shadow */
  private pixelText(g: CanvasRenderingContext2D, text: string, font: string, cp: number, baseline: number, ink: string, alpha: number) {
    const W = g.canvas.width;
    const tc = this.clockCanvas ??= document.createElement('canvas');
    const w = Math.ceil(W / cp), h = Math.ceil(140 / cp), top = Math.floor((baseline - 120) / cp);
    tc.width = w; tc.height = h;
    const t = tc.getContext('2d', { willReadFrequently: true })!;
    t.font = font; t.textAlign = 'center'; t.textBaseline = 'alphabetic'; t.fillStyle = '#fff';
    t.fillText(text, w / 2, baseline / cp - top);
    const img = t.getImageData(0, 0, w, h), d = img.data;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    const c = new THREE.Color(ink);
    const [r, gg, b] = [c.r, c.g, c.b].map((v) => Math.round(v * 255));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, o = i * 4;
      if (mask[i]) { d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = Math.round(255 * alpha); }
      else if (y > 0 && mask[i - w]) { d[o] = 12; d[o + 1] = 8; d[o + 2] = 22; d[o + 3] = 80; }
      else d[o + 3] = 0;
    }
    t.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(tc, 0, top * cp, w * cp, h * cp);
    g.imageSmoothingEnabled = true;
  }

  constructor() {
    const { c, g } = makeCanvas(this.w, this.h);
    this.canvas = c; this.g = g;
    const t = dualTextures(c);
    this.world = t.world; this.crisp = t.crisp;
    this.draw(0);
    // canvas text does not make the browser fetch a web font, so ask for the face explicitly
    const fonts = document.fonts;
    if (fonts) Promise.all([fonts.load(`500 108px ${CLOCK_FONT}`, '0123456789:'), fonts.load(`500 24px ${CLOCK_FONT}`, 'Tuesday')])
      .catch(() => undefined).then(() => { this.lastKey = ''; });
  }

  /** show the desktop: the clock lifts away and the dock rises (instant: no animation) */
  wake(instant = false) {
    if (this.desktop) return;
    this.desktop = true;
    this.wakeAt = instant ? -1e9 : performance.now();
    this.lastKey = '';
  }
  /** back to the lock screen */
  sleep() {
    if (!this.desktop) return;
    this.desktop = false; this.hoverApp = null; this.bounce = null;
    clearTimeout(this.launchTimer);
    this.lastKey = '';
  }
  /** where an app's dock icon sits, in canvas pixels (null on the lock screen) */
  iconRect(app: LaptopApp = 'portfolio') {
    if (!this.desktop) return null;
    const d = this.dockRect();
    return { x: d.x + DOCK_PAD + DOCK_APPS.indexOf(app) * (ICON + ICON_GAP), y: d.y + DOCK_PAD, w: ICON, h: ICON };
  }
  private dockRect() {
    const w = DOCK_APPS.length * ICON + (DOCK_APPS.length - 1) * ICON_GAP + DOCK_PAD * 2;
    const h = ICON + DOCK_PAD * 2;
    return { x: Math.round((this.w - w) / 2), y: this.h - 8 - h, w, h };
  }
  private appAt(px: number, py: number): LaptopApp | null {
    if (!this.desktop) return null;
    const d = this.dockRect();
    if (py < d.y - 4 || py > d.y + d.h) return null;
    for (let i = 0; i < DOCK_APPS.length; i++) {
      const x = d.x + DOCK_PAD + i * (ICON + ICON_GAP);
      if (px >= x - ICON_GAP / 2 && px < x + ICON + ICON_GAP / 2) return DOCK_APPS[i];
    }
    return null;
  }
  /** pointer over the screen, in screen pixels (null: off it). Returns the app under it. */
  pointer(px: number | null, py = 0): LaptopApp | null {
    const a = px === null ? null : this.appAt(px, py);
    if (a !== this.hoverApp) { this.hoverApp = a; this.lastKey = ''; }
    return a;
  }
  /** a click on the screen: opens the portfolio app, or says the others are offline */
  click(px: number, py: number): LaptopApp | null {
    const a = this.appAt(px, py);
    if (a) this.open(a);
    return a;
  }
  open(a: LaptopApp) {
    if (this.bounce && performance.now() - this.bounce.t0 < 500) return;
    this.bounce = { app: a, t0: performance.now() };
    this.lastKey = '';
    if (a === 'portfolio') { clearTimeout(this.launchTimer); this.launchTimer = window.setTimeout(() => this.onLaunch(), 420); }
    else this.toastAt = performance.now();
  }

  private drawIcon(g: CanvasRenderingContext2D, app: LaptopApp, x: number, y: number) {
    const ic = APP_ICONS[app], P = ICON / 12;
    // rounded tile in whole pixels, with a darker bottom row for depth
    for (let r = 0; r < 12; r++) {
      const inset = r === 0 || r === 11 ? 2 : r === 1 || r === 10 ? 1 : 0;
      g.fillStyle = r >= 10 ? ic.shade : ic.bg;
      g.fillRect(x + inset * P, y + r * P, (12 - inset * 2) * P, P);
    }
    ic.px.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '.') return;
      g.fillStyle = ic.pal[ch];
      g.fillRect(x + (c + 2) * P, y + (r + 2) * P, P, P);
    }));
  }
  private bubble(g: CanvasRenderingContext2D, text: string, cx: number, bottom: number, alpha = 1) {
    const tw = textWidth(text, 2), w = tw + 20, h = 26;
    const x = Math.round(cx - w / 2), y = Math.round(bottom - h);
    g.save(); g.globalAlpha = alpha;
    g.fillStyle = 'rgba(16, 14, 28, 0.82)';
    g.beginPath(); g.roundRect(x, y, w, h, 7); g.fill();
    drawTextCentered(g, text, cx, y + 6, '#fff8ee', 2);
    g.restore();
  }
  /** the desktop over the wallpaper: menu bar, dock, labels; `k` is the wake animation 0..1 */
  private drawDesktop(g: CanvasRenderingContext2D, k: number, now: Date) {
    const W = this.w, t = performance.now();
    const ease = 1 - Math.pow(1 - k, 3);
    // menu bar
    g.save(); g.globalAlpha = ease;
    g.fillStyle = 'rgba(20, 16, 34, 0.42)'; g.fillRect(0, 0, W, MENU_H);
    drawText(g, 'File  Edit  View  Go', 12, 4, '#fff8ee', 2);
    const time12 = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
    const tw = textWidth(time12, 2);
    drawText(g, time12, W - 12 - tw, 4, '#fff8ee', 2);
    // airplane mode, of course
    const ax = W - 12 - tw - 26, P = 2;
    ['...ww...', '...ww...', '.wwwwww.', 'wwwwwwww', '...ww...', '..wwww..'].forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === 'w') { g.fillStyle = '#fff8ee'; g.fillRect(ax + c * P, 4 + r * P, P, P); }
    }));
    g.restore();
    // dock, rising into place
    const d = this.dockRect();
    const dy = Math.round((1 - ease) * (d.h + 16));
    g.save(); g.globalAlpha = Math.min(1, ease * 1.4);
    g.fillStyle = 'rgba(255, 248, 238, 0.2)';
    g.beginPath(); g.roundRect(d.x, d.y + dy, d.w, d.h, 14); g.fill();
    g.strokeStyle = 'rgba(255, 248, 238, 0.35)'; g.lineWidth = 2; g.stroke();
    DOCK_APPS.forEach((app, i) => {
      let lift = app === this.hoverApp ? 4 : 0;
      if (this.bounce?.app === app) {
        const bt = (t - this.bounce.t0) / 420;
        if (bt < 1) lift += Math.round(Math.abs(Math.sin(bt * Math.PI * 2)) * 14 * (1 - bt) / 2) * 2;
      }
      const x = d.x + DOCK_PAD + i * (ICON + ICON_GAP);
      this.drawIcon(g, app, x, d.y + DOCK_PAD - lift + dy);
      // the one running app gets the little dot
      if (app === 'portfolio') { g.fillStyle = '#fff8ee'; g.fillRect(x + ICON / 2 - 2, d.y + d.h - 6 + dy, 4, 4); }
    });
    g.restore();
    if (k < 1) return;
    // label over the hovered app; otherwise a hint over the portfolio
    const ix = (a: LaptopApp) => d.x + DOCK_PAD + DOCK_APPS.indexOf(a) * (ICON + ICON_GAP) + ICON / 2;
    if (this.hoverApp) this.bubble(g, this.hoverApp === 'portfolio' ? site.cabin.laptop_open : APP_NAMES[this.hoverApp], ix(this.hoverApp), d.y - 8);
    else this.bubble(g, site.cabin.laptop_open, ix('portfolio'), d.y - 8, 0.75 + 0.25 * Math.sin(t / 420));
    // other apps: no network up here
    const ta = (t - this.toastAt) / 1800;
    if (ta >= 0 && ta < 1) this.bubble(g, site.cabin.laptop_offline, W / 2, MENU_H + 44, Math.min(1, (1 - ta) * 4));
  }

  private scene(id: SkyId) {
    let c = this.scenes.get(id);
    if (!c) { c = renderDesert(id, Math.round(this.w * OVERSCAN / PIX), Math.round(this.h * OVERSCAN / PIX)); this.scenes.set(id, c); }
    return c;
  }

  draw(time: number) {
    const now = new Date();
    const g = this.g, W = this.w, H = this.h;
    const S = this.scene(this.sky);
    // a slow, looping drift across the scene (about two minutes each way), in whole scene
    // pixels so the grid never shimmers; the screen is only redrawn when something changed
    const sw = S.width * PIX, sh = S.height * PIX;
    const ph = (Math.sin(time * 0.026) + 1) / 2;
    const ox = -Math.round((sw - W) * ph / PIX) * PIX, oy = -Math.round((sh - H) * 0.5 / PIX) * PIX;
    // the desktop animates (wake, bounce, toast, pulsing hint): redraw it at ~30 fps while it shows
    const tNow = performance.now();
    const k = this.desktop ? Math.min(1, (tNow - this.wakeAt) / 450) : 0;
    const anim = this.desktop ? Math.floor(tNow / 33) : 0;
    const key = `${this.hover}|${this.sky}|${ox}|${now.getHours()}:${now.getMinutes()}|${this.desktop}|${anim}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    g.imageSmoothingEnabled = false;
    g.drawImage(S, ox, oy, sw, sh);
    g.imageSmoothingEnabled = true;
    // soft darkening at the top for the clock
    const vg = g.createLinearGradient(0, 0, 0, H * 0.45);
    vg.addColorStop(0, 'rgba(0,0,0,0.22)'); vg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H * 0.45);

    // clock and date
    const time12 = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
    const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    // pixel-art clock: the time at a third of the screen's resolution and the date at half,
    // hard-edged (alpha thresholded) with a one-pixel drop shadow, scaled up without smoothing
    const ink = DESERT_INK[this.sky];
    // on waking, the lock-screen clock lifts away and fades as the desktop comes in
    const clockA = 1 - Math.min(1, k * 1.6);
    if (clockA > 0) {
      const lift = Math.round(k * 40 / 4) * 4;
      this.pixelText(g, time12, `500 ${108 / 3}px ${CLOCK_FONT}`, 3, 148 - lift, ink, clockA);
      this.pixelText(g, date, `500 ${24 / 2}px ${CLOCK_FONT}`, 2, 184 - lift, ink, 0.92 * clockA);
    }
    if (this.desktop) this.drawDesktop(g, k, now);

    // pointed at: a quiet hint that it opens the portfolio
    if (this.hover && !this.desktop) {
      const tip = `${site.cabin.laptop_hint}  ↵`;
      g.save();
      g.font = `500 20px ${CLOCK_FONT}`;
      const tw = Math.ceil(g.measureText(tip).width) + 32;
      const tx = Math.round((W - tw) / 2), ty = H - 52;
      g.fillStyle = 'rgba(14, 10, 26, 0.55)';
      g.beginPath(); g.roundRect(tx, ty, tw, 32, 16); g.fill();
      g.fillStyle = '#fff8ee'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(tip, W / 2, ty + 17);
      g.restore();
      Object.assign(this.button, { x: tx, y: ty, w: tw, h: 32 });
    }
    this.world.needsUpdate = true;
    if (!this.prerendered) this.prerender();
  }

  /** Render the other skies' scenes while the browser is idle, so a sky change never stalls. */
  private prerendered = false;
  private prerender() {
    this.prerendered = true;
    const ids: SkyId[] = ['day', 'night', 'storm', 'aurora', 'sunset'];
    const idle = (fn: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 400));
    const next = () => { const id = ids.shift(); if (!id) return; this.scene(id); idle(next); };
    idle(next);
  }

  /** Hint rectangle in screen-pixel coordinates. */
  readonly button = { x: 0, y: 0, w: 0, h: 0 };
}

// ======================================================================= IFE map
const PHX = { lat: 33.434, lon: -112.012 };
const LAX = { lat: 33.9425, lon: -118.408 };
const MNL = { lat: 14.509, lon: 121.02 };
/** the connection already flown, Phoenix to Los Angeles */
const FIRST_LEG = { from: PHX, to: LAX };
/** Longitude moved into the map's 0..360 window (the route crosses the antimeridian). */
const wrapLon = (lon: number) => (lon < 0 ? lon + 360 : lon);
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
  const a = toVec(LAX.lat, LAX.lon), b = toVec(MNL.lat, MNL.lon);
  const om = Math.acos(a.dot(b));
  const s = Math.sin(om);
  const p = a.clone().multiplyScalar(Math.sin((1 - f) * om) / s).add(b.clone().multiplyScalar(Math.sin(f * om) / s));
  return { ...toLatLon(p), distanceKm: om * 6371 };
}
/** Scheduled block time in minutes: great-circle distance at the cruise speed shown on the IFE (489 kt). */
export const ROUTE_MIN = Math.round((greatCircle(0).distanceKm / (489 * 1.852)) * 60);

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
  // map view over the North Pacific, longitudes in 0..360 (112E .. 106W)
  private lon0 = 112; private lon1 = 254; private latTop = 58; private latBot = -8;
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
    // simple Mercator for the North Pacific window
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
    for (let lon = 120; lon <= 250; lon += 10) { const p = this.proj(0, lon); for (let y = 0; y < this.h; y += 2) g.fillRect(Math.round(p.x), y, 1, 1); }
    for (let lat = 0; lat <= 50; lat += 10) { const p = this.proj(lat, 180); for (let x = 0; x < this.w; x += 2) g.fillRect(x, Math.round(p.y), 1, 1); }
    // land: rasterise Natural Earth 1:50m polygons via an offscreen path then threshold
    const { c: lc, g: lg } = makeCanvas(this.w, this.h);
    lg.fillStyle = '#fff';
    const land = feature(landTopo as any, (landTopo as any).objects.land) as any;
    const polys: number[][][][] = land.type === 'FeatureCollection'
      ? land.features.flatMap((f: any) => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
      : (land.geometry.type === 'Polygon' ? [land.geometry.coordinates] : land.geometry.coordinates);
    lg.beginPath();
    // Natural Earth rings are cut at +-180, so each is drawn as-is and again shifted by 360 degrees
    for (const shift of [0, 360]) for (const poly of polys) for (const ringPts of poly) {
      let first = true;
      for (const [lon, lat] of ringPts) {
        const p = this.proj(lat, lon + shift);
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
    // city lights: US West Coast and Southwest, Hawaii, and the East Asian coast (longitudes 0..360)
    const lightZones = [
      { lat: 33.4, lon: 248, r: 2.5, d: 0.22 }, { lat: 34, lon: 241.8, r: 3, d: 0.26 }, { lat: 37.6, lon: 237.8, r: 2.5, d: 0.2 },
      { lat: 47.5, lon: 237.7, r: 2.5, d: 0.16 }, { lat: 21.3, lon: 202.2, r: 1.2, d: 0.18 }, { lat: 14.6, lon: 121, r: 2, d: 0.26 },
      { lat: 24, lon: 121, r: 1.5, d: 0.22 }, { lat: 35.5, lon: 138, r: 3.5, d: 0.28 }, { lat: 37.5, lon: 127, r: 2.5, d: 0.24 },
      { lat: 31, lon: 120, r: 4, d: 0.22 }, { lat: 22.5, lon: 114, r: 2.5, d: 0.24 },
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
    // the first leg (PHX-LAX), already flown: a short solid line in a quieter tone
    {
      const a = this.proj(FIRST_LEG.from.lat, wrapLon(FIRST_LEG.from.lon)), b = this.proj(FIRST_LEG.to.lat, wrapLon(FIRST_LEG.to.lon));
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
      g.fillStyle = '#9a7a4c';
      for (let k = 0; k <= steps; k++) g.fillRect(Math.round(a.x + ((b.x - a.x) * k) / steps), Math.round(a.y + ((b.y - a.y) * k) / steps), 1, 1);
    }
    for (const [ap, code, dx, dy, big] of [[PHX, 'PHX', -6, -9, false], [LAX, 'LAX', -15, 4, true], [MNL, 'MNL', 4, 4, true]] as const) {
      const p = this.proj(ap.lat, wrapLon(ap.lon));
      g.fillStyle = big ? '#f2e9d8' : '#a9a39a';
      if (big) g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3); else g.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      drawText(g, code, Math.round(p.x) + dx, Math.round(p.y) + dy, big ? '#c9cbe0' : '#8f96b8', 1, true);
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
      const q = this.proj(p.lat, wrapLon(p.lon));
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
    const p = this.proj(here.lat, wrapLon(here.lon)), pa = this.proj(ahead.lat, wrapLon(ahead.lon));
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
      ['TIME TO MNL', `${hh}H ${String(mm).padStart(2, '0')}M`],
    ];
    cols.forEach(([k, v], i) => {
      const x = 10 + i * 104;
      drawText(g, k, x, panelY + 7, '#6f7aa6', 1, true);
      drawText(g, v, x, panelY + 15, '#f2e9d8', 1);
    });
    if (this.mode === 'info') {
      const rows: [string, string][] = [
        ['ROUTE', 'PHX · LOS ANGELES LAX → MANILA MNL'],
        ['POSITION', `${here.lat.toFixed(1)}°N  ${Math.abs(here.lon).toFixed(1)}°${here.lon < 0 ? 'W' : 'E'}`],
        ['HEADING', `${Math.round(s.headingDeg)}°  OUTSIDE ${Math.round(s.outsideC)}°C`],
        ['DISTANCE', `${Math.round(here.distanceKm * (1 - s.progress)).toLocaleString('en-US')} KM REMAINING`],
      ];
      rows.forEach(([k, v], i) => {
        drawText(g, k, 10, panelY + 34 + i * 11, '#6f7aa6', 1, true);
        drawText(g, v, 70, panelY + 33 + i * 11, '#c9cbe0', 1);
      });
    }
    drawText(g, 'SIMULATED FLIGHT DATA', this.w - 6 - textWidth('SIMULATED FLIGHT DATA', 1, true), 5, '#56628f', 1, true);
    drawText(g, 'LAX → MNL', 6, 5, '#c9cbe0', 1, true);
    this.world.needsUpdate = true;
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
