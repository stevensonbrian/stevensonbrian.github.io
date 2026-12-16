import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rbox, extrudePlan } from './geom';
import type { MatLib } from './materials';
import { renderIsland } from './islandScene';
import { tex } from './textures';
import { pocketZ, shellRearZ, POCKET } from './seats';
import { planRect } from './workspace';
import { LEFT_PAIR, TRAY_TOP, CONSOLE_W } from '../core/constants';

/**
 * The seat to the right (10B) belongs to the "off duty" side of the portfolio:
 * a sketchbook and a guidebook in the pocket of the seat in front of it (9B),
 * a Thai meal with a boba tea on its tray table, and a backpack on the seat.
 * Everything here is decoration plus hitboxes; the words live in profile.yaml.
 */
export type OffDutyId = 'sketchbook' | 'guidebook' | 'meal' | 'boba' | 'carryOn';

export interface OffDutyBuild {
  group: THREE.Group;
  meshes: Map<OffDutyId, THREE.Object3D>;
  /** steam, the pearls drifting in the tea and the sip */
  update(dt: number, time: number, reducedMotion: boolean): void;
  /** take a sip of the boba (a pearl runs up the straw, the tea goes down a little) */
  sip(): void;
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const std = (color: string, roughness = 0.7, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, ...extra });
/** a seeded random, so the drawings are the same on every visit */
function rng(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// ---------------------------------------------------------------- covers and food
function sketchbookCover() {
  return canvasTex(180, 240, (g) => {
    g.fillStyle = '#b8875a'; g.fillRect(0, 0, 180, 240);
    const r = rng(5);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(60,30,10,${r() * 0.08})`; g.fillRect(r() * 180, r() * 240, 2, 2); }
    // wire binding along the top
    g.fillStyle = '#9a9ca3';
    for (let x = 8; x < 176; x += 10) g.fillRect(x, 4, 5, 9);
    // a cream label and a few colour swatches, like a painter's book
    g.fillStyle = '#ece4d3'; g.fillRect(30, 70, 120, 36);
    g.fillStyle = '#26272b'; g.font = 'bold 15px Georgia, serif'; g.textAlign = 'center';
    g.fillText('SKETCHBOOK', 90, 94);
    ['#d9534f', '#f0ad4e', '#5cb85c', '#3d7fd9', '#9b59b6'].forEach((c, i) => { g.fillStyle = c; g.fillRect(36 + i * 22, 190, 16, 16); });
    // elastic band
    g.fillStyle = '#26272b'; g.fillRect(150, 16, 9, 224);
  });
}

function guidebookCover() {
  // a folded tourism pamphlet, drawn at 2x (320 x 480): the painted pixel view of Dumaguete and the
  // twin peaks full-bleed at the top with the title in white over the sky, a blue and red ribbon
  // with a small gold sun, then matte paper with the place name
  return canvasTex(320, 480, (g) => {
    const art = renderIsland(260, 150, 11);
    g.imageSmoothingEnabled = false;
    g.drawImage(art, 50, 0, 160, 150, 0, 0, 320, 300); // the middle of the view, at 2 px per pixel
    const shade = g.createLinearGradient(0, 0, 0, 170);
    shade.addColorStop(0, 'rgba(6,30,70,.6)'); shade.addColorStop(1, 'rgba(6,30,70,0)');
    g.fillStyle = shade; g.fillRect(0, 0, 320, 170);
    g.textAlign = 'left';
    g.fillStyle = '#0b3d91'; g.fillRect(20, 18, 112, 20);
    g.fillStyle = '#fff'; g.font = 'bold 11px system-ui, sans-serif'; g.fillText('T R A V E L   G U I D E', 28, 32);
    g.shadowColor = 'rgba(0,20,50,.5)'; g.shadowBlur = 8;
    g.font = 'bold 44px Georgia, "Times New Roman", serif'; g.fillText('Dumaguete', 18, 86);
    g.font = 'bold 30px Georgia, "Times New Roman", serif'; g.fillText('& Valencia', 20, 120);
    g.shadowBlur = 0;
    // ribbon and sun
    g.fillStyle = '#0b3d91'; g.fillRect(0, 300, 320, 7);
    g.fillStyle = '#c8102e'; g.fillRect(0, 307, 320, 7);
    g.fillStyle = '#fbf8f1'; g.fillRect(0, 314, 320, 166);
    g.save(); g.translate(276, 307);
    g.fillStyle = '#fbf8f1'; g.beginPath(); g.arc(0, 0, 19, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f6c445';
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(-2.5, -8); g.lineTo(0, -16); g.lineTo(2.5, -8); g.fill(); }
    g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
    g.restore();
    // the paper: place name, a short rule and a few lines of small print
    g.fillStyle = '#0b3d91'; g.font = 'bold 15px system-ui, sans-serif'; g.fillText('NEGROS ORIENTAL', 20, 352);
    g.fillStyle = '#c8102e'; g.font = 'bold 12px system-ui, sans-serif'; g.fillText('PHILIPPINES', 20, 372);
    g.fillStyle = '#c8b99a'; g.fillRect(20, 386, 60, 2);
    g.fillStyle = 'rgba(29,42,58,.35)';
    for (let i = 0; i < 6; i++) g.fillRect(20, 404 + i * 11, i % 3 === 2 ? 180 : 270, 4);
    // tri-fold creases and a little edge wear
    for (const x of [107, 214]) { g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x, 0, 1, 480); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x + 1, 0, 1, 480); }
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 317, 477);
  });
}

function peanutCurry() {
  // the top of the curry in its bowl: peanut sauce, chicken, a swirl of coconut cream, basil
  return canvasTex(128, 128, (g) => {
    const r = rng(17);
    const gr = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    gr.addColorStop(0, '#f0a848'); gr.addColorStop(1, '#d98232');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(240,120,40,${0.25 + r() * 0.3})`; g.beginPath(); g.arc(r() * 128, r() * 128, 2 + r() * 3, 0, Math.PI * 2); g.fill(); }
    // coconut cream swirl
    g.strokeStyle = 'rgba(255,244,225,.85)'; g.lineWidth = 3;
    g.beginPath(); for (let t = 0; t < 9; t += 0.2) { const rr = 6 + t * 4; g.lineTo(64 + Math.cos(t) * rr, 64 + Math.sin(t) * rr * 0.9); } g.stroke();
    // chicken pieces
    for (let i = 0; i < 11; i++) {
      const x = 22 + r() * 84, y = 22 + r() * 84;
      g.fillStyle = '#f0d3a4'; g.beginPath(); g.ellipse(x, y, 7, 5, r() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(190,110,50,.5)'; g.fillRect(x - 3, y - 1, 6, 2);
    }
    // crushed peanuts, basil and a little chilli
    for (let i = 0; i < 70; i++) { g.fillStyle = r() > 0.5 ? '#c79a5b' : '#e2bd82'; g.fillRect(24 + r() * 80, 24 + r() * 80, 2, 2); }
    for (let i = 0; i < 7; i++) { g.fillStyle = '#2f7d32'; g.beginPath(); g.ellipse(30 + r() * 68, 30 + r() * 68, 5, 2.5, r() * 3, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = '#c8261b'; g.fillRect(30 + r() * 68, 30 + r() * 68, 4, 2); }
  });
}

function brownSugarTea() {
  // brown sugar milk tea: creamy milk tea with thick caramel-brown syrup "tiger stripes" climbing the
  // inside of the cup from a dark syrup layer at the bottom, thinning and fading as they rise
  return canvasTex(256, 256, (g) => {
    const r = rng(41);
    const milk = g.createLinearGradient(0, 0, 0, 256);
    milk.addColorStop(0, '#f1e2c8'); milk.addColorStop(0.6, '#e2c8a2'); milk.addColorStop(1, '#c79a66');
    g.fillStyle = milk; g.fillRect(0, 0, 256, 256);
    // the syrup pooled at the bottom
    const pool = g.createLinearGradient(0, 160, 0, 256);
    pool.addColorStop(0, 'rgba(80,34,10,0)'); pool.addColorStop(0.35, 'rgba(80,34,10,.9)'); pool.addColorStop(1, 'rgba(45,18,5,1)');
    g.fillStyle = pool; g.fillRect(0, 160, 256, 96);
    // tiger stripes: wide wavy streaks that lean as they rise and taper toward the top
    for (let i = 0; i < 11; i++) {
      const x0 = (i / 11) * 256 + r() * 14, top = 20 + r() * 90, lean = (r() - 0.3) * 40;
      for (let pass = 0; pass < 2; pass++) {
        g.beginPath();
        const steps = 24;
        const pts: [number, number, number][] = [];
        for (let k = 0; k <= steps; k++) {
          const t = k / steps, y = 256 - t * (256 - top);
          const x = x0 + lean * t + Math.sin(t * 6 + i) * 6;
          const w = (pass ? 4.5 : 13 + r() * 3) * (1 - t * 0.8);
          pts.push([x, y, w]);
        }
        g.moveTo(pts[0][0] - pts[0][2], pts[0][1]);
        for (const [x, y, w] of pts) g.lineTo(x - w, y);
        for (let k = pts.length - 1; k >= 0; k--) g.lineTo(pts[k][0] + pts[k][2], pts[k][1]);
        g.closePath();
        const grad = g.createLinearGradient(0, 256, 0, top);
        grad.addColorStop(0, pass ? 'rgba(40,16,4,1)' : 'rgba(84,36,10,1)');
        grad.addColorStop(0.65, pass ? 'rgba(60,26,8,.7)' : 'rgba(112,52,18,.8)');
        grad.addColorStop(1, 'rgba(150,80,35,0)');
        g.fillStyle = grad; g.fill();
      }
    }
    // tapioca pearls pressed against the cup in the syrup at the bottom: dark, glossy, with a highlight
    for (let i = 0; i < 26; i++) {
      const x = r() * 256, y = 212 + r() * 40, rad = 9.5 + r() * 2.5;
      g.fillStyle = '#1d0c04'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(120,60,25,.55)'; g.beginPath(); g.arc(x + rad * 0.2, y + rad * 0.25, rad * 0.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,235,210,.75)'; g.beginPath(); g.arc(x - rad * 0.35, y - rad * 0.35, rad * 0.22, 0, Math.PI * 2); g.fill();
    }
    // a few thin drips between the stripes
    for (let i = 0; i < 14; i++) {
      const x = r() * 256, top = 90 + r() * 110;
      g.strokeStyle = `rgba(100,46,16,${0.35 + r() * 0.3})`; g.lineWidth = 1.5 + r() * 1.5;
      g.beginPath(); g.moveTo(x, 256); g.quadraticCurveTo(x + (r() - 0.5) * 16, (256 + top) / 2, x + (r() - 0.5) * 10, top); g.stroke();
    }
  });
}

function haloHaloLayers() {
  // the side of the glass, top to bottom: a thin band of shaved ice with a ragged edge, evaporated
  // milk seeping down in drips, a wavy band of ube, mixed jellies and nata de coco, then sweet beans.
  // The bands wander up and down around the glass instead of meeting in straight lines.
  return canvasTex(256, 128, (g) => {
    const r = rng(29);
    const wob = (x: number, a: number, f: number, ph: number) => a * Math.sin(x * f + ph) + a * 0.5 * Math.sin(x * f * 2.7 + ph * 1.3);
    // beans at the bottom first, then each band painted over the one below it
    g.fillStyle = '#6d3426'; g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 260; i++) { g.fillStyle = r() > 0.5 ? '#5a2a1e' : '#8a4630'; g.beginPath(); g.ellipse(r() * 256, 88 + r() * 40, 3 + r() * 2, 2 + r() * 1.5, r() * 3, 0, Math.PI * 2); g.fill(); }
    const band = (top: (x: number) => number, bottom: (x: number) => number, fill: string) => {
      g.beginPath(); g.moveTo(0, top(0));
      for (let x = 0; x <= 256; x += 4) g.lineTo(x, top(x));
      for (let x = 256; x >= 0; x -= 4) g.lineTo(x, bottom(x));
      g.closePath(); g.fillStyle = fill; g.fill();
    };
    // jellies and nata de coco (a milky band full of coloured cubes)
    const jTop = (x: number) => 50 + wob(x, 4, 0.05, 1), jBot = (x: number) => 90 + wob(x, 5, 0.04, 2.4);
    band(jTop, jBot, '#d6bf98');
    const bits = ['#d9443b', '#3aa856', '#f2c230', '#f6efe0', '#f08a2a', '#f6efe0'];
    for (let i = 0; i < 120; i++) {
      const x = r() * 256, y = jTop(x) + 3 + r() * (jBot(x) - jTop(x) - 6);
      g.fillStyle = bits[i % bits.length]; g.save(); g.translate(x, y); g.rotate((r() - 0.5) * 0.8); g.fillRect(-3, -2.5, 5 + r() * 3, 4 + r() * 2); g.restore();
    }
    // ube halaya, a wavy purple band
    band((x) => 36 + wob(x, 3.5, 0.06, 0.3), (x) => jTop(x) + 2, '#7b4fa8');
    for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(160,120,210,.5)'; g.fillRect(r() * 256, 38 + r() * 12, 4, 2); }
    // milk soaking down from the ice
    const iceBot = (x: number) => 9 + wob(x, 4, 0.07, 0.7) + wob(x, 1.5, 0.31, 2) + (r() - 0.5) * 3;
    const edge: number[] = []; for (let x = 0; x <= 256; x += 4) edge.push(iceBot(x));
    band((x) => 4, (x) => edge[Math.round(x / 4)] + 4 + wob(x, 2, 0.2, 1), 'rgba(232,214,184,.75)');
    for (let i = 0; i < 18; i++) {
      const x = r() * 256, y0 = edge[Math.round(x / 4)] + 5, len = 6 + r() * 22;
      g.strokeStyle = 'rgba(240,228,206,.8)'; g.lineWidth = 2 + r() * 2; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (r() - 0.5) * 3, y0 + len); g.stroke();
    }
    // the shaved ice: a thin, ragged, glittering band at the top
    band(() => 0, (x) => edge[Math.round(x / 4)], '#f7f5f0');
    for (let i = 0; i < 220; i++) { const x = r() * 256; const yMax = edge[Math.round(x / 4)]; g.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.5})`; g.fillRect(x, r() * yMax, 2, 2); }
    for (let i = 0; i < 60; i++) { const x = r() * 256; g.fillStyle = 'rgba(210,220,230,.6)'; g.fillRect(x, edge[Math.round(x / 4)] - 2 + r() * 3, 2, 2); }
  });
}

function filmLid() {
  return canvasTex(64, 64, (g) => {
    g.fillStyle = '#f4efe6'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#3540c4'; g.beginPath(); g.arc(32, 32, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f4efe6'; g.font = 'bold 11px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('BOBA', 32, 36);
  });
}

function steamTex() {
  return canvasTex(32, 32, (g) => {
    const gr = g.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  });
}

function trayLiner() {
  // the paper liner on the meal tray: off-white with a fine dotted border
  return canvasTex(256, 180, (g) => {
    g.fillStyle = '#ece7dc'; g.fillRect(0, 0, 256, 180);
    const r = rng(3);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,110,90,${r() * 0.05})`; g.fillRect(r() * 256, r() * 180, 2, 2); }
    g.strokeStyle = '#3540c4'; g.lineWidth = 2; g.setLineDash([4, 5]);
    g.strokeRect(8, 8, 240, 164);
  });
}

