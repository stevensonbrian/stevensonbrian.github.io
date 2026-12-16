import type { SkyId } from './exterior';

/**
 * A rendered Sonoran-desert view for the laptop screensaver: a physically
 * flavoured sky (gradient, sun glow, lit clouds, stars and Milky Way at
 * night), three ranges of mountains with rock texture, strata, gullies and
 * aerial haze, a perspective desert floor, then plants drawn as shaded
 * shapes with cast shadows. It follows the time of day outside the window.
 * Rendered once per sky into an offscreen canvas (about 100–200 ms).
 */

export type RGB = [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a: RGB, b: RGB): RGB => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
export const add = (a: RGB, b: RGB, k = 1): RGB => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const scl = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const sstep = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const css = (c: RGB, a = 1) => `rgba(${Math.round(clamp01(c[0]) * 255)},${Math.round(clamp01(c[1]) * 255)},${Math.round(clamp01(c[2]) * 255)},${a})`;

function hash(ix: number, iy: number, seed: number) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function noise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
export function fbm(x: number, y: number, oct: number, seed: number) {
  let s = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < oct; i++) { s += amp * noise(x, y, seed + i * 17); norm += amp; x = x * 2.03 + 1.7; y = y * 2.03 + 3.1; amp *= 0.5; }
  return s / norm;
}
/** sharp-crested noise for mountain ridges */
export function ridged(x: number, oct: number, seed: number) {
  let s = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise(x * f, i * 7.3, seed + i) * 2 - 1); s += amp * n * n; norm += amp; f *= 2.1; amp *= 0.5; }
  return s / norm;
}
function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

interface Look {
  zen: RGB; hor: RGB; sunX: number; sunY: number; sunR: number; sunCore: RGB; glow: RGB; glowK: number; glowI: number;
  key: RGB; amb: RGB; haze: RGB; rock: RGB; rock2: RGB; ground: RGB; plant: RGB; plantDry: RGB;
  cloudLit: RGB; cloudDark: RGB; cover: number; cloudAlpha: number;
  stars: number; milky: number; airglow: number; moon?: { x: number; y: number; r: number };
  rain: number; rim: number; shadowLen: number; ink: string;
}

