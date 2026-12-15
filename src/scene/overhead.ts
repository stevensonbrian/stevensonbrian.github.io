import * as THREE from 'three';
import { Batcher, M, MIRROR_X } from './geom';
import type { MatLib } from './materials';
import { liningX, archY, ARCH_HALF } from './cabin';
import {
  ROWS, PITCH, LEFT_PAIR, CENTER_TRIPLE, BIN_BOTTOM, CENTER_BIN_BOTTOM, SIDEWALL_TOP,
  FRONT_BULKHEAD_Z, REAR_BULKHEAD_Z,
} from '../core/constants';

/**
 * Overhead detail that turns the bin undersides and the aisle ceilings from
 * flat slabs into aircraft parts:
 *  - passenger service unit (PSU) panels per row: module seams, oxygen-mask
 *    doors, speaker grilles and row/seat placards (canvas textures, mipmapped
 *    so fine lines stay calm at the low render resolution);
 *  - transverse ceiling panel joints and linear air-outlet slots;
 *  - illuminated EXIT signs on the forward class divider above each aisle.
 */

const Z0 = FRONT_BULKHEAD_Z, Z1 = REAR_BULKHEAD_Z;
const PX_PER_M = 300;

interface PanelSpec {
  x0: number; x1: number; // world x range of the strip
  zRow: number;
  row: number;
  seats: { letter: string; x: number }[];
  /** x of edges that face an aisle (placards go there) */
  aisleEdges: number[];
  /** wall-side edge, for the speaker grille (null: none) */
  speakerX: number | null;
}

function panelTexture(p: PanelSpec): THREE.CanvasTexture {
  const za = p.zRow - 0.6, zb = p.zRow + PITCH - 0.6; // one module, front to back
  const W = Math.round((p.x1 - p.x0) * PX_PER_M), H = Math.round((zb - za) * PX_PER_M);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const X = (x: number) => (x - p.x0) * PX_PER_M;
  const Y = (z: number) => (zb - z) * PX_PER_M; // canvas top = rear (+z)
  // base: off-white plastic with a faint grain
  g.fillStyle = '#f2efe9'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    const v = 236 + Math.floor(Math.random() * 12);
    g.fillStyle = `rgb(${v},${v - 2},${v - 5})`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  // module seams (transverse, both ends) and the longitudinal filler-strip joints
  g.fillStyle = '#6f6a63';
  g.fillRect(0, 0, W, 3); g.fillRect(0, H - 3, W, 3);
  for (const xe of [p.x0 + 0.07, p.x1 - 0.07]) g.fillRect(X(xe) - 1, 0, 2, H);
  // oxygen-mask door per seat group: thin outline with a small latch slot
  const xs = p.seats.map((s) => s.x);
  const dx0 = Math.min(...xs) - 0.12, dx1 = Math.max(...xs) + 0.12;
  g.strokeStyle = '#8b867e'; g.lineWidth = 2;
  g.strokeRect(X(dx0), Y(p.zRow + 0.26), X(dx1) - X(dx0), Y(p.zRow + 0.02) - Y(p.zRow + 0.26));
  g.fillStyle = '#5d5952';
  g.fillRect(X((dx0 + dx1) / 2) - 12, Y(p.zRow + 0.035) - 3, 24, 4);
  // a faint shaded recess around each reading light
  for (const s of p.seats) {
    const gr = g.createRadialGradient(X(s.x), Y(p.zRow - 0.16), 6, X(s.x), Y(p.zRow - 0.16), 22);
    gr.addColorStop(0, 'rgba(90,85,78,0.35)'); gr.addColorStop(1, 'rgba(90,85,78,0)');
    g.fillStyle = gr; g.fillRect(X(s.x) - 24, Y(p.zRow - 0.16) - 24, 48, 48);
  }
  // speaker grille: a disc of perforations
  if (p.speakerX !== null) {
    const cx = X(p.speakerX), cy = Y(p.zRow - 0.42);
    g.fillStyle = '#7a756d';
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      if (i * i + j * j > 17) continue;
      g.fillRect(cx + i * 4 - 1, cy + j * 4 - 1, 2, 2);
    }
  }
  // row / seat placard at each aisle edge (reads upright to a seated passenger looking up)
  for (const xe of p.aisleEdges) {
    const inward = xe > (p.x0 + p.x1) / 2 ? -1 : 1;
    const cx = X(xe + inward * 0.13), cy = Y(p.zRow - 0.16);
    g.save();
    g.translate(cx, cy);
    g.fillStyle = '#e4e0d8'; g.fillRect(-34, -18, 68, 36);
    g.strokeStyle = '#9a958c'; g.lineWidth = 1.5; g.strokeRect(-34, -18, 68, 36);
    g.fillStyle = '#2a2a2e';
    g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(p.row), 0, -4);
    g.font = 'bold 10px system-ui, sans-serif';
    g.fillText(p.seats.map((s) => s.letter).join(' '), 0, 12);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** A downward-facing quad covering x0..x1 and one PSU module of row `zRow`. */