function riceGrain() {
  return canvasTex(128, 32, (g) => {
    g.fillStyle = '#f4f1e8'; g.fillRect(0, 0, 128, 32);
    const r = rng(19);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() > 0.5 ? '#ffffff' : '#e2ddd0';
      g.save(); g.translate(r() * 128, r() * 32); g.rotate(r() * 3); g.fillRect(-2, -0.8, 4, 1.6); g.restore();
    }
  });
}

function shavedIce() {
  return canvasTex(128, 32, (g) => {
    g.fillStyle = '#f2f0ec'; g.fillRect(0, 0, 128, 32);
    const r = rng(23);
    for (let i = 0; i < 300; i++) { g.fillStyle = r() > 0.4 ? '#ffffff' : '#dedad4'; g.fillRect(r() * 128, r() * 32, 2, 2); }
    // a drizzle of evaporated milk with a touch of ube
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(160,110,190,.35)'; g.fillRect(r() * 128, 18 + r() * 14, 5, 2); }
  });
}

function napkinTex() {
  return canvasTex(64, 64, (g) => {
    g.fillStyle = '#f5f3ee'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(150,140,120,.35)'; g.lineWidth = 1;
    for (let x = 6; x < 64; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 6, 64); g.stroke(); }
  });
}

// ---------------------------------------------------------------- backpack helpers
/** A front-view panel outline: square bottom corners (lightly rounded), round top corners. Origin at bottom centre. */
function tombstone(w: number, h: number, r: number) {
  const s = new THREE.Shape(), rb = 0.015, x0 = -w / 2, x1 = w / 2;
  s.moveTo(x0 + rb, 0); s.lineTo(x1 - rb, 0); s.quadraticCurveTo(x1, 0, x1, rb);
  s.lineTo(x1, h - r); s.quadraticCurveTo(x1, h, x1 - r, h);
  s.lineTo(x0 + r, h); s.quadraticCurveTo(x0, h, x0, h - r);
  s.lineTo(x0, rb); s.quadraticCurveTo(x0, 0, x0 + rb, 0);
  return s;
}
/** Extrude a panel outline into a soft, padded slab centred on z = 0 (total depth = depth + 2 * bevel). */
function pillow(shape: THREE.Shape, depth: number, bevel: number, bevelSize: number) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize, bevelSegments: 5, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return g;
}
/** Points along an outline, pushed outward by `offset`, keeping only those above yMin. */
function outline(shape: THREE.Shape, n: number, offset: number, yMin: number) {
  const pts = shape.getSpacedPoints(n);
  pts.pop();
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
    const t = new THREE.Vector2().subVectors(b, a).normalize();
    const p = pts[i].clone().add(new THREE.Vector2(t.y, -t.x).multiplyScalar(offset));
    if (p.y >= yMin) out.push(p);
  }
  return out;
}
/** Bake every mesh under `root` into root's space, then move each vertex with `fn` (in root space). */
function sculpt(root: THREE.Object3D, fn: (v: THREE.Vector3) => void) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const g = m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld));
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); fn(v); pos.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    m.geometry.dispose();
    m.geometry = g;
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    root.add(m);
  }
}
function tube(points: THREE.Vector3[], radius: number, closed: boolean) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), points.length * 2, radius, 5, closed);
}
function patchTex() {
  return canvasTex(64, 48, (g) => {
    g.fillStyle = '#8a5a34'; g.fillRect(0, 0, 64, 48);
    const r = rng(13);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(40,20,5,${r() * 0.15})`; g.fillRect(r() * 64, r() * 48, 2, 2); }
    g.strokeStyle = 'rgba(240,215,170,.8)'; g.lineWidth = 1.5; g.setLineDash([3, 3]);
    g.strokeRect(5, 5, 54, 38);
  });
}
function meshTex() {
  return canvasTex(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = '#2a2c30'; g.lineWidth = 2.2;
    for (let i = -64; i < 128; i += 6) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
      g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke();
    }
  });
}
function ribTex() {
  return canvasTex(64, 8, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 8);
    g.fillStyle = '#9a9a9a';
    for (let x = 0; x < 64; x += 4) g.fillRect(x, 0, 2, 8);
  });
}

export function buildOffDuty(mats: MatLib, frames: Map<string, THREE.Matrix4>): OffDutyBuild {
  const group = new THREE.Group();
  group.name = 'offDuty';
  const meshes = new Map<OffDutyId, THREE.Object3D>();

  // ------------------------------------------------ the pocket of 9B: sketchbook and guidebook
  const pocket = new THREE.Group();
  pocket.applyMatrix4(frames.get('9B')!);
  group.add(pocket);
  const slope = Math.atan2(shellRearZ(0.66) - shellRearZ(0.5), 0.16);
  const place = (o: THREE.Object3D, x: number, yc: number, back: number, thick: number, roll = 0) => {
    o.position.set(x, yc, pocketZ(x, yc) + back + thick / 2);
    o.rotation.set(slope, 0, roll);
  };
  {
    // a wire-bound sketchbook: kraft cover, cream page block, wire coils over the top edge, elastic band
    const w = 0.17, h = 0.23, t = 0.012;
    const sb = new THREE.Group();
    const paper = std('#efe9dc', 0.95), back = std('#8a6440', 0.8);
    const cover = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, map: sketchbookCover() });
    // two covers with the page block between them, a little inset so the paper edges show
    const ct = 0.0016;
    const book = new THREE.Mesh(new THREE.BoxGeometry(w, h, ct), [back, back, back, back, cover, back]);
    book.position.z = t / 2 - ct / 2;
    const backBoard = new THREE.Mesh(new THREE.BoxGeometry(w, h, ct), back);
    backBoard.position.z = -t / 2 + ct / 2;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.005, h - 0.006, t - 2 * ct), paper);
    pages.position.set(-0.0015, -0.002, 0);
    const wire = std('#b4b7bd', 0.3, { metalness: 0.8 });
    const coilGeo = new THREE.TorusGeometry(0.0072, 0.0011, 5, 10);
    for (let x = -w / 2 + 0.01; x <= w / 2 - 0.008; x += 0.0095) {
      const c = new THREE.Mesh(coilGeo, wire);
      c.rotation.y = Math.PI / 2; c.position.set(x, h / 2 - 0.003, 0);
      sb.add(c);
    }
    const elastic = new THREE.Mesh(new THREE.BoxGeometry(0.008, h + 0.002, t + 0.003), std('#1e1f23', 0.6));
    elastic.position.set(w / 2 - 0.022, 0, 0);
    sb.add(book, backBoard, pages, elastic);
    sb.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    place(sb, -0.025, POCKET.y1 + 0.11 - h / 2, 0.001, t, 0.03);
    sb.name = 'item:sketchbook';
    pocket.add(sb);
    meshes.set('sketchbook', sb);
  }
  {
    // a travel guide: rounded yellow spine, a ribbon bookmark and sticky tabs marking pages
    const w = 0.105, h = 0.16, t = 0.014;
    const gb = new THREE.Group();
    const paper = std('#f1ece0', 0.95), spineMat = std('#f4c430', 0.7);
    const cover = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, map: guidebookCover() });
    const book = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [paper, spineMat, paper, paper, cover, spineMat]);
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(t / 2, t / 2, h, 10, 1, false, Math.PI, Math.PI), spineMat);
    spine.position.set(-w / 2, 0, 0);
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.05, 0.0008), std('#c0392b', 0.6));
    ribbon.position.set(-0.02, h / 2 + 0.012, 0.001); ribbon.rotation.z = 0.12;
    gb.add(book, spine, ribbon);
    [['#e74c3c', 0.012], ['#3d7fd9', 0.03], ['#2ecc71', 0.044]].forEach(([c, x], i) => {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.014, 0.0006), std(c as string, 0.6));
      tab.position.set(x as number, h / 2 + 0.004, -t / 2 + 0.003 + i * 0.003);
      gb.add(tab);
    });
    gb.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    place(gb, -0.112, POCKET.y1 + 0.075 - h / 2, 0.0135, t, -0.04);
    gb.name = 'item:guidebook';
    pocket.add(gb);
    meshes.set('guidebook', gb);
  }

  // ------------------------------------------------ 10B's tray table, deployed
  // mirror of ours across the seat pair: it folds out of the same centre console
  const T = { x0: LEFT_PAIR.consoleX + CONSOLE_W / 2 - 0.01, x1: LEFT_PAIR.b + 0.175, z0: -0.55, z1: -0.29, t: 0.017 };
  const tw = T.x1 - T.x0, td = T.z1 - T.z0, xm = (T.x0 + T.x1) / 2, zm = (T.z0 + T.z1) / 2;
  const tray = new THREE.Group();
  tray.position.set(xm, TRAY_TOP - T.t, zm);
  group.add(tray);
  {
    const R = 0.034;
    for (const s of [-1, 1]) {
      const hw = tw / 2 - 0.001;
      const shape = s < 0 ? planRect(-hw, -td / 2, 0, td / 2, [R, 0.003, 0.003, R]) : planRect(0, -td / 2, hw, td / 2, [0.003, R, R, 0.003]);
      const g = extrudePlan(shape, T.t, 0.004, 2, 8);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.2, uv.getY(i) * 3.2);
      const m = new THREE.Mesh(g, mats.trayTop);
      m.position.x = s * 0.001;
      m.castShadow = true; m.receiveShadow = true;
      tray.add(m);
    }
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, td - 0.012), mats.black);
    seam.position.set(0, T.t - 0.0005, 0);
    tray.add(seam);
    const slotX = LEFT_PAIR.consoleX + 0.052 - xm;
    const arm = new THREE.Mesh(rbox(0.012, 0.06, 0.12, 0.004, 2), mats.champagne);
    arm.position.set(slotX, -0.022, -0.02);
    const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 14).rotateX(Math.PI / 2), mats.champagne);
    knuckle.position.set(slotX + 0.004, 0.003, -0.02);
    const bracket = new THREE.Mesh(rbox(0.05, 0.006, 0.14, 0.002, 1), mats.frameDark);
    bracket.position.set(-tw / 2 + 0.03, -0.0015, -0.02);
    for (const m of [arm, knuckle, bracket]) { m.castShadow = true; m.receiveShadow = true; tray.add(m); }
  }

  // ------------------------------------------------ the meal: chicken peanut curry, halo-halo and a brown sugar boba
  const top = TRAY_TOP;
  const meal = new THREE.Group();
  meal.position.set(xm - 0.045, top, zm + 0.005);
  meal.rotation.y = -0.05;
  group.add(meal);
  const ceramic = std('#eeeae2', 0.35);
  // where the curry bowl sits on the serving tray (the steam rises from here)
  const BX = -0.02, BZ = 0.035;
  {
    const shade = (o: THREE.Object3D) => o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // serving tray with a raised lip and a paper liner
    const serving = new THREE.Group();
    const trayMat = std('#34363c', 0.5);
    const floor = new THREE.Mesh(rbox(0.3, 0.006, 0.215, 0.012, 2), trayMat);
    floor.position.y = 0.003;
    serving.add(floor);
    for (const [w, d, x, z] of [[0.3, 0.006, 0, -0.1045], [0.3, 0.006, 0, 0.1045], [0.006, 0.215, -0.147, 0], [0.006, 0.215, 0.147, 0]]) {
      const lip = new THREE.Mesh(rbox(w, 0.012, d, 0.002, 1), trayMat);
      lip.position.set(x, 0.009, z);
      serving.add(lip);
    }
    const liner = new THREE.Mesh(new THREE.PlaneGeometry(0.284, 0.199), new THREE.MeshStandardMaterial({ map: trayLiner(), roughness: 0.95 }));
    liner.rotation.x = -Math.PI / 2; liner.position.y = 0.0062;
    serving.add(liner);
    shade(serving);
    meal.add(serving);
    const Y = 0.0065; // the liner's top: everything sits on it

    // a round bowl of chicken peanut curry, with a blue band on the rim, a dome of jasmine rice and a spoon
    const bowl = new THREE.Group();
    bowl.position.set(BX, Y - 0.012, BZ);
    const bowlPts = [[0, 0.012], [0.04, 0.012], [0.043, 0.0135], [0.045, 0.016], [0.058, 0.028], [0.066, 0.035], [0.07, 0.038], [0.0705, 0.0395], [0.069, 0.04], [0.065, 0.037], [0.054, 0.027], [0.044, 0.02], [0, 0.0185]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const dish = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 36), ceramic);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0675, 0.0012, 5, 48), std('#2f4fa8', 0.35));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.0372;
    const curry = new THREE.Mesh(new THREE.CircleGeometry(0.06, 36), new THREE.MeshStandardMaterial({ map: peanutCurry(), roughness: 0.3 }));
    curry.rotation.x = -Math.PI / 2; curry.position.y = 0.031;
    bowl.add(dish, rim, curry);
    // chicken pieces and peanuts breaking the surface
    const cr = rng(11);
    for (let i = 0; i < 9; i++) {
      const a = cr() * Math.PI * 2, r = 0.012 + cr() * 0.038;
      const ch = new THREE.Mesh(rbox(0.014 + cr() * 0.006, 0.008, 0.01 + cr() * 0.005, 0.003, 2), std('#e9c48e', 0.6));
      ch.position.set(Math.cos(a) * r, 0.032, Math.sin(a) * r); ch.rotation.set(cr() * 0.4, cr() * 3, cr() * 0.4);
      bowl.add(ch);
    }
    for (let i = 0; i < 14; i++) {
      const a = cr() * Math.PI * 2, r = cr() * 0.05;
      const pn = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 5, 4), std('#c99a5a', 0.6));
      pn.position.set(Math.cos(a) * r, 0.0335, Math.sin(a) * r);
      bowl.add(pn);
    }
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.028, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: riceGrain(), roughness: 0.9 }));
    rice.scale.set(1, 0.75, 1); rice.position.set(0.02, 0.029, -0.022);
    // two basil leaves and a slice of red chilli
    for (const [x, z, a] of [[-0.025, 0.015, 0.5], [-0.016, 0.024, 2.1]]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6).scale(1.7, 0.2, 0.75), std('#2f7d32', 0.5));
      leaf.rotation.y = a; leaf.position.set(x, 0.033, z);
      bowl.add(leaf);
    }
    const chilli = new THREE.Mesh(new THREE.TorusGeometry(0.0035, 0.0012, 5, 10), std('#c8261b', 0.5));
    chilli.rotation.x = Math.PI / 2; chilli.position.set(-0.03, 0.0335, -0.012);
    // a ceramic soup spoon resting on the rim
    const spoon = new THREE.Group();
    const sBowl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.5, 1.35), ceramic);
    sBowl.position.set(0, 0.008, 0);
    const sHandle = new THREE.Mesh(rbox(0.01, 0.004, 0.06, 0.002, 1), ceramic);
    sHandle.position.set(0, 0.012, 0.042); sHandle.rotation.x = -0.25;
    spoon.add(sBowl, sHandle);
    spoon.position.set(0.032, 0.03, 0.022); spoon.rotation.y = -0.6;
    bowl.add(rice, chilli, spoon);
    shade(bowl);

    // halo-halo in a footed glass: layers, shaved ice, a scoop of ube, leche flan, a long spoon
    const dessert = new THREE.Group();
    dessert.position.set(-0.11, Y, -0.05);
    const GH = 0.068, GR = 0.03;
    const glassMat = new THREE.MeshStandardMaterial({ color: '#eef4f7', roughness: 0.06, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(GR * 0.7, GR * 0.85, 0.006, 22), std('#e3ecef', 0.1, { transparent: true, opacity: 0.55 }));
    foot.position.y = 0.003;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(GR, GR * 0.82, GH, 22, 1, true), glassMat);
    glass.position.y = GH / 2 + 0.004;
    const lipRing = new THREE.Mesh(new THREE.TorusGeometry(GR, 0.0012, 5, 28), glassMat);
    lipRing.rotation.x = Math.PI / 2; lipRing.position.y = GH + 0.004;
    const fill = new THREE.Mesh(new THREE.CylinderGeometry(GR - 0.002, GR * 0.82 - 0.002, GH - 0.008, 22),
      [new THREE.MeshStandardMaterial({ map: haloHaloLayers(), roughness: 0.8 }), std('#f7f5f0', 0.9), std('#6d3426', 0.8)]);
    fill.position.y = (GH - 0.008) / 2 + 0.006;
    const ice = new THREE.Mesh(new THREE.SphereGeometry(GR + 0.002, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ map: shavedIce(), roughness: 0.95 }));
    // a lumpy, uneven mound rather than a smooth dome: nudge each vertex up or down a little
    {
      const pos = ice.geometry.attributes.position, ir = rng(77), seen = new Map<string, number>();
      for (let i = 0; i < pos.count; i++) {
        const k = `${pos.getX(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
        if (!seen.has(k)) seen.set(k, pos.getY(i) > 0.0005 ? 0.72 + ir() * 0.55 : 1);
        pos.setY(i, pos.getY(i) * seen.get(k)!);
      }
      ice.geometry.computeVertexNormals();
    }
    ice.scale.set(1, 0.38, 1); ice.position.y = GH + 0.002;
    const ube = new THREE.Mesh(new THREE.IcosahedronGeometry(0.016, 2), std('#7b4fa8', 0.8));
    ube.scale.set(1, 0.85, 1); ube.position.set(-0.009, GH + 0.015, -0.007);
    const flan = new THREE.Mesh(rbox(0.022, 0.009, 0.015, 0.002, 1), std('#f2c14e', 0.35));
    flan.position.set(0.014, GH + 0.010, -0.008); flan.rotation.set(0.2, 0.4, -0.25);
    const caramel = new THREE.Mesh(rbox(0.022, 0.002, 0.015, 0.001, 1), std('#a0581c', 0.3));
    caramel.position.set(0.0143, GH + 0.0152, -0.0078); caramel.rotation.copy(flan.rotation);
    const jelly: THREE.Mesh[] = [];
    // a loose, lopsided scatter: most of it spilled toward the front-left, a couple of strays elsewhere,
    // in mixed sizes (nata de coco strips, jelly cubes), half sunk into the ice
    const jr = rng(4242);
    const iceTop = (x: number, z: number) => GH + 0.002 + 0.38 * Math.sqrt(Math.max(0, (GR + 0.002) ** 2 - x * x - z * z));
    const jellyBits: [string, number, number, number, number, number, number][] = [
      // colour, x, z, w, h, d, extra lift (pieces resting on others)
      ['#d9443b', -0.004, 0.016, 0.0065, 0.006, 0.0055, 0],
      ['#3aa856', 0.003, 0.019, 0.005, 0.0045, 0.005, 0],
      ['#f4efe2', -0.001, 0.015, 0.009, 0.0035, 0.0045, 0.005],
      ['#f2c230', -0.011, 0.02, 0.0045, 0.004, 0.0045, 0],
      ['#d9443b', 0.008, 0.013, 0.004, 0.0035, 0.0035, 0.002],
      ['#3aa856', -0.002, 0.022, 0.0045, 0.004, 0.004, 0.003],
      ['#f4efe2', -0.017, 0.012, 0.007, 0.003, 0.004, 0],
      ['#f2c230', 0.022, 0.006, 0.004, 0.004, 0.004, 0],
      ['#3aa856', -0.024, -0.009, 0.004, 0.0035, 0.004, 0],
    ];
    for (const [c, x, z, w, h, d, lift] of jellyBits) {
      const j = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(c, 0.3, { transparent: true, opacity: c === '#f4efe2' ? 0.92 : 0.85 }));
      j.position.set(x, iceTop(x, z) - h * 0.25 + lift, z);
      j.rotation.set((jr() - 0.5) * 1.4, jr() * Math.PI, (jr() - 0.5) * 1.4);
      jelly.push(j);
    }
    const lspoon = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.12, 8), mats.frame);
    lspoon.position.set(0.016, GH + 0.012, 0.012); lspoon.rotation.set(0.25, 0, -0.42);
    dessert.add(foot, glass, lipRing, fill, ice, ube, flan, caramel, ...jelly, lspoon);
    shade(dessert);

    // a cup of fresh fruit with its foil lid peeled back and a pick: pineapple, melon, watermelon, grapes
    const fruit = new THREE.Group();
    fruit.position.set(0.045, Y, -0.06);
    const FH = 0.04, FR = 0.028;
    const fcup = new THREE.Mesh(new THREE.CylinderGeometry(FR, FR * 0.8, FH, 22, 1, true),
      new THREE.MeshStandardMaterial({ color: '#eef4f7', roughness: 0.08, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    fcup.position.y = FH / 2;
    const fRim = new THREE.Mesh(new THREE.TorusGeometry(FR + 0.001, 0.0016, 5, 28), std('#e9eef1', 0.2));
    fRim.rotation.x = Math.PI / 2; fRim.position.y = FH;
    const foil = new THREE.Mesh(new THREE.CircleGeometry(FR * 0.8, 18, 0, Math.PI), std('#eceff2', 0.35, { metalness: 0.4, side: THREE.DoubleSide }));
    // peeled back from the rim and folded outward, hanging over the edge, clear of the heaped fruit
    const FOIL_AT = 0.3; // where on the rim it's hinged (radians around the cup, away from the curry bowl)
    foil.rotation.order = 'YXZ'; foil.rotation.set(1.95, FOIL_AT, 0);
    foil.position.set(Math.sin(FOIL_AT) * (FR + 0.001), FH + 0.002, Math.cos(FOIL_AT) * (FR + 0.001));
    fruit.add(fcup, fRim, foil);
    const fr = rng(7);
    // fewer, chunkier pieces heaped over the rim: pineapple and melon chunks, watermelon, an orange
    // segment and a couple of grapes, with the top layer sitting on the ones below
    const chunk = (w: number, h: number, d: number) => rbox(w, h, d, 0.0025, 1);
    const pieces: [THREE.BufferGeometry, string, number, number, number][] = [
      // geometry, colour, x, y above the rim, z
      [chunk(0.019, 0.015, 0.017), '#f6d04d', -0.011, -0.004, -0.008],   // pineapple
      [chunk(0.018, 0.015, 0.018), '#9fd36b', 0.01, -0.004, -0.011],     // honeydew
      [chunk(0.02, 0.016, 0.016), '#ef5a5a', 0.012, -0.004, 0.01],       // watermelon
      [chunk(0.017, 0.014, 0.017), '#f3a14a', -0.012, -0.004, 0.011],    // cantaloupe
      [chunk(0.018, 0.015, 0.016), '#f6d04d', 0.0, 0.008, 0.0],          // pineapple, on top
      [chunk(0.017, 0.014, 0.016), '#a6d86e', -0.006, 0.011, -0.006],    // honeydew, on top
      [new THREE.SphereGeometry(0.011, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1.5), '#f39a2e', 0.008, 0.008, 0.002], // orange segment
      [new THREE.SphereGeometry(0.0085, 12, 10).scale(1, 1.15, 1), '#7d3f9a', 0.016, 0.004, -0.002], // grapes
      [new THREE.SphereGeometry(0.0085, 12, 10).scale(1, 1.15, 1), '#6b3586', -0.016, 0.003, 0.0],
    ];
    for (const [geo, c, x, y, z] of pieces) {
      const m = new THREE.Mesh(geo, std(c, c.startsWith('#7') || c.startsWith('#6b') ? 0.25 : 0.45));
      m.position.set(x, FH + y, z);
      m.rotation.set((fr() - 0.5) * 0.9, fr() * 3, (fr() - 0.5) * 0.9);
      fruit.add(m);
    }
    const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0008, 0.05, 6), std('#e8d9b5', 0.7));
    pick.position.set(0.006, FH + 0.026, 0.004); pick.rotation.set(0.2, 0, 0.35);
    fruit.add(pick);
    shade(fruit);

    // cutlery rolled in a napkin, running front to back, with a paper band; fork tines and a knife tip peek out
    const roll = new THREE.Group();
    roll.position.set(0.115, Y + 0.013, 0.005);
    const napkin = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.13, 16), new THREE.MeshStandardMaterial({ map: napkinTex(), roughness: 0.95 }));
    napkin.rotation.x = Math.PI / 2;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.0015, 0.014, 0.13), std('#f5f3ee', 0.95));
    flap.position.set(0.011, 0.006, 0); flap.rotation.z = 0.6;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.022, 16), std('#3540c4', 0.6));
    band.rotation.x = Math.PI / 2;
    const steel = mats.frame;
    const neck = new THREE.Mesh(rbox(0.009, 0.0025, 0.016, 0.001, 1), steel);
    neck.position.set(0.003, 0.001, -0.072);
    roll.add(napkin, flap, band, neck);
    for (let i = 0; i < 4; i++) {
      const tine = new THREE.Mesh(new THREE.BoxGeometry(0.0013, 0.0018, 0.016), steel);
      tine.position.set(-0.0006 + i * 0.0025, 0.001, -0.087);
      roll.add(tine);
    }
    const knife = new THREE.Mesh(rbox(0.007, 0.0018, 0.022, 0.0009, 1), steel);
    knife.position.set(-0.003, -0.002, 0.075);
    roll.add(knife);
    shade(roll);

    // sachets of sugar and chilli flakes
    const sachets = new THREE.Group();
    sachets.position.set(0.085, Y + 0.0015, 0.075);
    for (const [c, x, a] of [['#f3efe6', 0, 0.2], ['#c8261b', 0.006, -0.3]]) {
      const sc = new THREE.Mesh(rbox(0.022, 0.003, 0.038, 0.001, 1), std(c as string, 0.7));
      sc.position.set(x as number, (x as number) * 0.5, 0); sc.rotation.y = a as number;
      sachets.add(sc);
    }
    shade(sachets);

    meal.add(bowl, dessert, fruit, roll, sachets);
  }
  // hitbox for the meal is the serving tray (added in World)
  meshes.set('meal', meal);

  // steam over the curry
  const steamMat = new THREE.SpriteMaterial({ map: steamTex(), color: '#ffffff', transparent: true, opacity: 0, depthWrite: false });
  const steam: { s: THREE.Sprite; phase: number; dx: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Sprite(steamMat.clone());
    s.position.set(BX, 0.06, BZ);
    meal.add(s);
    steam.push({ s, phase: i / 5, dx: (i % 2 ? 1 : -1) * (0.006 + i * 0.003) });
  }

  // boba: a clear cup of milk tea with pearls, sealed film and a wide straw
  const boba = new THREE.Group();
  boba.position.set(xm + 0.15, top, zm - 0.03);
  group.add(boba);
  const CUP_H = 0.14, R_TOP = 0.045, R_BOT = 0.036;
  const rAt = (y: number) => R_BOT + (R_TOP - R_BOT) * (y / CUP_H);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(R_TOP, R_BOT, CUP_H, 24, 1, true),
    new THREE.MeshStandardMaterial({ color: '#eef4f7', roughness: 0.08, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
  cup.position.y = CUP_H / 2;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(R_BOT, R_BOT, 0.003, 24), std('#dfe6ea', 0.2, { transparent: true, opacity: 0.6 }));
  base.position.y = 0.0015;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(R_TOP + 0.002, R_TOP + 0.002, 0.003, 24),
    [std('#e8e2d8', 0.4), new THREE.MeshStandardMaterial({ map: filmLid(), roughness: 0.4 }), std('#e8e2d8', 0.4)]);
  lid.position.y = CUP_H + 0.0015;
  // the tea itself (its height follows the sips)
  const FULL = 0.115;
  const teaMat = new THREE.MeshStandardMaterial({ map: brownSugarTea(), roughness: 0.3, transparent: true, opacity: 0.95, depthWrite: false });
  const tea = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24), teaMat);
  const setTea = (level: number) => {
    const h = FULL * level;
    tea.geometry.dispose();
    tea.geometry = new THREE.CylinderGeometry(rAt(h) - 0.002, R_BOT - 0.002, h, 24);
    tea.position.y = 0.003 + h / 2;
  };
  let level = 1;
  setTea(level);
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.22, 12), std('#3540c4', 0.35));
  straw.position.set(0.008, 0.12, 0.004); straw.rotation.set(0.08, 0, -0.12);
  // the sealed rim, two moulded ribs near the base and a straw wrapper left on the tray
  const cupEdge = std('#f1f5f7', 0.15, { transparent: true, opacity: 0.55 });
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(R_TOP + 0.0015, 0.0022, 6, 36), cupEdge);
  rimRing.rotation.x = Math.PI / 2; rimRing.position.y = CUP_H;
  const ribs: THREE.Mesh[] = [];
  for (const y of [0.012, 0.02]) {
    const rb = new THREE.Mesh(new THREE.TorusGeometry(rAt(y) + 0.0004, 0.0008, 4, 36), cupEdge);
    rb.rotation.x = Math.PI / 2; rb.position.y = y;
    ribs.push(rb);
  }
  const strawTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.004, 12, 1, true), std('#2a33a0', 0.35, { side: THREE.DoubleSide }));
  strawTip.position.set(0.0212, 0.229, 0.0128); strawTip.rotation.copy(straw.rotation);
  const wrapper = new THREE.Group();
  wrapper.position.set(-0.01, 0.003, 0.075); wrapper.rotation.y = 0.9;
  const wr = rng(31);
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.014, 8), std('#f3f1ec', 0.85));
    seg.rotation.set(Math.PI / 2 + (wr() - 0.5) * 0.5, (wr() - 0.5) * 0.6, 0);
    seg.position.set((wr() - 0.5) * 0.004, 0.0015 + wr() * 0.002, i * 0.011 - 0.022);
    seg.scale.set(1, 1, 0.55 + wr() * 0.4);
    wrapper.add(seg);
  }
  boba.add(cup, base, lid, tea, straw, rimRing, ...ribs, strawTip, wrapper);
  for (const m of [base, lid, straw, rimRing, strawTip]) { m.castShadow = true; m.receiveShadow = true; }
  wrapper.traverse((o) => { o.castShadow = true; o.receiveShadow = true; });
  // pearls
  const pearlMat = std('#24120a', 0.15, { emissive: '#1a0a03', emissiveIntensity: 0.2 });
  const pearlGeo = new THREE.SphereGeometry(0.0066, 10, 8);
  const pearls: { m: THREE.Mesh; a: number; r: number; y: number; sp: number; wall?: boolean }[] = [];
  const pr = rng(41);
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(pearlGeo, pearlMat);
    const y = 0.01 + (i < 14 ? pr() * 0.014 : 0.014 + pr() * 0.02);
    pearls.push({ m, a: pr() * Math.PI * 2, r: (R_BOT - 0.01) * Math.sqrt(pr()), y, sp: 0.06 + pr() * 0.08 });
    pr();
    boba.add(m);
  }
  // a few bigger, glossier pearls pressed against the cup wall, in front of the tea, so they show
  // (a few have floated up into the creamy tea, where they stand out; they draw after the tea so it can't veil them)
  const wallMat = std('#1c0d06', 0.08, { emissive: '#2a1206', emissiveIntensity: 0.25, transparent: true, opacity: 1 });
  const wallGeo = new THREE.SphereGeometry(0.0074, 14, 10);
  for (const [a, y] of [[0.3, 0.012], [1.2, 0.034], [2.0, 0.016], [2.9, 0.052], [3.7, 0.024], [4.6, 0.041], [5.5, 0.063], [0.8, 0.047]]) {
    const m = new THREE.Mesh(wallGeo, wallMat);
    m.renderOrder = 2;
    pearls.push({ m, a, r: 0, y, sp: 0.03 + pr() * 0.03, wall: true });
    pr();
    boba.add(m);
  }
  meshes.set('boba', boba);
  // a sip: one pearl rides up the straw
  const rider = new THREE.Mesh(pearlGeo, pearlMat);
  rider.visible = false;
  boba.add(rider);
  let sipT = -1;
  const strawDir = new THREE.Vector3(0, 1, 0).applyEuler(straw.rotation);
  const strawBottom = straw.position.clone().addScaledVector(strawDir, -0.11);

  // ------------------------------------------------ the carry-on: a black canvas backpack on 10B's empty seat
  // (its footwell is hidden under the tray). It stands on the cushion turned a little away from facing us
  // square-on, its back toward the aisle armrest, leaning with the seat back. Sized and placed so its far
  // corner clears the seat back and its front pocket clears 10B's tray (back edge z -0.29 at y 0.64+),
  // with the water bottle standing beside it. The laptop lands in front of it when our tray is stowed
  // (trayMotion: local z about -0.53..-0.31, y 0.4765).
  const seat10B = new THREE.Group();
  seat10B.applyMatrix4(frames.get('10B')!);
  group.add(seat10B);
  // the bottle (r 0.033) is propped on the cushion beside the pack, tipped back ~30 degrees so its
  // shoulder rests on the seat back (~2 mm) and its side nearly touches the pack's front pocket;
  // found by a clearance search, with y set so the low edge of its base sits on the cushion
  const BOTTLE = { x: -0.104, y: 0.4778, z: -0.16, back: 0.52, side: -0.18 };
  const carry = new THREE.Group(); // the backpack and the bottle, in 10B's seat frame (the hitbox's parent)
  seat10B.add(carry);
  const lean = new THREE.Group();
  // facing 10A, slightly angled, leaned back against the seat back. Pose found by a clearance search
  // against the raycast seat surfaces (cushion top ~0.467-0.476, back cushion front z -0.058 below
  // y 0.52 curving back to +0.02 at y 0.88): >= 1.7 mm off the seat, and everything at tray height
  // stays ~1.6 cm behind the 10B tray's back edge
  lean.position.set(0.06, 0.4829, -0.184);
  lean.rotation.x = 0.18;
  carry.add(lean);
  const bag = new THREE.Group();
  bag.rotation.y = 1.5;
  lean.add(bag);
  {
    const W = 0.225, H = 0.37, D = 0.13, BT = 0.02, BS = 0.018;
    const canvas = std('#303237', 0.92, { map: tex.fabric() });
    const dark = std('#18191c', 0.8);
    const webbing = std('#222326', 0.75);
    const shade = (o: THREE.Object3D) => o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // the body: a soft, round-topped panel shape with bevelled (padded) edges
    const body = new THREE.Mesh(pillow(tombstone(W - 2 * BS, H - 2 * BS, 0.085), D - 2 * BT, BT, BS), canvas);
    body.position.set(0, BS, 0);
    // a darker base panel
    const base = new THREE.Mesh(rbox(W + 0.002, 0.055, D + 0.002, 0.022, 3), dark);
    base.position.y = 0.028;
    // piping around the front panel
    const frontZ = -D / 2;
    const piping = tube(outline(tombstone(W - 2 * BS, H - 2 * BS, 0.085), 120, 0, -1).map((p) => new THREE.Vector3(p.x, p.y + BS, frontZ)), 0.0032, true);
    const pipeMesh = new THREE.Mesh(piping, dark);
    // the main zip runs over the top, on the bevel just behind the front panel
    const mainZip = tube(outline(tombstone(W - 2 * BS, H - 2 * BS, 0.085), 80, BS * 0.75, H * 0.42).map((p) => new THREE.Vector3(p.x, p.y + BS, frontZ + 0.012)), 0.0026, false);
    const zipMesh = new THREE.Mesh(mainZip, dark);
    // a big front pocket with its own piping and zip along the top
    const pocketShape = tombstone(W - 0.08, 0.18, 0.04);
    const pocketD = 0.026;
    const fPocket = new THREE.Mesh(pillow(pocketShape, pocketD - 0.016, 0.008, 0.01), canvas);
    fPocket.position.set(0, 0.055, frontZ - pocketD / 2);
    const pPipe = new THREE.Mesh(tube(outline(pocketShape, 90, 0, -1).map((p) => new THREE.Vector3(p.x, p.y + 0.055, frontZ - pocketD)), 0.0026, true), dark);
    const pZip = new THREE.Mesh(tube(outline(pocketShape, 60, -0.012, 0.12).map((p) => new THREE.Vector3(p.x, p.y + 0.055, frontZ - pocketD - 0.0015)), 0.002, false), dark);
    // a plain stitched leather patch
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.045, 0.032), new THREE.MeshStandardMaterial({ map: patchTex(), roughness: 0.6 }));
    patch.position.set(0, 0.13, frontZ - pocketD - 0.0025); patch.rotation.y = Math.PI;
    // zipper pulls with little cord loops
    const metal = std('#b9bcc2', 0.3, { metalness: 0.7 });
    const pulls = new THREE.Group();
    for (const [x, y, z] of [[0.07, 0.205, frontZ - pocketD - 0.006], [-0.05, H - 0.012, frontZ + 0.004]]) {
      const tab = new THREE.Mesh(rbox(0.008, 0.02, 0.003, 0.002, 1), metal);
      tab.position.set(x, y - 0.012, z);
      const cord = new THREE.Mesh(new THREE.TorusGeometry(0.007, 0.0016, 5, 10), dark);
      cord.position.set(x, y - 0.03, z); cord.scale.set(0.7, 1.3, 1);
      pulls.add(tab, cord);
    }
    // top grab handle (flat webbing)
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.006, 6, 18, Math.PI), webbing);
    handle.scale.set(1, 1, 0.45); handle.position.set(0, H - 0.004, 0.025);
    // shoulder straps down the back, padded and pressed flat against the seat
    const straps = new THREE.Group();
    for (const sx of [-0.065, 0.065]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.7, H - 0.05, D / 2 - 0.004), new THREE.Vector3(sx, H * 0.6, D / 2 + 0.01),
        new THREE.Vector3(sx * 1.1, H * 0.3, D / 2 + 0.009), new THREE.Vector3(sx * 1.25, 0.07, D / 2 - 0.002)]);
      const strapShape = new THREE.Shape();
      strapShape.moveTo(-0.006, -0.026); strapShape.lineTo(0.006, -0.026); strapShape.lineTo(0.006, 0.026); strapShape.lineTo(-0.006, 0.026);
      const st = new THREE.Mesh(new THREE.ExtrudeGeometry(strapShape, { steps: 24, extrudePath: curve, bevelEnabled: false }), webbing);
      straps.add(st);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0017, 5, 12), metal);
      ring.position.set(sx * 1.25, 0.06, D / 2 + 0.004); ring.rotation.x = Math.PI / 2;
      straps.add(ring);
    }
    // a compression strap with a buckle across the side facing the front of the seat
    const sideX = W / 2 + 0.002;
    const comp = new THREE.Mesh(rbox(0.004, 0.018, D * 0.92, 0.0015, 1), webbing);
    comp.position.set(sideX + 0.004, 0.25, 0);
    const buckle = new THREE.Mesh(rbox(0.006, 0.024, 0.03, 0.002, 1), dark);
    buckle.position.set(sideX + 0.007, 0.25, -0.02);
    // the water bottle standing on the seat beside the pack: powder-coated grey steel with a brushed rim, ribbed cap and loop
    const bottle = new THREE.Group();
    bottle.position.set(BOTTLE.x, BOTTLE.y, BOTTLE.z);
    bottle.rotation.order = 'ZXY'; bottle.rotation.set(BOTTLE.back, 0.6, BOTTLE.side);
    const bPts = [[0, 0], [0.028, 0], [0.032, 0.003], [0.033, 0.01], [0.033, 0.168], [0.031, 0.18], [0.026, 0.19], [0.0255, 0.198], [0, 0.198]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    const bBody = new THREE.Mesh(new THREE.LatheGeometry(bPts, 32), std('#6a6f76', 0.55, { metalness: 0.25 }));
    const bRim = new THREE.Mesh(new THREE.CylinderGeometry(0.0262, 0.0262, 0.008, 28), std('#c9ccd0', 0.25, { metalness: 0.85 }));
    bRim.position.y = 0.198;
    const bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.0275, 0.028, 32), new THREE.MeshStandardMaterial({ map: ribTex(), color: '#3a3c40', roughness: 0.55 }));
    bCap.position.y = 0.216;
    const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.027, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2), std('#3a3c40', 0.55));
    bTop.scale.y = 0.2; bTop.position.y = 0.23;
    const bLoop = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0035, 6, 14, Math.PI), std('#3a3c40', 0.55));
    bLoop.position.y = 0.232;
    bottle.add(bBody, bRim, bCap, bTop, bLoop);
    bag.add(body, base, pipeMesh, zipMesh, fPocket, pPipe, pZip, patch, pulls, handle, straps, comp, buckle);
    // give it a packed shape: a wider base narrowing toward the top, a front that bulges where it's
    // stuffed and slims toward the top (the back panel stays flat)
    const back = D / 2;
    sculpt(bag, (v) => {
      const yn = THREE.MathUtils.clamp(v.y / H, 0, 1);
      // sides puff out where the pack is stuffed, most at mid-depth, tapering to the top and bottom
      const zn = THREE.MathUtils.clamp(v.z / (D / 2), -1, 1);
      const puff = 1 + 0.035 * Math.sin(Math.PI * THREE.MathUtils.clamp((v.y - 0.02) / (H * 0.9), 0, 1)) * (1 - zn * zn);
      v.x *= (1.04 - 0.1 * yn) * puff;
      if (v.z < back) {
        const depth = (back - v.z) / D;
        const xn = THREE.MathUtils.clamp(Math.abs(v.x) / (W / 2), 0, 1);
        const bulge = 0.034 * (1 - xn * xn) * Math.sin(Math.PI * THREE.MathUtils.clamp((v.y - 0.03) / (H * 0.85), 0, 1)) * Math.min(1, depth * 1.4);
        const slim = 1 - 0.38 * Math.pow(THREE.MathUtils.clamp((v.y - 0.14) / (H - 0.14), 0, 1), 1.3);
        v.z = back - (back - v.z) * slim - bulge;
      }
    });
    shade(bag);
    carry.add(bottle);
    shade(bottle);
  }
  meshes.set('carryOn', carry);

  // ------------------------------------------------ fewer draw calls
  // The props are built from ~190 small meshes. Everything that never moves is merged, per item and
  // per look (same material settings), into one mesh each; only the pearls, the sip pearl and the
  // tea stay separate because they animate. Transparent parts stay separate so they still sort.
  const moving = new Set<THREE.Object3D>([tea, rider, ...pearls.map((q) => q.m)]);
  for (const item of meshes.values()) mergeStatic(item, moving);

  // ------------------------------------------------ animation
  const tmp = new THREE.Vector3();
  return {
    group, meshes,
    sip() {
      if (sipT >= 0) return;
      sipT = 0;
      const p = pearls.find((q) => q.m.visible);
      if (p) p.m.visible = false;
      rider.visible = true;
    },
    update(dt, time, reducedMotion) {
      // steam: soft puffs rising and fading over the curry
      for (const st of steam) {
        const k = reducedMotion ? 0 : (time * 0.32 + st.phase) % 1;
        st.s.visible = !reducedMotion;
        st.s.position.set(BX + st.dx * k * 3 + Math.sin(time * 1.3 + st.phase * 9) * 0.006, 0.04 + k * 0.11, BZ + st.dx * 0.5);
        const sc = 0.02 + k * 0.045;
        st.s.scale.set(sc, sc, 1);
        (st.s.material as THREE.SpriteMaterial).opacity = Math.sin(Math.PI * k) * 0.16;
      }
      // pearls drift slowly round the bottom of the cup
      for (const p of pearls) {
        if (!reducedMotion) p.a += dt * p.sp;
        // never above the tea: as it is sipped down, the pearls settle with it instead of hanging in the air
        const surface = 0.003 + FULL * level - (p.wall ? 0.0074 : 0.0066) * 1.15;
        const y = Math.min(p.y, surface);
        const r = p.wall ? rAt(y) - 0.0078 : Math.min(p.r, rAt(y) - 0.009);
        p.m.position.set(Math.cos(p.a) * r, y, Math.sin(p.a) * r);
      }
      if (sipT >= 0) {
        sipT += dt / (reducedMotion ? 0.4 : 0.9);
        const k = Math.min(1, sipT);
        tmp.copy(strawBottom).addScaledVector(strawDir, 0.22 * k);
        rider.position.copy(tmp);
        level = Math.max(0.35, level - dt * 0.07);
        setTea(level);
        if (sipT >= 1) {
          sipT = -1; rider.visible = false;
          // a fresh cup once it runs low (the crew is attentive in premium economy)
          if (level <= 0.36 || !pearls.some((q) => q.m.visible)) { level = 1; setTea(level); pearls.forEach((q) => (q.m.visible = true)); }
        }
      }
    },
  };
}