const LOOKS: Record<SkyId, Look> = {
  sunset: {
    zen: hex('#2e4877'), hor: hex('#f2b98a'), sunX: 0.8, sunY: 0.585, sunR: 0.022, sunCore: hex('#fff3d6'), glow: hex('#ffb066'), glowK: 4.2, glowI: 0.75,
    key: hex('#ffb27a'), amb: hex('#5d6690'), haze: hex('#d9a08a'), rock: hex('#a35b3c'), rock2: hex('#7d4a3a'), ground: hex('#a87652'), plant: hex('#5b6b3c'), plantDry: hex('#8a7a55'),
    cloudLit: hex('#ffb38a'), cloudDark: hex('#6f5a7e'), cover: 0.42, cloudAlpha: 0.92,
    stars: 0, milky: 0, airglow: 0, rain: 0, rim: 0.9, shadowLen: 3.2, ink: '#fffaf0',
  },
  day: {
    zen: hex('#2f6fbd'), hor: hex('#c4d8e8'), sunX: 0.9, sunY: -0.25, sunR: 0, sunCore: hex('#ffffff'), glow: hex('#fff6e0'), glowK: 2.2, glowI: 0.28,
    key: hex('#fff1dc'), amb: hex('#7f97bd'), haze: hex('#b7c8d8'), rock: hex('#a8694a'), rock2: hex('#8c5a44'), ground: hex('#c49d70'), plant: hex('#68744a'), plantDry: hex('#a29a72'),
    cloudLit: hex('#ffffff'), cloudDark: hex('#a9b7cb'), cover: 0.36, cloudAlpha: 0.95,
    stars: 0, milky: 0, airglow: 0, rain: 0, rim: 0.15, shadowLen: 0.9, ink: '#ffffff',
  },
  storm: {
    zen: hex('#262c38'), hor: hex('#8e8a84'), sunX: 0.15, sunY: -0.3, sunR: 0, sunCore: hex('#ffffff'), glow: hex('#c9b8a0'), glowK: 2, glowI: 0.12,
    key: hex('#8c8476'), amb: hex('#444b58'), haze: hex('#6f747e'), rock: hex('#8a5c46'), rock2: hex('#6a4a3e'), ground: hex('#7f6550'), plant: hex('#3f5236'), plantDry: hex('#6a6450'),
    cloudLit: hex('#9a9ea6'), cloudDark: hex('#2b303a'), cover: 0.55, cloudAlpha: 0.97,
    stars: 0, milky: 0, airglow: 0, rain: 1, rim: 0, shadowLen: 0, ink: '#eef0f4',
  },
  night: {
    zen: hex('#03060f'), hor: hex('#18223c'), sunX: 0.22, sunY: 0.2, sunR: 0, sunCore: hex('#f4f2e8'), glow: hex('#7d8cb8'), glowK: 7, glowI: 0.18,
    key: hex('#7d8fba'), amb: hex('#141c34'), haze: hex('#1b2540'), rock: hex('#7a5a4c'), rock2: hex('#5e4a44'), ground: hex('#6a5848'), plant: hex('#3e4a36'), plantDry: hex('#5a5648'),
    cloudLit: hex('#3a4566'), cloudDark: hex('#0c1222'), cover: 0.2, cloudAlpha: 0.7,
    stars: 1, milky: 0.55, airglow: 0.15, moon: { x: 0.22, y: 0.2, r: 0.016 }, rain: 0, rim: 0.35, shadowLen: 0.7, ink: '#eef2ff',
  },
  aurora: {
    zen: hex('#02050d'), hor: hex('#122032'), sunX: 0.5, sunY: 2, sunR: 0, sunCore: hex('#ffffff'), glow: hex('#000000'), glowK: 1, glowI: 0,
    key: hex('#4d5f86'), amb: hex('#0e1628'), haze: hex('#13213a'), rock: hex('#6a5248'), rock2: hex('#54443f'), ground: hex('#5a4c40'), plant: hex('#34402f'), plantDry: hex('#4e4a40'),
    cloudLit: hex('#26344e'), cloudDark: hex('#070b16'), cover: 0.08, cloudAlpha: 0.5,
    stars: 1.3, milky: 1, airglow: 0.35, rain: 0, rim: 0.1, shadowLen: 0, ink: '#eefcf6',
  },
};

export const DESERT_INK: Record<SkyId, string> = Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [k, v.ink])) as Record<SkyId, string>;

