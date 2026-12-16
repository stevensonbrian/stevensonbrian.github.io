import { type RGB, hex, mix, add, scl, clamp01, sstep, css, fbm, ridged, noise } from './desertScene';

/**
 * A painted view of Dumaguete from the water for the guidebook: a bright tropical sky with lit
 * cumulus, the Cuernos de Negros twin peaks (Valencia sits at their foot) with forest texture,
 * slope shading and haze, green lowlands, the town and its old bell tower along the shore, then
 * the sea with glints and a sun path, a bangka (outrigger boat), a strip of beach and a
 * leaning coconut palm in the foreground. Same approach as the laptop's desert wallpaper, kept
 * a little calmer. Rendered once per size (a few ms at guidebook sizes).
 */
/** `skyPad`: a fraction of the height added as open sky above the view (room for a title). */
export function renderIsland(W: number, H: number, seed = 7, skyPad = 0): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(W, H);
  const px = img.data;
  const aspect = W / H;
  const SHORE = 0.66;                       // the waterline (fraction of height)
  const SUN = { x: 0.8, y: 0.16 };
  const zen = hex('#3f86cf'), hor = hex('#dcefee'), glow = hex('#fff4d2');
  const forest = hex('#2f6b3f'), forestLit = hex('#5f9a4e'), forestDark = hex('#1d4630'), haze = hex('#a9c9d6');
  const lowland = hex('#5c9a4a'), seaNear = hex('#24a9b8'), seaFar = hex('#1a6fa6'), deep = hex('#0f4f86');
  const sand = hex('#e8d3a6'), wetSand = hex('#cdb68a');

  // the twin peaks: two summits with a saddle, a long shoulder down to the lowlands, ridged detail
  const peaks = (u: number) => {
    const p1 = 0.36 * Math.exp(-(((u - 0.43) / 0.11) ** 2));
    const p2 = 0.33 * Math.exp(-(((u - 0.6) / 0.09) ** 2));
    const shoulder = 0.2 * Math.exp(-(((u - 0.5) / 0.32) ** 2));
    return Math.max(p1, p2, shoulder) + 0.025 * (ridged(u * 9 + 3, 5, seed) - 0.5) + 0.012 * fbm(u * 30, 0, 3, seed + 3);
  };
  const farRidge = (u: number) => 0.03 + 0.09 * fbm(u * 5 + 11, 0, 5, seed + 9) * (0.5 + 0.5 * Math.sin(u * 4.4 + 1) ** 2);
  const base = SHORE - 0.045;
  const mtnY = new Float32Array(W), farY = new Float32Array(W), landY = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const u = x / W;
    mtnY[x] = base - peaks(u);
    farY[x] = base - farRidge(u);
    landY[x] = SHORE - 0.05 - 0.01 * fbm(u * 12, 2, 3, seed + 4);
  }
  // the beach in the bottom-left foreground
  const beachY = (u: number) => 0.86 + 0.16 * sstep(0.0, 0.55, u) + 0.01 * Math.sin(u * 30);

  for (let y = 0; y < H; y++) {
    const v = (y / H - skyPad) / (1 - skyPad);
    for (let x = 0; x < W; x++) {
      const u = x / W;
      let col: RGB;
      if (v >= beachY(u)) {
        // ---- sand, wetter toward the water, with ripples
        const t = clamp01((v - beachY(u)) / 0.05);
        col = mix(wetSand, sand, t);
        col = scl(col, 0.94 + 0.08 * fbm(u * 60, v * 40, 3, seed + 21));
      } else if (v >= SHORE) {
        // ---- sea: turquoise by the shore, deeper out, with glints and a sun path
        const t = clamp01((v - SHORE) / (1 - SHORE));
        col = mix(seaFar, seaNear, Math.pow(t, 0.8));
        col = mix(col, deep, 0.25 * (1 - t));
        const wave = noise(u * 40 * (1 + t * 0.5), v * 260, seed + 5);
        if (wave > 0.78) col = mix(col, hex('#e9fbff'), (wave - 0.78) * 3);
        const path = Math.exp(-(((u - SUN.x) * aspect * (2.5 - t)) ** 2) * 6);
        if (path > 0.05 && noise(u * 80, v * 200, seed + 6) > 0.6) col = mix(col, hex('#fff8dc'), path * 0.8);
        if (v < SHORE + 0.012) col = mix(col, hex('#d8f4f2'), 0.35); // a thin line of surf at the shore
      } else if (v >= landY[x]) {
        // ---- lowlands: fields and coconut groves, brighter where the sun catches
        col = mix(lowland, forest, fbm(u * 30, v * 30, 3, seed + 7) * 0.8);
        col = scl(col, 0.9 + 0.2 * noise(u * 120, v * 90, seed + 8));
      } else if (v >= mtnY[x]) {
        // ---- the peaks: forest texture, lit on the slope facing the sun, hazier with height
        const dh = (peaks((x + 1) / W) - peaks((x - 1) / W)) * W / 2;
        const lit = clamp01(0.5 - dh * 0.9);
        const tex = fbm(u * 70, v * 60, 4, seed + 10);
        col = mix(forestDark, forest, tex);
        col = mix(col, forestLit, lit * 0.6);
        // gullies running down the slopes
        const gully = ridged(u * 26 + v * 4, 3, seed + 11);
        col = scl(col, 0.82 + 0.25 * gully);
        const height = clamp01((base - v) / 0.3);
        col = mix(col, haze, 0.06 + 0.22 * height);
        // scattered tree crowns catching the light
        if (noise(u * 160, v * 120, seed + 13) > 0.72) col = mix(col, forestLit, 0.45);
      } else if (v >= farY[x]) {
        col = mix(mix(hex('#5d8f7a'), hex('#7fa7b5'), clamp01((farY[x] - v) / 0.08 + 0.3)), haze, 0.35);
        col = scl(col, 0.94 + 0.1 * fbm(u * 50, v * 50, 3, seed + 14));
      } else {
        // ---- sky with a sun glow and soft cumulus with lit tops
        const t = clamp01(v / base);
        col = mix(zen, hor, Math.pow(t, 1.5));
        if (v < 0) col = mix(zen, hex('#2f73bd'), clamp01(-v * 2));
        const dx = (u - SUN.x) * aspect, dy = v - SUN.y, d = Math.sqrt(dx * dx + dy * dy);
        col = add(col, glow, 0.35 * Math.exp(-d * 5) + (d < 0.045 ? 1 : 0.4 * Math.exp(-d * 30)));
        const cl = fbm(u * 5 * aspect * 0.5, v * 9, 5, seed + 12) - 0.5 + 0.18 * Math.sin(v * 9 + 0.6);
        const dens = sstep(0.04, 0.2, cl) * sstep(0.62, 0.2, v);
        if (dens > 0) {
          const top = fbm(u * 5 * aspect * 0.5, (v - 0.02) * 9, 5, seed + 12) - 0.5 + 0.18 * Math.sin((v - 0.02) * 9 + 0.6);
          const shade = clamp01((cl - top) * 6 + 0.5);
          col = mix(col, mix(hex('#ffffff'), hex('#b9c9db'), shade), dens * 0.95);
        }
      }
      const i = (y * W + x) * 4;
      px[i] = clamp01(col[0]) * 255; px[i + 1] = clamp01(col[1]) * 255; px[i + 2] = clamp01(col[2]) * 255; px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // ---- shapes on top, scaled to the canvas
  const S = W / 520;
  const r = (() => { let s = seed * 9973 + 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const yOf = (v: number) => (skyPad + v * (1 - skyPad)) * H;
  const shoreY = yOf(SHORE);
  // the town along the shore: low white and terracotta-roofed buildings, a few palms, the belfry
  for (let x = 4 * S; x < W - 4 * S; x += (7 + r() * 8) * S) {
    if (x / W < 0.04) continue;
    const h = (4 + r() * 7) * S, w = (6 + r() * 6) * S;
    g.fillStyle = css(r() > 0.35 ? hex('#f4f0e6') : hex('#e6d2b4')); g.fillRect(x, shoreY - h - 1 * S, w, h);
    g.fillStyle = css(r() > 0.5 ? hex('#b4553a') : hex('#8e4a37')); g.fillRect(x - 0.5 * S, shoreY - h - 2.5 * S, w + S, 2 * S);
    g.fillStyle = 'rgba(70,80,100,.45)'; g.fillRect(x + 1.5 * S, shoreY - h + 1 * S, 1.5 * S, 1.5 * S);
    if (r() > 0.75) { // a palm between houses
      const px0 = x + w + 1.5 * S, top = shoreY - h - 9 * S;
      g.strokeStyle = '#6b4a2b'; g.lineWidth = Math.max(1, 1.2 * S); g.beginPath(); g.moveTo(px0, shoreY - S); g.lineTo(px0 + S, top); g.stroke();
      g.fillStyle = '#2f7a3d'; for (const a of [-2.6, -1.6, -0.5, 0.4]) { g.beginPath(); g.ellipse(px0 + S + Math.cos(a) * 3.5 * S, top + Math.sin(a) * 1.5 * S + 1.5 * S, 4 * S, 1.3 * S, a, 0, Math.PI * 2); g.fill(); }
    }
  }
  // the old belfry (a squat stone tower with a pointed roof)
  const bx = 0.66 * W;
  g.fillStyle = '#d9cdb6'; g.fillRect(bx, shoreY - 22 * S, 9 * S, 21 * S);
  g.fillStyle = '#c4b597'; g.fillRect(bx + 6 * S, shoreY - 22 * S, 3 * S, 21 * S);
  g.fillStyle = '#5a4a3c'; g.fillRect(bx + 3 * S, shoreY - 17 * S, 3 * S, 4 * S);
  g.fillStyle = '#8e4a37'; g.beginPath(); g.moveTo(bx - 1.5 * S, shoreY - 22 * S); g.lineTo(bx + 4.5 * S, shoreY - 32 * S); g.lineTo(bx + 10.5 * S, shoreY - 22 * S); g.fill();
  // a sea wall along the waterline
  g.fillStyle = 'rgba(225,215,195,.9)'; g.fillRect(0, shoreY - 1.2 * S, W, 1.6 * S);

  // a bangka: white hull with a blue stripe, bamboo outriggers, a small striped canopy
  g.save(); g.translate(0.42 * W, yOf(0.8)); g.scale(S, S);
  g.fillStyle = 'rgba(10,40,70,.25)'; g.beginPath(); g.ellipse(0, 9, 44, 4, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#4a3624'; g.lineWidth = 1.6;
  for (const x0 of [-22, 18]) { g.beginPath(); g.moveTo(x0, -1); g.lineTo(x0 - 7, 8); g.moveTo(x0, -1); g.lineTo(x0 + 8, -10); g.stroke(); }
  g.fillStyle = '#efe7d6'; g.fillRect(-40, 7.5, 70, 2.4); g.fillRect(-26, -12, 66, 2.4);
  g.fillStyle = '#f7f3ea'; g.beginPath(); g.moveTo(-34, -3); g.lineTo(38, -3); g.quadraticCurveTo(34, 6, 24, 6); g.lineTo(-26, 6); g.quadraticCurveTo(-34, 4, -34, -3); g.fill();
  g.fillStyle = '#2b62a8'; g.fillRect(-31, -3, 66, 2.4);
  g.fillStyle = '#d84a3a'; g.fillRect(-12, -15, 26, 3); g.fillStyle = '#f0c63a'; g.fillRect(-12, -12, 26, 1.6);
  g.strokeStyle = '#5b4632'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-10, -12); g.lineTo(-10, -3); g.moveTo(12, -12); g.lineTo(12, -3); g.stroke();
  g.restore();

  // a coconut palm leaning out over the beach from the bottom-left
  g.save(); g.scale(S, S);
  const H0 = H / S;
  g.strokeStyle = '#6a4a2a'; g.lineWidth = 6; g.lineCap = 'round';
  g.beginPath(); g.moveTo(30, H0 + 4); g.bezierCurveTo(26, H0 - 50, 40, H0 - 100, 74, H0 - 128); g.stroke();
  g.strokeStyle = 'rgba(40,25,10,.45)'; g.lineWidth = 6; g.setLineDash([1, 5]);
  g.beginPath(); g.moveTo(30, H0 + 4); g.bezierCurveTo(26, H0 - 50, 40, H0 - 100, 74, H0 - 128); g.stroke(); g.setLineDash([]);
  const cx = 74, cy = H0 - 128;
  for (const [a, len] of [[-2.9, 44], [-2.4, 48], [-1.8, 36], [-1.2, 44], [-0.55, 50], [0.1, 44], [0.7, 34], [2.6, 30]] as [number, number][]) {
    const ex = cx + Math.cos(a) * len, ey = cy + Math.sin(a) * len * 0.5 + 16;
    const mx = cx + Math.cos(a) * len * 0.5, my = cy + Math.sin(a) * len * 0.5 - 6;
    g.strokeStyle = '#2a6f35'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
    g.strokeStyle = '#4c9d4f'; g.lineWidth = 1.3;
    for (let k = 0.15; k < 1; k += 0.1) {
      const t = k, qx = (1 - t) * (1 - t) * cx + 2 * (1 - t) * t * mx + t * t * ex, qy = (1 - t) * (1 - t) * cy + 2 * (1 - t) * t * my + t * t * ey;
      const l = 9 * (1 - k * 0.6);
      g.beginPath(); g.moveTo(qx, qy); g.lineTo(qx + Math.cos(a + 1.3) * l, qy + l * 0.8); g.moveTo(qx, qy); g.lineTo(qx + Math.cos(a - 1.3) * l, qy + l * 0.8); g.stroke();
    }
  }
  g.fillStyle = '#5b3d1c'; for (const [x, y] of [[71, 4], [77, 6], [73, 9]]) { g.beginPath(); g.arc(x, cy + y, 3.5, 0, Math.PI * 2); g.fill(); }
  g.restore();
  return c;
}
