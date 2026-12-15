import * as THREE from 'three';

/** Small deterministic PRNG so textures are identical on every load. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return { c, g: c.getContext('2d')! };
}

/** Tileable value noise sampled on a wrapped lattice. */
function tileNoise(size: number, cells: number, seed: number) {
  const r = rng(seed);
  const lat = new Float32Array(cells * cells).map(() => r());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x / size) * cells, fy = (y / size) * cells;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const L = (i: number, j: number) => lat[((j + cells) % cells) * cells + ((i + cells) % cells)];
    const a = L(x0, y0), b = L(x0 + 1, y0), c = L(x0, y0 + 1), d = L(x0 + 1, y0 + 1);
    out[y * size + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  return out;
}

function fbmTile(size: number, base: number, oct: number, seed: number) {
  const acc = new Float32Array(size * size);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = tileNoise(size, base << o, seed + o * 101);
    for (let i = 0; i < acc.length; i++) acc[i] += n[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < acc.length; i++) acc[i] /= tot;
  return acc;
}

function toTexture(c: HTMLCanvasElement, srgb: boolean, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function grayCanvas(size: number, values: Float32Array, lo: number, hi: number) {
  const { c, g } = canvas(size, size);
  const img = g.createImageData(size, size);
  for (let i = 0; i < values.length; i++) {
    const v = Math.round(255 * (lo + (hi - lo) * values[i]));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

const cache = new Map<string, THREE.Texture>();
function cached(key: string, f: () => THREE.Texture) {
  if (!cache.has(key)) cache.set(key, f());
  return cache.get(key)!;
}

/** Leather: soft mottling for albedo + pebble grain for bump. */
export const tex = {
  leatherAlbedo: () => cached('leatherA', () => {
    const n = fbmTile(256, 4, 4, 11);
    return toTexture(grayCanvas(256, n, 0.86, 1.0), true);
  }),
  leatherBump: () => cached('leatherB', () => {
    const n = fbmTile(256, 32, 2, 21);
    return toTexture(grayCanvas(256, n, 0, 1), false);
  }),
  plasticGrain: () => cached('plastic', () => {
    const n = fbmTile(128, 16, 2, 31);
    return toTexture(grayCanvas(128, n, 0.93, 1.0), true);
  }),
  liningAlbedo: () => cached('lining', () => {
    const n = fbmTile(256, 6, 4, 41);
    return toTexture(grayCanvas(256, n, 0.9, 1.0), true);
  }),
  brushed: () => cached('brushed', () => {
    const size = 128;
    const { c, g } = canvas(size, size);
    const r = rng(51);
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 900; i++) {
      const y = r() * size, v = 200 + r() * 55;
      g.fillStyle = `rgba(${v},${v},${v},${0.25 + r() * 0.3})`;
      g.fillRect(0, y, size, 0.6 + r());
    }
    return toTexture(c, true);
  }),
  trayTop: () => cached('tray', () => {
    const size = 256;
    const n = fbmTile(size, 64, 2, 61);
    const { c, g } = canvas(size, size);
    const img = g.createImageData(size, size);
    const r = rng(62);
    for (let i = 0; i < n.length; i++) {
      let v = 0.9 + n[i] * 0.08 + (r() < 0.04 ? -0.06 : 0);
      v = Math.round(255 * v);
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v - 3; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return toTexture(c, true);
  }),
  carpet: () => cached('carpet', () => {
    // Navy carpet with a restrained geometric fleck pattern (unbranded).
    const size = 256;
    const { c, g } = canvas(size, size);
    const n = fbmTile(size, 48, 3, 71);
    const img = g.createImageData(size, size);
    for (let i = 0; i < n.length; i++) {
      const v = 0.9 + n[i] * 0.12;
      img.data[i * 4] = 30 * v; img.data[i * 4 + 1] = 36 * v; img.data[i * 4 + 2] = 58 * v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // small diamond lattice in muted blue-grey
    g.fillStyle = 'rgba(92,104,130,0.55)';
    const step = 32;
    for (let y = 0; y < size; y += step) for (let x = 0; x < size; x += step) {
      const ox = (y / step) % 2 ? step / 2 : 0;
      g.beginPath();
      const cx = x + ox, cy = y;
      g.moveTo(cx, cy - 3); g.lineTo(cx + 3, cy); g.lineTo(cx, cy + 3); g.lineTo(cx - 3, cy); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(140,120,90,0.35)';
    for (let y = 16; y < size; y += step) for (let x = 16; x < size; x += step) g.fillRect(x - 1, y - 1, 2, 2);
    return toTexture(c, true);
  }),
  fabric: () => cached('fabric', () => {
    const size = 128;
    const { c, g } = canvas(size, size);
    const n = fbmTile(size, 8, 3, 81);
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const weave = ((x + y) % 2 === 0 ? 0.04 : -0.04) + ((x % 4 === 0) ? -0.05 : 0);
      const v = Math.round(255 * (0.86 + n[i] * 0.12 + weave));
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return toTexture(c, true);
  }),
  /** Unbranded safety card: pictograms only. */
  safetyCard: () => cached('card', () => {
    const { c, g } = canvas(64, 96);
    g.fillStyle = '#e9e4d8'; g.fillRect(0, 0, 64, 96);
    g.fillStyle = '#c7b98f'; g.fillRect(0, 0, 64, 10);
    g.fillStyle = '#9aa3b5';
    for (let i = 0; i < 6; i++) {
      const x = 6 + (i % 2) * 30, y = 16 + Math.floor(i / 2) * 26;
      g.fillRect(x, y, 22, 18);
      g.fillStyle = '#d6d1c6'; g.fillRect(x + 4, y + 4, 6, 10); g.fillRect(x + 12, y + 8, 6, 6); g.fillStyle = '#9aa3b5';
    }
    return toTexture(c, true, false);
  }),
  /** Contact-shadow blob (soft ellipse), used under objects as stylised AO. */
  blob: () => cached('blob', () => {
    const { c, g } = canvas(64, 64);
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return toTexture(c, false, false);
  }),
  /** Rounded-rectangle contact shadow for boxy objects (laptop). */
  boxBlob: () => cached('boxblob', () => {
    const W = 128, H = 96;
    const { c, g } = canvas(W, H);
    g.filter = 'blur(7px)';
    g.fillStyle = 'rgba(0,0,0,0.9)';
    g.beginPath(); g.roundRect(18, 16, W - 36, H - 32, 8); g.fill();
    return toTexture(c, false, false);
  }),
  /** Overhead PSU sign module: no-smoking (always lit) + fasten-seatbelt (lit when `belt`). */
  psuSign: (belt = false) => cached(belt ? 'psu-belt' : 'psu', () => {
    const { c, g } = canvas(128, 64);
    g.fillStyle = '#000'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round';
    // no-smoking: circle + slash + cigarette
    g.lineWidth = 4;
    g.beginPath(); g.arc(32, 32, 20, 0, Math.PI * 2); g.stroke();
    g.fillRect(18, 30, 22, 6); g.fillRect(41, 30, 4, 6);
    g.beginPath(); g.moveTo(18, 18); g.lineTo(46, 46); g.stroke();
    // fasten seatbelt: a buckled lap belt, the symbol on Boeing passenger service units.
    // Unlit it is a faint grey; lit it glows amber in a lit box (the bloom pass adds a halo)
    if (belt) {
      g.fillStyle = '#3a2200'; g.fillRect(66, 8, 58, 48);
      g.strokeStyle = '#ffb02e'; g.lineWidth = 2; g.strokeRect(67, 9, 56, 46);
    }
    const ink = belt ? '#ffc04a' : '#2a2a2a';
    g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'butt';
    // the two halves of the strap, sweeping up like a belt lying open across a lap
    g.lineWidth = 9;
    g.beginPath(); g.moveTo(72, 14); g.quadraticCurveTo(74, 34, 87, 34); g.stroke();
    g.beginPath(); g.moveTo(118, 14); g.quadraticCurveTo(116, 34, 103, 34); g.stroke();
    // the buckle: a rounded frame with the latch plate across it
    g.lineWidth = 3;
    g.beginPath(); g.roundRect(86.5, 25.5, 17, 17, 3); g.stroke();
    g.fillRect(90, 31, 10, 6);
    return toTexture(c, false, false);
  }),
};