export function renderDesert(id: SkyId, W: number, H: number): HTMLCanvasElement {
  const L = LOOKS[id];
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  const px = img.data;
  const aspect = W / H;
  const hz = 0.63; // horizon (fraction of height)
  const groundTop = (u: number) => hz + 0.035 + 0.006 * Math.sin(u * 7 + 1) + 0.004 * Math.sin(u * 19);

  // mountain ranges, back to front: ridgeline height (fraction of H above their base)
  const ranges = [
    { base: hz + 0.012, h: (u: number) => 0.07 + 0.16 * Math.pow(ridged(u * 2.6 + 4, 6, 3), 1.4) * (0.55 + 0.45 * Math.sin(u * 2.3 + 0.5)), dist: 0.55, seed: 31 },
    { // a long mesa with a butte, the Sonoran signature
      base: hz + 0.022, dist: 0.3, seed: 47,
      h: (u: number) => {
        const mesa = 0.1 * sstep(0.08, 0.13, u) * (1 - sstep(0.43, 0.5, u));
        const butte = 0.085 * sstep(0.6, 0.625, u) * (1 - sstep(0.68, 0.71, u));
        // an eroded caprock: the top sags and rises, with notches, a saddle and broken edges
        const cap = mesa + butte;
        const rough = cap > 0.01 ? 0.016 * (fbm(u * 9, 0.5, 4, 15) - 0.5) + 0.009 * (ridged(u * 34 + 2, 4, 17) - 0.4) - 0.022 * Math.exp(-(((u - 0.29) / 0.025) ** 2)) : 0;
        return 0.018 + cap * (0.88 + 0.24 * fbm(u * 4, 1.5, 3, 13)) + rough * sstep(0.0, 0.03, cap) + 0.012 * fbm(u * 18, 0, 4, 5) - 0.004;
      },
    },
    { base: groundTop(0.5) + 0.004, h: (u: number) => 0.01 + 0.05 * fbm(u * 4 + 9, 1, 5, 9) * (0.4 + 0.6 * Math.sin(u * 3.1 + 2) ** 2), dist: 0.1, seed: 61 },
  ];
  const ridgeY = ranges.map((r) => { const a = new Float32Array(W); for (let x = 0; x < W; x++) { const u = x / W; a[x] = r.base - r.h(u); } return a; });
  const groundY = new Float32Array(W); for (let x = 0; x < W; x++) groundY[x] = groundTop(x / W);

  const sunDirX = L.sunX > 0.5 ? 1 : -1; // which side the light comes from, on screen

  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      let col: RGB;
      // which surface is here?
      let layer = -1;
      if (v >= groundY[x]) layer = 3;
      else for (let i = ranges.length - 1; i >= 0; i--) if (v >= ridgeY[i][x]) { layer = i; break; }

      if (layer === -1) {
        // ---- sky
        const t = clamp01(v / hz);
        col = mix(L.zen, L.hor, Math.pow(t, 1.7));
        const dx = (u - L.sunX) * aspect, dy = v - L.sunY, d = Math.sqrt(dx * dx + dy * dy);
        col = add(col, L.glow, L.glowI * (Math.exp(-d * L.glowK) * 0.8 + Math.exp(-d * L.glowK * 5) * 0.6));
        if (id === 'sunset') col = mix(col, hex('#ffcf91'), Math.pow(t, 7) * 0.55 * Math.exp(-Math.abs(u - L.sunX) * 1.6));
        if (L.airglow) col = add(col, hex('#2f6a4a'), L.airglow * Math.pow(t, 5) * 0.35 * (0.6 + 0.4 * fbm(u * 6, 0, 3, 77)));
        // Milky Way: a soft diagonal band with dust lanes
        if (L.milky) {
          const bd = (u * aspect - 0.15 - v * 1.9) / 0.32;
          const band = Math.exp(-bd * bd) * (1 - t * 0.5);
          const glowN = fbm(u * 9, v * 9, 5, 91);
          const dust = sstep(0.5, 0.7, fbm(u * 16 + 3, v * 16, 4, 93)) * Math.exp(-bd * bd * 4);
          col = add(col, hex('#c9cfe8'), L.milky * band * (0.12 + 0.22 * glowN) * (1 - dust * 0.8));
        }
        if (L.stars) {
          const hs = hash(x, y, 5);
          if (hs > 1 - 0.006 * L.stars) { const b = (hs - (1 - 0.006 * L.stars)) / (0.006 * L.stars); col = add(col, hex('#eaf0ff'), (0.25 + b * 0.75) * (1 - t * 0.6)); }
        }
        if (L.moon) {
          const md = Math.hypot((u - L.moon.x) * aspect, v - L.moon.y);
          if (md < L.moon.r) { const lim = 1 - 0.25 * Math.pow(md / L.moon.r, 2); col = mix(col, scl(L.sunCore, lim), 1); col = mix(col, hex('#c8c4b8'), sstep(0.45, 0.75, fbm(u * 120, v * 120, 3, 4)) * 0.25); }
          else col = add(col, hex('#8a9bc8'), 0.25 * Math.exp(-(md - L.moon.r) * 30));
        }
        if (L.sunR > 0) {
          const sd = Math.hypot((u - L.sunX) * aspect, v - L.sunY);
          col = mix(col, L.sunCore, sstep(L.sunR, L.sunR * 0.8, sd));
        }
        // clouds: domain-warped fbm, flattened into layers, lit from the sun side
        if (L.cover > 0) {
          const cx = u * aspect * 2.2, cy = v * 8;
          const wx = fbm(cx * 0.6, cy * 0.6, 3, 101) * 1.6;
          const n = fbm(cx + wx, cy * 0.9 + wx * 0.4, 6, 103);
          let dens = sstep(1 - L.cover - 0.12, 1 - L.cover + 0.22, n) * (1 - sstep(hz * 0.72, hz * 0.98, v));
          if (id === 'storm') dens = Math.max(dens, sstep(0.3, 0.62, 1 - v / hz + (fbm(cx * 0.7, cy * 0.5, 5, 107) - 0.5) * 0.5));
          if (dens > 0.002) {
            const sx = (L.sunX - u) * 0.06, sy = (L.sunY - v) * 0.06;
            const n2 = fbm(cx + wx + sx * 40, cy * 0.9 + wx * 0.4 + sy * 40, 6, 103);
            let lit = clamp01(0.55 + (n2 - n) * 6 + (1 - t) * 0.1);
            if (id === 'storm') lit = clamp01(0.25 + (fbm(cx * 2, cy * 1.2, 5, 109) - 0.5) * 1.1 + t * 0.35 - (1 - t) * 0.15);
            if (id === 'sunset') lit = clamp01(lit * 0.75 + 0.35 * Math.exp(-Math.abs(u - L.sunX) * 2) + t * 0.15);
            const cc = mix(L.cloudDark, L.cloudLit, lit);
            col = mix(col, cc, dens * L.cloudAlpha);
          }
        }
        // monsoon rain shafts below the cloud base
        if (L.rain) {
          const shaft = sstep(0.55, 0.75, fbm(u * 6, 0, 3, 111)) * sstep(hz * 0.45, hz * 0.95, v);
          const streak = 0.75 + 0.25 * noise(u * 260, v * 6, 113);
          col = mix(col, hex('#5d636e'), shaft * 0.6 * streak);
        }
      } else if (layer < 3) {
        // ---- mountains
        const R = ranges[layer];
        const top = ridgeY[layer][x];
        const depthIn = (v - top) * H; // pixels below the ridgeline
        const rd = clamp01((v - top) / Math.max(0.004, R.base - top)); // 0 at the crest, 1 at the foot
        // spurs and gullies run down the slope: noise stretched along the fall line
        const f1 = 22 / (layer + 1);
        const sp = (uu: number) => fbm(uu * aspect * f1 + rd * 0.9, rd * 1.6, 5, R.seed);
        const e = 1 / W;
        const dsp = (sp(u + e) - sp(u - e)) / (2 * e * aspect * f1);
        const ridgeSlope = (ridgeY[layer][Math.min(W - 1, x + 2)] - ridgeY[layer][Math.max(0, x - 2)]) * W / 4;
        // a face below a crest that rises toward the light is in shade
        let light = 0.52 - ridgeSlope * sunDirX * 1.8 * (1 - rd) + dsp * sunDirX * 1.1 - rd * 0.12 + (fbm(u * 160, v * 120, 2, R.seed + 21) - 0.5) * 0.12;
        // the mesa's caprock: a vertical cliff band under a flat top
        const cliff = layer === 1 ? sstep(0.04, 0.0, rd - 0.3) * sstep(0.003, 0.0, Math.abs(ridgeSlope) - 0.15) : 0;
        if (cliff > 0) light = light * (1 - cliff) + cliff * (0.5 + sunDirX * 0.25 + (noise(u * 300, v * 12, R.seed) - 0.5) * 0.25);
        light = clamp01(light);
        const strata = 0.5 + 0.5 * Math.sin((v * H + fbm(u * 8, v * 4, 3, R.seed + 5) * 10) * (0.9 / (layer + 1)));
        let alb = mix(L.rock, L.rock2, strata * (0.25 + cliff * 0.35) + fbm(u * 30, v * 30, 3, R.seed + 2) * 0.25);
        // gullies hold a little shade and scrub
        const gully = sstep(0.0, -0.08, dsp * Math.sign(sp(u + 3 * e) - sp(u - 3 * e)) - 0.02) * rd;
        alb = scl(alb, 1 - gully * 0.15);
        // desert scrub on the lower slopes of the nearer ranges
        if (layer > 0) { const scrub = sstep(layer === 2 ? 0.42 : 0.58, layer === 2 ? 0.62 : 0.78, fbm(u * 140, v * 90, 3, R.seed + 13)) * sstep(0.05, 0.4, rd); alb = mix(alb, scl(L.plant, 0.8), scrub * (0.5 + gully * 0.4)); }
        col = mul(alb, add(L.amb, L.key, light * 1.15));
        // backlit rim along the crest
        if (L.rim) col = add(col, L.key, L.rim * Math.exp(-depthIn / 1.6) * 0.5 * (sunDirX * ridgeSlope < 0.2 ? 1 : 0.4));
        // aerial perspective, stronger near each range's foot
        const hz2 = clamp01(R.dist + 0.25 * sstep(0, 1, (v - top) / Math.max(0.01, R.base - top)) * R.dist);
        col = mix(col, L.haze, hz2);
      } else {
        // ---- desert floor in perspective
        const gt = groundY[x];
        const k = (v - gt) + 0.004;
        const z = 0.02 / k; // distance
        const gu = (u - 0.5) * z * 30, gv = z * 30;
        const tex = fbm(gu * 0.9, gv * 0.9, 5, 201);
        const fine = noise(x * 0.9, y * 0.9, 203);
        let alb = mix(scl(L.ground, 0.78), scl(L.ground, 1.1), tex);
        const patch = fbm(gu * 0.25, gv * 0.25, 4, 207);
        alb = mix(alb, mix(L.plantDry, L.plant, 0.4), sstep(0.45, 0.7, patch) * 0.45);
        const scrub = sstep(0.6, 0.78, fbm(gu * 3.2, gv * 3.2, 4, 205));
        alb = mix(alb, scl(L.plant, 0.75), scrub * 0.55);
        // a dry wash winding toward the viewer
        const wash = Math.exp(-Math.pow((u - 0.42 - 0.08 * Math.sin(z * 6)) * 10 / Math.max(0.5, z), 2));
        alb = mix(alb, scl(L.ground, 1.3), wash * 0.35);
        const near = clamp01((v - gt) / (1 - gt));
        alb = scl(alb, 0.9 + fine * 0.18 * near);
        const light = (L.shadowLen > 2 ? 0.42 : 0.6) + (tex - 0.5) * 0.6 - scrub * 0.2;
        col = mul(alb, add(L.amb, L.key, light));
        col = mix(col, L.haze, clamp01(0.45 * Math.exp(-near * 9)));
      }
      const o = (y * W + x) * 4;
      // tiny ordered noise keeps the gradients from banding on 8-bit screens
      const dn = (hash(x, y, 9) - 0.5) / 255;
      px[o] = clamp01(col[0] + dn) * 255; px[o + 1] = clamp01(col[1] + dn) * 255; px[o + 2] = clamp01(col[2] + dn) * 255; px[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // ---- plants, rocks and their shadows, far to near
  const r = rng(id.length * 101 + 7);
  const shade = (base: RGB, light: number, near: number) => mix(mul(base, add(L.amb, L.key, light)), L.haze, clamp01(0.45 * Math.exp(-near * 9)));
  type Item = { kind: number; u: number; d: number };
  const items: Item[] = [];
  for (let i = 0; i < 620; i++) { const k = r(); items.push({ kind: k < 0.05 ? 1 : k < 0.07 ? 3 : k < 0.24 ? 2 : 0, u: r(), d: Math.pow(r(), 1.35) }); }
  // hero saguaros
  items.push({ kind: 9, u: 0.1, d: 0.78 }, { kind: 9, u: 0.86, d: 0.7 }, { kind: 9, u: 0.66, d: 0.32 }, { kind: 9, u: 0.31, d: 0.14 }, { kind: 9, u: 0.48, d: 0.06 }, { kind: 9, u: 0.94, d: 0.1 });
  items.push({ kind: 4, u: 0.24, d: 0.8 }, { kind: 4, u: 0.58, d: 0.5 }, { kind: 5, u: 0.74, d: 0.86 }, { kind: 5, u: 0.4, d: 0.3 }, { kind: 6, u: 0.03, d: 0.66 }, { kind: 6, u: 0.55, d: 0.22 });
  items.sort((a, b) => a.d - b.d);
  const yAt = (u: number, d: number) => { const gt = groundTop(u); return (gt + (1 - gt) * Math.pow(d, 1.55) + 0.006) * H; };
  const shadow = (x: number, y: number, w: number, h: number) => {
    if (!L.shadowLen) return;
    g.save();
    g.fillStyle = css(mul(L.ground, L.amb), 0.55);
    g.beginPath(); g.ellipse(x - sunDirX * w * L.shadowLen * 0.5, y, w * (0.5 + L.shadowLen * 0.5), h, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  };

  const limb = (pts: [number, number][], w: number, base: RGB, near: number) => {
    const path = () => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); };
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = css(shade(base, 0.12, near)); g.lineWidth = w; path(); g.stroke();
    g.save(); g.translate(sunDirX * w * 0.18, 0);
    g.strokeStyle = css(shade(base, 0.3, near)); g.lineWidth = w * 0.6; path(); g.stroke();
    g.translate(sunDirX * w * 0.12, 0);
    g.strokeStyle = css(shade(base, 0.46, near)); g.lineWidth = w * 0.25; path(); g.stroke();
    g.restore();
    if (w > 5) { // ribs
      g.strokeStyle = css(shade(base, 0.05, near), 0.5); g.lineWidth = Math.max(0.6, w * 0.05);
      for (const o of [-0.3, 0, 0.3]) { g.save(); g.translate(w * o, 0); path(); g.stroke(); g.restore(); }
    }
    if (L.rim > 0.3) { g.save(); g.translate(sunDirX * w * 0.46, 0); g.strokeStyle = css(mix(base, L.key, 0.6), 0.35 * L.rim); g.lineWidth = Math.max(0.8, w * 0.08); path(); g.stroke(); g.restore(); }
  };

  for (const it of items) {
    const x = it.u * W, y = yAt(it.u, it.d), s = (0.08 + it.d * 1.25) * (H / 400) * (H < 200 ? 1.35 : 1);
    const near = it.d;
    if (it.kind === 0) { // creosote / bursage: clustered domes of small leaves
      const w = (8 + r() * 10) * s, h = (5 + r() * 6) * s;
      shadow(x, y, w * 0.7, h * 0.22);
      const base = mix(r() < 0.65 ? L.plant : L.plantDry, L.plantDry, r() * 0.4);
      for (let k = 0; k < 16; k++) {
        const a = r() * Math.PI, rr = r();
        const lx = x + Math.cos(a) * w * 0.45 * rr * 1.2 - w * 0.0, ly = y - Math.sin(a) * h * 0.8 * rr;
        g.fillStyle = css(shade(base, 0.2 + (sunDirX * (lx - x) / w + 0.5) * 0.7 + (y - ly) / h * 0.2, near));
        g.beginPath(); g.ellipse(lx, ly, w * 0.22, h * 0.32, 0, 0, Math.PI * 2); g.fill();
      }
    } else if (it.kind === 1 || it.kind === 3) { // rocks / boulders
      const w = (it.kind === 3 ? 12 : 5 + r() * 5) * s, h = w * (0.45 + r() * 0.25);
      shadow(x, y, w * 0.7, h * 0.25);
      const rk = mix(L.rock2, hex('#7a7068'), 0.55);
      g.fillStyle = css(shade(rk, 0.15, near));
      g.beginPath(); g.moveTo(x - w * 0.5, y); g.lineTo(x - w * 0.38, y - h * 0.7); g.lineTo(x - w * 0.05, y - h); g.lineTo(x + w * 0.35, y - h * 0.8); g.lineTo(x + w * 0.5, y); g.closePath(); g.fill();
      g.fillStyle = css(shade(mix(L.rock, hex('#9a8e80'), 0.5), 0.85, near));
      const lx = sunDirX > 0 ? 1 : -1;
      g.beginPath(); g.moveTo(x - w * 0.05, y - h); g.lineTo(x + lx * w * 0.35, y - h * 0.8); g.lineTo(x + lx * w * 0.42, y - h * 0.3); g.lineTo(x + lx * w * 0.05, y - h * 0.55); g.closePath(); g.fill();
    } else if (it.kind === 2) { // dry grass tufts
      g.strokeStyle = css(shade(L.plantDry, 0.75, near)); g.lineWidth = Math.max(0.5, 0.7 * s);
      for (let k = 0; k < 7; k++) { const a = (r() - 0.5) * 1.4; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + a * 4 * s, y - 4 * s, x + a * 7 * s, y - (5 + r() * 4) * s); g.stroke(); }
    } else if (it.kind === 4) { // prickly pear: stacked pads
      const pad = (px2: number, py: number, rw: number, rot: number) => {
        g.save(); g.translate(px2, py); g.rotate(rot);
        g.fillStyle = css(shade(hex('#5f7048'), 0.25, near)); g.beginPath(); g.ellipse(0, 0, rw, rw * 1.3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = css(shade(hex('#728250'), 0.8, near)); g.beginPath(); g.ellipse(sunDirX * rw * 0.25, -rw * 0.2, rw * 0.6, rw * 0.95, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = css(shade(hex('#e0d6a0'), 1, near), 0.7); for (let k = 0; k < 6; k++) g.fillRect((r() - 0.5) * rw * 1.4, (r() - 0.5) * rw * 2, 0.8, 0.8);
        g.restore();
      };
      const p = 6 * s; shadow(x, y, p * 2.4, p * 0.4);
      pad(x - p, y - p * 1.2, p, -0.35); pad(x + p * 0.8, y - p * 1.3, p * 0.95, 0.3); pad(x, y - p * 2.6, p * 0.9, 0.05); pad(x + p * 1.4, y - p * 3.1, p * 0.75, 0.5); pad(x - p * 1.5, y - p * 3, p * 0.7, -0.6);
    } else if (it.kind === 5) { // ocotillo: wavy, uneven whips from one root crown, with leaves and red tips
      const hgt = 70 * s; shadow(x, y, 10 * s, 2 * s);
      const n = 11 + Math.floor(r() * 5);
      for (let k = 0; k < n; k++) {
        let ang = -Math.PI / 2 + (-0.55 + (k / (n - 1)) * 1.1) + (r() - 0.5) * 0.25; // radians, 0 = right
        const len = hgt * (0.55 + r() * 0.45);
        const segs = 9, sl = len / segs;
        let px2 = x + (r() - 0.5) * 3 * s, py = y, wob = (r() - 0.5) * 0.18;
        const tone = 0.25 + (Math.cos(ang) * sunDirX + 0.6) * 0.45;
        for (let j = 0; j < segs; j++) {
          // each stem leans outward, bends back up, and wobbles a little
          ang += wob + (r() - 0.5) * 0.16 + (-Math.PI / 2 - ang) * 0.06;
          const nx = px2 + Math.cos(ang) * sl, ny = py + Math.sin(ang) * sl;
          g.strokeStyle = css(shade(hex('#4f4a32'), tone, near)); g.lineWidth = Math.max(0.6, 1.7 * s * (1 - j / segs * 0.6)); g.lineCap = 'round';
          g.beginPath(); g.moveTo(px2, py); g.lineTo(nx, ny); g.stroke();
          if (j > 1 && r() < 0.55 && id !== 'night' && id !== 'aurora') { // small leaves along the stem
            g.fillStyle = css(shade(hex('#6f7f45'), tone + 0.15, near), 0.9);
            g.fillRect(nx + (r() < 0.5 ? -1.5 : 0.5) * s, ny, 1.2 * s + 0.5, 1 * s + 0.5);
          }
          px2 = nx; py = ny;
        }
        if ((id === 'day' || id === 'sunset') && r() < 0.7) { g.fillStyle = css(shade(hex('#d04a2a'), 0.9, near)); g.fillRect(px2 - s, py - 3 * s, 2 * s, 3.5 * s); }
      }
    } else if (it.kind === 6) { // palo verde: green bark, lacy canopy
      const hgt = 80 * s; shadow(x + 20 * s, y, 40 * s, 5 * s);
      g.strokeStyle = css(shade(hex('#788d50'), 0.5, near)); g.lineWidth = 3 * s; g.lineCap = 'round';
      for (const [dx, dy] of [[-16, -0.75], [10, -0.85], [26, -0.6], [-4, -1]] as [number, number][]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * 0.3 * s, y - hgt * 0.4, x + dx * s, y + dy * hgt); g.stroke(); }
      for (let k = 0; k < 260; k++) {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r());
        const lx = x + 6 * s + Math.cos(a) * 34 * s * rr, ly = y - hgt * 0.82 + Math.sin(a) * 16 * s * rr;
        g.fillStyle = css(shade(r() < 0.12 ? hex('#b5a95a') : hex('#7d8d55'), 0.25 + ((lx - x) * sunDirX / (34 * s) + 1) * 0.35 + (y - hgt - ly) / (16 * s) * -0.15, near), 0.85);
        g.fillRect(lx, ly, 1.6 * s + 0.6, 1.2 * s + 0.6);
      }
    } else if (it.kind === 9) { // saguaro
      const hgt = (72 + r() * 22) * s, w = 7.5 * s;
      shadow(x, y, w * 2, w * 0.35);
      const base = mix(hex('#5f644c'), L.ground, 0.18); // muted, dusty olive
      const arms: [number, number, number, number][] = it.d > 0.6 ? [[-1, 0.42, 0.28, 2.2], [1, 0.55, 0.24, 1.8]] : it.d > 0.25 ? [[1, 0.45, 0.25, 1.9]] : r() < 0.5 ? [[-1, 0.5, 0.2, 1.6]] : [];
      for (const [side, at, len, reach] of arms) {
        const ay = y - hgt * at, ax = x + side * w * 0.3;
        limb([[ax, ay], [x + side * w * reach * 0.7, ay + w * 0.15], [x + side * w * reach, ay - w * 0.8], [x + side * w * reach, ay - hgt * len]], w * 0.72, base, near);
      }
      limb([[x, y], [x, y - hgt + w * 0.5]], w, base, near);
    }
  }
  // pixel-art finish: a limited palette with ordered dithering
  const out = g.getImageData(0, 0, W, H), d = out.data;
  const levels = 16, step = 255 / (levels - 1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, th = ((BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * 0.7;
    for (let k = 0; k < 3; k++) d[o + k] = Math.round(Math.min(levels - 1, Math.max(0, d[o + k] / step + th))) * step;
  }
  g.putImageData(out, 0, 0);
  return c;
}
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