function panelMesh(p: PanelSpec, y: number, mats: MatLib): THREE.Mesh {
  const w = p.x1 - p.x0;
  const za = p.zRow - 0.6;
  const geo = new THREE.PlaneGeometry(w, PITCH);
  geo.rotateX(Math.PI / 2); // faces -y; +v runs toward +z
  const mat = (mats.psu as THREE.MeshStandardMaterial).clone();
  mat.map = panelTexture(p);
  mat.side = THREE.FrontSide;
  mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1;
  const m = new THREE.Mesh(geo, mat);
  m.position.set((p.x0 + p.x1) / 2, y, za + PITCH / 2);
  m.receiveShadow = true;
  m.name = `psu:${p.row}`;
  return m;
}

function exitTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b0b0c'; g.fillRect(0, 0, 192, 64);
  g.fillStyle = '#ff2a22';
  g.font = 'bold 40px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('EXIT', 96, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A ribbon that follows the ceiling arch at depth z (for panel joints). */
function archJoint(z: number, halfW: number, x0: number, x1: number): THREE.BufferGeometry {
  const n = 16, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * (i / n);
    const y = archY(x) - 0.0015;
    pos.push(x, y, z - halfW, x, y, z + halfW);
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } // wound to face down
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildOverhead(mats: MatLib): { group: THREE.Group; exitMaterial: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = 'overhead';

  // ---- PSU panels
  const outX0 = liningX(SIDEWALL_TOP) + 0.07, outX1 = -1.5;
  for (const r of ROWS) {
    // left outboard (A B): aisle at the high-x edge
    group.add(panelMesh({
      x0: outX0, x1: outX1, zRow: r.z, row: r.label,
      seats: [{ letter: 'A', x: LEFT_PAIR.a + 0.07 }, { letter: 'B', x: LEFT_PAIR.b - 0.02 }],
      aisleEdges: [outX1], speakerX: outX0 + 0.16,
    }, BIN_BOTTOM - 0.0004, mats));
    // right outboard (H J): mirror positions, aisle at the low-x edge
    group.add(panelMesh({
      x0: -outX1, x1: -outX0, zRow: r.z, row: r.label,
      seats: [{ letter: 'H', x: -(LEFT_PAIR.b - 0.02) }, { letter: 'J', x: -(LEFT_PAIR.a + 0.07) }],
      aisleEdges: [-outX1], speakerX: -outX0 - 0.16,
    }, BIN_BOTTOM - 0.0004, mats));
    // centre (D E F): aisles on both edges
    group.add(panelMesh({
      x0: -0.78, x1: 0.78, zRow: r.z, row: r.label,
      seats: [{ letter: 'D', x: CENTER_TRIPLE.d + 0.05 }, { letter: 'E', x: CENTER_TRIPLE.e }, { letter: 'F', x: CENTER_TRIPLE.f - 0.05 }],
      aisleEdges: [-0.78, 0.78], speakerX: null,
    }, CENTER_BIN_BOTTOM - 0.0004, mats));
  }

  // ---- aisle ceilings: transverse joints aligned with the bin doors, air slots, speakers
  const B = new Batcher();
  const binLen = PITCH * 1.25;
  for (let z = Z0 + binLen; z < Z1 - 0.1; z += binLen) {
    for (const s of [-1, 1]) {
      const g = archJoint(z, 0.004, -ARCH_HALF + 0.02, -0.55);
      B.add('binSeam', g, s > 0 ? MIRROR_X : undefined);
    }
  }
  for (const s of [-1, 1]) {
    // linear air outlets just above each bin top, the full length of the section
    for (const x of [-1.5, -0.66]) {
      B.add('psuDark', new THREE.BoxGeometry(0.014, 0.004, Z1 - Z0 - 0.3), M.t(s * x, archY(x) - 0.003, (Z0 + Z1) / 2));
    }
    // ceiling speakers / smoke-detector pucks along the aisle centreline
    for (let z = Z0 + 0.9; z < Z1 - 0.3; z += 2.4) {
      B.add('psu', new THREE.CylinderGeometry(0.045, 0.045, 0.008, 18), M.t(s * 1.12, archY(1.12) - 0.004, z));
      B.add('psuDark', new THREE.CylinderGeometry(0.034, 0.034, 0.003, 18), M.t(s * 1.12, archY(1.12) - 0.0085, z));
    }
  }
  // the outboard wall strip behind the bins is never seen; keep liningX referenced for clarity
  void liningX;
  group.add(B.build(mats as unknown as Record<string, THREE.Material>));

  // ---- EXIT signs on the forward class divider, above each aisle curtain (facing aft)
  const exitMaterial = new THREE.MeshStandardMaterial({
    color: '#050505', emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.6, emissiveMap: exitTexture(), roughness: 0.4,
  });
  const housing = (mats.psuDark as THREE.MeshStandardMaterial);
  for (const s of [-1, 1]) {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.03), housing);
    body.position.set(s * 1.18, 2.17, Z0 + 0.05 + 0.015);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.085), exitMaterial);
    face.position.set(0, 0, 0.0155);
    body.add(face);
    group.add(body);
  }
  return { group, exitMaterial };
}
