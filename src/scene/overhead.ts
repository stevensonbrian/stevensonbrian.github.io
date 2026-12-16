import * as THREE from 'three';
import { Batcher, M, MIRROR_X } from './geom';
import type { MatLib } from './materials';
import { liningX, archY, ARCH_HALF, outboardBinProfile } from './cabin';
import {
  ROWS, PITCH, LEFT_PAIR, CENTER_TRIPLE, BIN_BOTTOM, CENTER_BIN_BOTTOM, PSU_OUTBOARD_X,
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

/** a row placard: row number, then the seat letters it serves, as on the bins of a real cabin */
function placardTexture(row: number, letters: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ebe7df'; g.fillRect(0, 0, 128, 48);
  g.fillStyle = '#26262a'; g.fillRect(0, 0, 50, 48);
  g.fillStyle = '#f4f1ea'; g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(row), 25, 26);
  g.fillStyle = '#26262a'; g.font = 'bold 19px system-ui, sans-serif';
  g.fillText(letters, 89, 26);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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

/**
 * Placement for a round fitting set into the curved ceiling at world x: centred `depth`
 * below the surface along its normal, its axis turned square to the surface (a level
 * disc on the sloping arch half-sinks into it, showing as a crescent).
 */
function ceilingMount(x: number, z: number, depth: number): THREE.Matrix4 {
  const e = 0.002, slope = (archY(x + e) - archY(x - e)) / (2 * e);
  const n = new THREE.Vector3(-slope, 1, 0).normalize();
  const pos = new THREE.Vector3(x, archY(x), z).addScaledVector(n, -depth);
  return M.trs(pos, new THREE.Euler(0, 0, Math.atan(slope)));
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

/**
 * A transverse ceiling rib following the arch: a shallow box section (width 2*halfW along z,
 * hanging `depth` below the ceiling) from x0 to x1, flat-shaded.
 */
function archRib(z: number, halfW: number, depth: number, x0: number, x1: number): THREE.BufferGeometry {
  const n = 18, pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const at = (x: number, dy: number, dz: number) => [x, archY(x) + dy, z + dz];
  for (let i = 0; i < n; i++) {
    const xa = x0 + ((x1 - x0) * i) / n, xb = x0 + ((x1 - x0) * (i + 1)) / n;
    quad(at(xa, -depth, -halfW), at(xb, -depth, -halfW), at(xb, -depth, halfW), at(xa, -depth, halfW)); // underside
    quad(at(xa, 0.002, -halfW), at(xb, 0.002, -halfW), at(xb, -depth, -halfW), at(xa, -depth, -halfW)); // fore face
    quad(at(xa, -depth, halfW), at(xb, -depth, halfW), at(xb, 0.002, halfW), at(xa, 0.002, halfW)); // aft face
  }
  for (const [x, sgn] of [[x0, -1], [x1, 1]] as const) {
    const a = at(x, 0.002, -halfW), b = at(x, -depth, -halfW), c = at(x, -depth, halfW), d = at(x, 0.002, halfW);
    if (sgn < 0) quad(a, b, c, d); else quad(d, c, b, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function buildOverhead(mats: MatLib): { group: THREE.Group; exitMaterial: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  group.name = 'overhead';

  // ---- PSU panels
  const outX0 = PSU_OUTBOARD_X + 0.01, outX1 = -1.5;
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

  // ---- row placards on the aisle edge of each bin, angled down toward the aisle so they
  // read as you walk down it (and, across the aisle, from your seat)
  const TILT = THREE.MathUtils.degToRad(40);
  const placardGeo = new THREE.PlaneGeometry(0.13, 0.049, 1, 12);
  // The window-side bins hang lower and their lower edge is a short, tight curve, so a flat plate
  // either covers the rim or stands off the bin. Those plates (the same 0.13 x 0.049 size) are bent
  // to lie on the curve instead, 2 mm proud of it, starting just above the rim lip (y 1.69) the way
  // the centre plates start just above theirs.
  const outboardGeo = (face: number) => {
    const prof = outboardBinProfile();
    const S0 = 1.697, OFF = 0.002;
    // walk the profile from where it crosses S0, measuring arc length
    const pts: { x: number; y: number; s: number }[] = [];
    for (let i = 1; i < prof.length; i++) {
      const a = prof[i - 1], c = prof[i];
      if (c.y < S0) continue;
      if (!pts.length) { const t = (S0 - a.y) / (c.y - a.y); pts.push({ x: a.x + (c.x - a.x) * t, y: S0, s: 0 }); }
      const l = pts[pts.length - 1];
      pts.push({ x: c.x, y: c.y, s: l.s + Math.hypot(c.x - l.x, c.y - l.y) });
    }
    const at = (s: number) => {
      let i = 1; while (i < pts.length - 1 && pts[i].s < s) i++;
      const a = pts[i - 1], c = pts[i], t = (s - a.s) / Math.max(1e-6, c.s - a.s), len = Math.max(1e-6, c.s - a.s);
      const tx = (c.x - a.x) / len, ty = (c.y - a.y) / len; // tangent, going up the bin
      return { x: a.x + (c.x - a.x) * t + ty * OFF, y: a.y + (c.y - a.y) * t - tx * OFF }; // pushed out toward the aisle
    };
    const g = placardGeo.clone(), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i), v = pos.getY(i), q = at(v + 0.0245);
      pos.setXYZ(i, face * q.x, q.y, -face * u);
    }
    g.computeVertexNormals();
    return g;
  };
  const outGeo = { 1: outboardGeo(1), [-1]: outboardGeo(-1) } as Record<number, THREE.BufferGeometry>;
  for (const r of ROWS) {
    const sides: [number, number, number, string][] = [ // edge x, bin bottom, facing (+1: toward +x), letters
      [outX1, BIN_BOTTOM, 1, 'A B'], [-outX1, BIN_BOTTOM, -1, 'H J'],
      [-0.78, CENTER_BIN_BOTTOM, -1, 'D E F'], [0.78, CENTER_BIN_BOTTOM, 1, 'D E F'],
    ];
    for (const [x, y, face, letters] of sides) {
      const mat = new THREE.MeshStandardMaterial({ map: placardTexture(r.label, letters), roughness: 0.6,
        emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0.06 });
      const outboard = y === BIN_BOTTOM;
      if (outboard) {
        const m = new THREE.Mesh(outGeo[face], mat);
        m.position.z = r.z - 0.16;
        m.name = `placard:${r.label}${letters[0]}`;
        group.add(m);
        continue;
      }
      const m = new THREE.Mesh(placardGeo, mat);
      // plane faces +z: turn it to face the aisle (±x), then tip its face down
      m.rotation.order = 'YXZ';
      m.rotation.y = face * Math.PI / 2;
      // centre bins: flat, on the sloped lower edge just above the rim, tipped down toward the aisle
      m.rotation.x = TILT;
      m.position.set(x + face * 0.05, y + 0.014, r.z - 0.16);
      m.name = `placard:${r.label}${letters[0]}`;
      group.add(m);
    }
  }

  // ---- aisle ceilings: transverse joints aligned with the bin doors, air slots, speakers
  const B = new Batcher();
  // ---- PSU relief: raised oxygen-mask doors, module seams, and a rounded lip rail along each aisle edge
  for (const r of ROWS) {
    const doors: [number, number, number][] = [ // x0, x1, y of the panel
      [LEFT_PAIR.a + 0.07 - 0.12, LEFT_PAIR.b - 0.02 + 0.12, BIN_BOTTOM],
      [-(LEFT_PAIR.b - 0.02) - 0.12, -(LEFT_PAIR.a + 0.07) + 0.12, BIN_BOTTOM],
      [CENTER_TRIPLE.d + 0.05 - 0.12, CENTER_TRIPLE.f - 0.05 + 0.12, CENTER_BIN_BOTTOM],
    ];
    for (const [x0, x1, y] of doors) {
      B.add('psu', new THREE.BoxGeometry(x1 - x0, 0.005, 0.24), M.t((x0 + x1) / 2, y - 0.0028, r.z + 0.14));
      B.add('psuDark', new THREE.BoxGeometry(0.08, 0.003, 0.012), M.t((x0 + x1) / 2, y - 0.0055, r.z + 0.035));
    }
    // seam between PSU modules: a shallow dark channel
    const zs = r.z - 0.6;
    B.add('psuDark', new THREE.BoxGeometry(outX1 - outX0, 0.003, 0.008), M.t((outX0 + outX1) / 2, BIN_BOTTOM - 0.0015, zs));
    B.add('psuDark', new THREE.BoxGeometry(outX1 - outX0, 0.003, 0.008), M.t(-(outX0 + outX1) / 2, BIN_BOTTOM - 0.0015, zs));
    B.add('psuDark', new THREE.BoxGeometry(1.56, 0.003, 0.008), M.t(0, CENTER_BIN_BOTTOM - 0.0015, zs));
  }
  for (const [x, y] of [[outX1, BIN_BOTTOM], [-outX1, BIN_BOTTOM], [-0.78, CENTER_BIN_BOTTOM], [0.78, CENTER_BIN_BOTTOM]] as const) {
    const rail = new THREE.CylinderGeometry(0.016, 0.016, Z1 - Z0 - 0.02, 10).rotateX(Math.PI / 2);
    B.add('bin', rail, M.t(x, y - 0.006, (Z0 + Z1) / 2));
  }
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
      B.add('psu', new THREE.CylinderGeometry(0.045, 0.045, 0.008, 18), ceilingMount(s * 1.12, z, 0.004));
      B.add('psuDark', new THREE.CylinderGeometry(0.034, 0.034, 0.003, 18), ceilingMount(s * 1.12, z, 0.0085));
    }
  }
  // ---- relief: ribs at every bin joint, edge mouldings framing coffers between them, and a
  // recessed downlight in each coffer (the arch was a single smooth sheet before)
  const ribX0 = -1.54, ribX1 = -0.64;
  const ribZs: number[] = [];
  for (let z = Z0 + binLen; z < Z1 - 0.1; z += binLen) ribZs.push(z);
  for (const s of [-1, 1]) {
    const mir = s > 0 ? MIRROR_X : undefined;
    for (const z of ribZs) B.add('bin', archRib(z, 0.035, 0.022, ribX0, ribX1), mir);
    // longitudinal mouldings at both coffer edges
    for (const x of [ribX0 + 0.02, ribX1 - 0.02]) {
      B.add('bin', new THREE.BoxGeometry(0.035, 0.014, Z1 - Z0 - 0.04), M.t(s * x, archY(x) - 0.007, (Z0 + Z1) / 2));
    }
    // downlights between ribs, skipping the coffers that hold a speaker puck
    const cuts = [Z0, ...ribZs, Z1];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const zc = (cuts[i] + cuts[i + 1]) / 2;
      if (cuts[i + 1] - cuts[i] < 0.5) continue;
      // a coffer that also holds a speaker puck: the downlight moves to its far side
      let away = 0;
      for (let zp = Z0 + 0.9; zp < Z1 - 0.3; zp += 2.4) if (Math.abs(zp - zc) < 0.35) away = zp > zc ? -1 : 1;
      const x = s * 1.12, zl = zc + away * 0.32;
      B.add('psu', new THREE.CylinderGeometry(0.05, 0.05, 0.006, 20), ceilingMount(x, zl, 0.003));
      B.add('psuDark', new THREE.CylinderGeometry(0.036, 0.03, 0.012, 20), ceilingMount(x, zl, 0.006));
      B.add('downlight', new THREE.CircleGeometry(0.022, 16).rotateX(Math.PI / 2), ceilingMount(x, zl, 0.0125));
    }
  }
  // the outboard wall strip behind the bins is never seen; keep liningX referenced for clarity
  void liningX;
  const downlight = new THREE.MeshStandardMaterial({ color: '#000000', emissive: new THREE.Color('#ffd9b0'), emissiveIntensity: 1.4 });
  group.add(B.build({ ...(mats as unknown as Record<string, THREE.Material>), downlight }));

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
