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
  /** Unbranded safety card, pictograms only: a navy header with a plane, six different instruction
   *  panels (seatbelt, oxygen mask, brace position, life vest, exit, no smoking) and a top-down
   *  plane with its exits at the bottom. */
  safetyCard: () => cached('card', () => {
    const { c, g } = canvas(128, 192);
    g.fillStyle = '#f2eee4'; g.fillRect(0, 0, 128, 192);
    // header
    g.fillStyle = '#1f3557'; g.fillRect(0, 0, 128, 22);
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(10, 11); g.lineTo(30, 9.5); g.lineTo(36, 3); g.lineTo(39, 3); g.lineTo(36, 9.5); g.lineTo(44, 9.5); g.lineTo(47, 6); g.lineTo(49, 6);
    g.lineTo(48, 11); g.lineTo(49, 16); g.lineTo(47, 16); g.lineTo(44, 12.5); g.lineTo(36, 12.5); g.lineTo(39, 19); g.lineTo(36, 19); g.lineTo(30, 12.5); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 4; i++) g.fillRect(58, 6 + i * 3.4, 60 - i * 9, 1.6);
    g.fillStyle = '#e0a526'; g.fillRect(0, 22, 128, 2);
    const ink = '#2b2f38', skin = '#e2b48f', blue = '#2f5d9e';
    const panel = (x: number, y: number, n: number, draw: () => void) => {
      g.fillStyle = '#ffffff'; g.fillRect(x, y, 57, 46);
      g.strokeStyle = '#c4bcaa'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 56, 45);
      g.fillStyle = '#1f3557'; g.fillRect(x + 2, y + 2, 9, 9); g.fillStyle = '#fff'; g.font = 'bold 8px sans-serif'; g.textAlign = 'center'; g.fillText(String(n), x + 6.5, y + 9.5);
      g.save(); g.translate(x, y); draw(); g.restore();
    };
    const person = (x: number, y: number, lean = 0) => { // a seated figure, leaning forward by `lean`
      g.fillStyle = skin; g.beginPath(); g.arc(x + lean * 10, y, 4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = blue; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x + lean * 8, y + 6); g.lineTo(x, y + 18); g.lineTo(x + 12, y + 19); g.lineTo(x + 13, y + 28); g.stroke();
    };
    // 1 seatbelt: a lap belt with the buckle closing
    panel(4, 28, 1, () => {
      g.strokeStyle = '#6b7280'; g.lineWidth = 6; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(8, 18); g.quadraticCurveTo(12, 32, 25, 32); g.stroke();
      g.beginPath(); g.moveTo(50, 18); g.quadraticCurveTo(46, 32, 33, 32); g.stroke();
      g.strokeStyle = '#b9bdc4'; g.lineWidth = 2.5; g.strokeRect(24, 27, 10, 10);
      g.strokeStyle = '#2f8f4e'; g.lineWidth = 2; g.beginPath(); g.moveTo(16, 12); g.lineTo(24, 12); g.moveTo(21, 9); g.lineTo(24, 12); g.lineTo(21, 15); g.stroke();
    });
    // 2 oxygen mask: mask dropping from above with its bag
    panel(67, 28, 2, () => {
      g.strokeStyle = '#8a8f98'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(30, 4); g.lineTo(30, 16); g.stroke();
      g.fillStyle = '#f2c230'; g.beginPath(); g.ellipse(30, 21, 7, 5.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#9fd36b'; g.fillRect(34, 27, 6, 9);
      person(18, 30, 0);
      g.strokeStyle = '#d9443b'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(44, 8); g.lineTo(44, 16); g.moveTo(41, 13); g.lineTo(44, 16); g.lineTo(47, 13); g.stroke();
    });
    // 3 brace position: leaning forward, head down, hands on head
    panel(4, 78, 3, () => {
      g.fillStyle = '#c9cfd8'; g.fillRect(44, 10, 8, 30);
      g.fillStyle = skin; g.beginPath(); g.arc(36, 22, 4, 0, Math.PI * 2); g.fill();
      g.strokeStyle = blue; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); g.moveTo(31, 24); g.lineTo(18, 34); g.lineTo(30, 36); g.lineTo(31, 43); g.stroke();
      g.strokeStyle = skin; g.lineWidth = 2.5; g.beginPath(); g.moveTo(27, 26); g.lineTo(35, 18); g.stroke();
    });
    // 4 life vest: a yellow vest with straps and a toggle
    panel(67, 78, 4, () => {
      g.fillStyle = '#f2c230';
      g.beginPath(); g.moveTo(18, 12); g.lineTo(26, 12); g.lineTo(28, 22); g.lineTo(26, 38); g.lineTo(16, 38); g.lineTo(14, 22); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(32, 12); g.lineTo(40, 12); g.lineTo(44, 22); g.lineTo(42, 38); g.lineTo(32, 38); g.lineTo(30, 22); g.closePath(); g.fill();
      g.strokeStyle = '#2b2f38'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(15, 30); g.lineTo(43, 30); g.stroke();
      g.fillStyle = '#d9443b'; g.fillRect(44, 26, 4, 8);
    });
    // 5 exit: a figure walking to a door, green arrow
    panel(4, 128, 5, () => {
      g.fillStyle = '#2f8f4e'; g.fillRect(36, 8, 16, 32);
      g.fillStyle = '#ffffff'; g.fillRect(39, 11, 10, 26);
      g.fillStyle = '#2f8f4e';
      g.beginPath(); g.arc(22, 14, 3.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#2f8f4e'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(22, 19); g.lineTo(20, 29); g.lineTo(26, 37); g.moveTo(20, 29); g.lineTo(14, 36); g.moveTo(21, 22); g.lineTo(28, 25); g.stroke();
      g.lineWidth = 2; g.beginPath(); g.moveTo(8, 42); g.lineTo(32, 42); g.moveTo(28, 39); g.lineTo(32, 42); g.lineTo(28, 45); g.stroke();
    });
    // 6 no smoking: a cigarette under a red circle and slash
    panel(67, 128, 6, () => {
      g.fillStyle = '#ffffff'; g.fillRect(16, 24, 22, 6); g.fillStyle = '#e09a4a'; g.fillRect(38, 24, 6, 6);
      g.strokeStyle = '#d9443b'; g.lineWidth = 3.5;
      g.beginPath(); g.arc(30, 27, 15, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(19.5, 16.5); g.lineTo(40.5, 37.5); g.stroke();
      void ink;
    });
    // footer: the plane from above with its exits marked
    g.fillStyle = '#e6e0d2'; g.fillRect(0, 178, 128, 14);
    g.fillStyle = '#1f3557';
    g.beginPath(); g.ellipse(64, 185, 50, 3.2, 0, 0, Math.PI * 2); g.fill();
    g.fillRect(52, 179, 8, 12); g.fillRect(100, 181, 4, 8);
    g.fillStyle = '#2f8f4e'; for (const x of [24, 44, 76, 104]) { g.fillRect(x, 180.5, 3, 2); g.fillRect(x, 187.5, 3, 2); }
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