/** a material's look, so separately created but identical materials can share one merged mesh */
function lookOf(m: THREE.Material): string {
  const s = m as THREE.MeshStandardMaterial;
  return [m.type, s.color?.getHexString(), s.roughness, s.metalness, s.map?.uuid, s.emissive?.getHexString(), s.emissiveIntensity,
    s.emissiveMap?.uuid, s.normalMap?.uuid, m.side, s.flatShading, m.vertexColors, s.opacity].join('|');
}

/** merge an item's static, opaque, single-material meshes that look the same into one mesh per look */
function mergeStatic(item: THREE.Object3D, moving: Set<THREE.Object3D>) {
  item.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(item.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.Material; parts: THREE.Mesh[] }>();
  item.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || moving.has(m) || Array.isArray(m.material) || m.material.transparent || !m.visible) return;
    for (let a: THREE.Object3D | null = m.parent; a && a !== item; a = a.parent) if (moving.has(a) || !a.visible) return;
    const key = lookOf(m.material);
    const b = buckets.get(key) ?? { mat: m.material, parts: [] };
    b.parts.push(m); buckets.set(key, b);
  });
  for (const { mat, parts } of buckets.values()) {
    if (parts.length < 2) continue;
    const needUv = !!(mat as THREE.MeshStandardMaterial).map;
    const geos = parts.map((m) => {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(needUv && name === 'uv')) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (needUv && !g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.clearGroups();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const out = new THREE.Mesh(merged, mat);
    out.castShadow = parts.some((m) => m.castShadow);
    out.receiveShadow = parts.some((m) => m.receiveShadow);
    for (const m of parts) { m.parent?.remove(m); if (m.geometry !== merged) m.geometry.dispose(); }
    item.add(out);
  }
}
