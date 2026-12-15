import * as THREE from 'three';
import {
  Batcher, v2, v3, sweepZ, roundPolyline, loft, superellipse, rbox, MIRROR_X, M,
} from './geom';
import type { MatLib } from './materials';
import { tex } from './textures';
import {
  LINING_R as R, LINING_YC as YC, DADO_X, DADO_TOP, SIDEWALL_BOTTOM, SIDEWALL_TOP,
  WINDOW_ZS, WINDOW_PITCH, WINDOW_CY, WINDOW_Z0, FRONT_BULKHEAD_Z, REAR_BULKHEAD_Z,
  BIN_BOTTOM, COVE_LIP_Y, PSU_OUTBOARD_X, BIN_INNER_X, CENTER_BIN_BOTTOM, CENTER_BIN_HALF, CEIL_EDGE_Y, CEIL_APEX_Y,
  ROWS, LEFT_PAIR, CENTER_TRIPLE, PITCH,
} from '../core/constants';

const Z0 = FRONT_BULKHEAD_Z, Z1 = REAR_BULKHEAD_Z;

/** The left outboard bin door's cross-section (x, y), bottom lip first; the right side mirrors it. */
export function outboardBinProfile(): THREE.Vector2[] {
  return roundPolyline([
    v2(-1.5, BIN_BOTTOM), v2(-BIN_INNER_X, BIN_BOTTOM + 0.03), v2(-BIN_INNER_X + 0.015, BIN_BOTTOM + 0.2),
    v2(-BIN_INNER_X - 0.01, BIN_BOTTOM + 0.36), v2(-1.52, 2.12), v2(-ARCH_HALF - 0.02, 2.16),
  ], [0, 0.05, 0.12, 0.12, 0.05, 0], 6);
}

export function liningX(y: number) { return -Math.sqrt(R * R - (y - YC) * (y - YC)); }
/** Point on the (left) lining, pushed `off` metres outward along the surface normal. */
export function liningPoint(z: number, y: number, off = 0) {
  const x = liningX(y);
  const n = v3(x, y - YC, 0).divideScalar(R);
  return v3(x, y, z).addScaledVector(n, off);
}

/** Ceiling arch: circle through (+-1.58, CEIL_EDGE_Y) and (0, CEIL_APEX_Y). */
export const ARCH_HALF = 1.58;
const ARCH_R = (ARCH_HALF * ARCH_HALF + (CEIL_APEX_Y - CEIL_EDGE_Y) ** 2) / (2 * (CEIL_APEX_Y - CEIL_EDGE_Y));
const ARCH_CY = CEIL_APEX_Y - ARCH_R;
export function archY(x: number) { return ARCH_CY + Math.sqrt(ARCH_R * ARCH_R - x * x); }

/** Window opening geometry (half sizes in metres). */
export const WIN = {
  bezelA: 0.19, bezelB: 0.305, exp: 2.7, dish: 0.022,
  revealDepth: 0.13, revealA: 0.163, revealB: 0.268,
  glassA: 0.137, glassB: 0.236, glassDepth: 0.148,
};

export interface CabinBuild {
  group: THREE.Group;
  ourGlass: THREE.Mesh;
  otherGlass: THREE.Mesh;
  glassMaterial: THREE.ShaderMaterial;
  ourGlassMaterial: THREE.ShaderMaterial;
  dimmer: THREE.Group;
  dimmerLeds: THREE.Mesh[];
  readingLenses: Map<string, THREE.Mesh>;
  fixtures: { seat: string; pos: THREE.Vector3 }[];
  coveMaterials: THREE.MeshStandardMaterial[];
  signMaterial: THREE.MeshStandardMaterial;
  windowCenter: THREE.Vector3;
  windowNormal: THREE.Vector3;
}

export function buildCabin(mats: MatLib): CabinBuild {
  const B = new Batcher();
  const group = new THREE.Group();
  group.name = 'cabin';

  // --------------------------------------------------------------- floor
  {
    const w = DADO_X * 2, len = Z1 - Z0;
    const g = new THREE.PlaneGeometry(w, len, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, (Z0 + Z1) / 2);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 0.7, uv.getY(i) * len / 0.7);
    B.add('carpet', g);
    // photoluminescent floor path marking along each aisle (faint at night)
    for (const x of [-0.95, 0.95]) B.add('pathStrip', new THREE.BoxGeometry(0.022, 0.003, len - 0.4), M.t(x, 0.0015, (Z0 + Z1) / 2));
    // Seat tracks: flush aluminium rails with dark slots
    const trackXs = [-2.47, -1.62, -0.66, 0.66, 1.62, 2.47];
    for (const x of trackXs) {
      B.add('track', rbox(0.034, 0.006, len, 0.002, 1), M.t(x, 0.001, (Z0 + Z1) / 2));
      B.add('black', new THREE.BoxGeometry(0.012, 0.002, len), M.t(x, 0.0045, (Z0 + Z1) / 2));
    }
  }

  // --------------------------------------------------------------- one side (left), mirrored for right
  const side = new Batcher();
  // Dado + lower lining sweep (vertical dado, curving into the lining circle)
  {
    const prof = roundPolyline([
      v2(-DADO_X, 0), v2(-DADO_X, DADO_TOP), v2(liningX(SIDEWALL_BOTTOM) + 0.0, SIDEWALL_BOTTOM),
    ], 0.06, 6);
    side.add('dado', sweepZ(prof.slice(0, 2), Z0, Z1, true));
    side.add('lining', sweepZ(prof.slice(1), Z0, Z1, true));
    // Air-return grilles low on the dado between seat legs
    for (let z = Z0 + 0.35; z < Z1 - 0.3; z += 0.48) {
      side.add('grille', new THREE.BoxGeometry(0.006, 0.05, 0.3), M.t(-DADO_X + 0.002, 0.11, z));
    }
  }

  // Window bays: curved panel with an opening, lofted reveal, trim and seal.
  const N = 72, K = 7;
  const bayHalf = WINDOW_PITCH / 2;
  for (const zw of WINDOW_ZS) {
    const yw = WINDOW_CY;
    const dirs = bayDirections(bayHalf, SIDEWALL_TOP - yw, yw - SIDEWALL_BOTTOM, N);
    const holeRing: THREE.Vector2[] = [], rectRing: THREE.Vector2[] = [];
    for (const d of dirs) {
      const se = seRay(WIN.bezelA, WIN.bezelB, WIN.exp, d.dir);
      holeRing.push(v2(zw + se.x, yw + se.y));
      rectRing.push(v2(zw + d.rect.x, yw + d.rect.y));
    }
    const rings: THREE.Vector3[][] = [];
    for (let k = 0; k <= K; k++) {
      const s = Math.pow(k / K, 1.7);
      const off = WIN.dish * Math.pow(1 - s, 2.2);
      rings.push(holeRing.map((h, i) => {
        const p = h.clone().lerp(rectRing[i], s);
        return liningPoint(p.x, p.y, off);
      }));
    }
    // Panel annulus (from hole outward)
    side.add('lining', loft(rings, true));

    // Reveal in the window's local frame
    const O = liningPoint(zw, yw, 0);
    const nrm = v3(O.x, yw - YC, 0).normalize();
    const dxdy = (yw - YC) / Math.sqrt(R * R - (yw - YC) ** 2);
    const Ty = v3(dxdy, 1, 0).normalize();
    const Tz = v3(0, 0, 1);
    const ring = (a: number, b: number, d: number) => {
      const r: THREE.Vector3[] = [];
      for (let i = 0; i < N; i++) {
        const se = seRay(a, b, WIN.exp, dirs[i].dir);
        r.push(O.clone().addScaledVector(Tz, se.x).addScaledVector(Ty, se.y).addScaledVector(nrm, d));
      }
      return r;
    };
    const ringA = rings[0];
    const ringB = ring(WIN.revealA, WIN.revealB, WIN.revealDepth);
    const ringC = ring(WIN.revealA - 0.012, WIN.revealB - 0.014, WIN.revealDepth + 0.004);
    const ringD = ring(WIN.revealA - 0.012, WIN.revealB - 0.014, WIN.revealDepth + 0.012);
    const ringE = ring(WIN.glassA + 0.006, WIN.glassB + 0.006, WIN.revealDepth + 0.014);
    const ringF = ring(WIN.glassA, WIN.glassB, WIN.glassDepth + 0.04);
    side.add('liningShade', loft([ringA, ring(WIN.bezelA - 0.01, WIN.bezelB - 0.012, WIN.dish + 0.03), ringB], true));
    side.add('windowTrim', loft([ringB, ringC, ringD], true));
    side.add('seal', loft([ringD, ringE, ringF], true));
  }

  // Plain sidewall between the bulkheads and the first/last window bay (otherwise the
  // exterior shows through the gap there)
  {
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) { const y = SIDEWALL_BOTTOM + ((SIDEWALL_TOP - SIDEWALL_BOTTOM) * i) / 10; prof.push(v2(liningX(y), y)); }
    const first = WINDOW_ZS[0] - bayHalf, last = WINDOW_ZS[WINDOW_ZS.length - 1] + bayHalf;
    if (first > Z0 + 0.001) side.add('lining', sweepZ(prof, Z0, first + 0.002, true));
    if (last < Z1 - 0.001) side.add('lining', sweepZ(prof, last - 0.002, Z1, true));
  }

  // Strip of lining above/below bays is covered by the bay panels; add a thin
  // sill ledge where the sidewall meets the bins (cove for the window wash light)
  {
    // a slim lip just above the windows hides the wash light; above it the wall sweeps round
    // into the bin underside in one curve (quadratic Bezier, tangent to the lining at the bottom
    // and to the PSU strip at the top) instead of meeting it in a hard corner
    const y0 = COVE_LIP_Y, x0 = liningX(y0);
    const lip = [v2(x0, y0), v2(x0 + 0.05, y0 - 0.012), v2(x0 + 0.06, y0 + 0.004), v2(x0 + 0.03, y0 + 0.01)];
    side.add('liningShade', sweepZ(lip, Z0, Z1));
    const A = v2(x0 + 0.03, y0 + 0.01), C = v2(liningX(BIN_BOTTOM) + 0.01, BIN_BOTTOM), B = v2(PSU_OUTBOARD_X, BIN_BOTTOM - 0.0005);
    const cove: THREE.Vector2[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, u = 1 - t;
      cove.push(v2(u * u * A.x + 2 * u * t * C.x + t * t * B.x, u * u * A.y + 2 * u * t * C.y + t * t * B.y));
    }
    side.add('coveGlow', sweepZ(cove, Z0, Z1, true));
  }

  // Outboard bins: door profile swept per door segment, PSU rail underneath.
  const binProfile = outboardBinProfile();
  const binLen = PITCH * 1.25;
  const binDoors: [number, number][] = [];
  for (let z = Z0; z < Z1 - 0.05; z += binLen) binDoors.push([z + 0.004, Math.min(Z1, z + binLen) - 0.004]);
  for (const [a, b] of binDoors) {
    side.add('bin', sweepZ(binProfile, a, b, true));
    // door end caps (thin) so seams read as real gaps
    const cap = new THREE.Shape(binProfile.map((p) => v2(p.x, p.y)).concat([v2(-1.62, 2.16), v2(-1.62, BIN_BOTTOM)]));
    const capG = new THREE.ShapeGeometry(cap, 4);
    side.add('bin', capG, M.t(0, 0, a));
    side.add('bin', capG, M.t(0, 0, b));
    // latch: recessed handle near the bottom of the door, centred
    const zc = (a + b) / 2;
    side.add('binSeam', rbox(0.012, 0.035, 0.16, 0.004, 2), M.t(-BIN_INNER_X + 0.004, BIN_BOTTOM + 0.07, zc));
    side.add('latch', rbox(0.008, 0.012, 0.13, 0.003, 2), M.t(-BIN_INNER_X - 0.001, BIN_BOTTOM + 0.062, zc));
  }
  // Dark backing visible through the door seams
  side.add('binSeam', sweepZ([v2(-1.56, BIN_BOTTOM + 0.02), v2(-1.47, BIN_BOTTOM + 0.3), v2(-1.58, 2.1)], Z0, Z1, true));
  // Bin underside / PSU rail
  side.add('psu', sweepZ([v2(PSU_OUTBOARD_X - 0.02, BIN_BOTTOM - 0.0), v2(-1.5, BIN_BOTTOM)], Z0, Z1));

  // Cove light strips (emissive) - under-bin window wash + bin-top ceiling uplight
  const coveWash = new THREE.MeshStandardMaterial({ color: '#000000', emissive: new THREE.Color('#ffc890'), emissiveIntensity: 1.2 });
  const coveUp = new THREE.MeshStandardMaterial({ color: '#000000', emissive: new THREE.Color('#ffcf9c'), emissiveIntensity: 1.0 });
  side.add('coveWash', new THREE.BoxGeometry(0.012, 0.006, Z1 - Z0), M.t(liningX(COVE_LIP_Y) + 0.05, COVE_LIP_Y - 0.008, (Z0 + Z1) / 2));
  side.add('coveUp', new THREE.BoxGeometry(0.03, 0.004, Z1 - Z0), M.t(-1.58, 2.165, (Z0 + Z1) / 2));

  // Ceiling arch (left half; mirrored)
  {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 24; i++) { const x = -ARCH_HALF + (ARCH_HALF * i) / 24; pts.push(v2(x, archY(x))); }
    side.add('ceiling', sweepZ(pts, Z0, Z1, true));
    // longitudinal panel joints
    for (const x of [-1.15, -0.55]) side.add('binSeam', new THREE.BoxGeometry(0.006, 0.004, Z1 - Z0), M.t(x, archY(x) - 0.002, (Z0 + Z1) / 2));
    // ceiling-lining: top of the outboard bin up to the arch edge (hidden behind), and the wall behind bins
    const wallBehind: THREE.Vector2[] = [];
    for (let i = 0; i <= 8; i++) { const y = SIDEWALL_TOP + ((2.2 - SIDEWALL_TOP) * i) / 8; wallBehind.push(v2(liningX(y), y)); }
    side.add('ceiling', sweepZ(wallBehind, Z0, Z1, true));
    side.add('ceiling', sweepZ([v2(liningX(2.2), 2.2), v2(-ARCH_HALF, CEIL_EDGE_Y)], Z0, Z1, true));
  }

  // Centre bins (one half profile, mirrored)
  {
    const prof = roundPolyline([
      v2(0, CENTER_BIN_BOTTOM), v2(-CENTER_BIN_HALF + 0.12, CENTER_BIN_BOTTOM), v2(-CENTER_BIN_HALF, CENTER_BIN_BOTTOM + 0.06),
      v2(-CENTER_BIN_HALF - 0.012, CENTER_BIN_BOTTOM + 0.24), v2(-CENTER_BIN_HALF + 0.07, 2.38), v2(-0.6, 2.42),
    ], [0, 0.06, 0.06, 0.1, 0.05, 0], 6);
    for (const [a, b] of binDoors) {
      side.add('bin', sweepZ(prof.slice(2), a, b, true));
      const zc = (a + b) / 2;
      side.add('binSeam', rbox(0.012, 0.035, 0.16, 0.004, 2), M.t(-CENTER_BIN_HALF - 0.006, CENTER_BIN_BOTTOM + 0.1, zc));
      side.add('latch', rbox(0.008, 0.012, 0.13, 0.003, 2), M.t(-CENTER_BIN_HALF - 0.011, CENTER_BIN_BOTTOM + 0.092, zc));
      const cap = new THREE.Shape(prof.map((p) => v2(p.x, p.y)).concat([v2(0, 2.42)]));
      const capG = new THREE.ShapeGeometry(cap, 4);
      side.add('bin', capG, M.t(0, 0, a));
      side.add('bin', capG, M.t(0, 0, b));
    }
    side.add('binSeam', sweepZ([v2(-CENTER_BIN_HALF + 0.05, CENTER_BIN_BOTTOM + 0.05), v2(-CENTER_BIN_HALF + 0.03, 2.3)], Z0, Z1, true));
    // centre-bin underside (PSU rail)
    side.add('psu', sweepZ(prof.slice(0, 3), Z0, Z1, true));
    side.add('coveUp', new THREE.BoxGeometry(0.03, 0.004, Z1 - Z0), M.t(-CENTER_BIN_HALF + 0.08, 2.39, (Z0 + Z1) / 2));
  }

  // ---- PSUs per row: reading lights, sign module, oxygen door seams, speaker
  const readingLenses = new Map<string, THREE.Mesh>();
  const fixtures: { seat: string; pos: THREE.Vector3 }[] = [];
  const signMaterial = new THREE.MeshStandardMaterial({
    color: '#111', emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0.9,
    emissiveMap: tex.psuSign(), map: tex.psuSign(),
  });
  const lensGeo = new THREE.CylinderGeometry(0.019, 0.021, 0.003, 20);
  const bezelGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.002, 20);
  const addPsu = (b: Batcher, xs: { seat: string; x: number }[], xSign: number, y: number, zRow: number, mirror: boolean) => {
    const zL = zRow - 0.16;
    // oxygen door outline + speaker
    const xm = xs.reduce((s, q) => s + q.x, 0) / xs.length;
    // (oxygen-door seams are sub-pixel at the target resolution and only produced crawling specks)
    b.add('signs', new THREE.BoxGeometry(0.11, 0.004, 0.055), M.t(xm, y - 0.003, zRow - 0.42));
    for (const { seat, x } of xs) {
      b.add('psu', bezelGeo, M.t(x, y - 0.001, zL));
      const lens = new THREE.Mesh(lensGeo, mats.lensOff.clone());
      lens.position.set(mirror ? -x : x, y - 0.0025, zL);
      lens.name = 'lens:' + seat;
      readingLenses.set(seat, lens);
      group.add(lens);
      fixtures.push({ seat, pos: lens.position.clone().add(v3(0, -0.01, 0)) });
      // individual light / call button pair
      // individual light switch: one slightly larger, flush button beside the lens
      b.add('psu', new THREE.CylinderGeometry(0.012, 0.012, 0.004, 12), M.t(x + 0.05 * xSign, y - 0.001, zL));
    }
  };
  const leftBatch = new Batcher();
  for (const r of ROWS) {
    addPsu(side, [{ seat: `${r.label}A`, x: LEFT_PAIR.a + 0.07 }, { seat: `${r.label}B`, x: LEFT_PAIR.b - 0.02 }], 1, BIN_BOTTOM, r.z, false);
  }
  for (const r of ROWS) {
    addPsu(leftBatch, [
      { seat: `${r.label}D`, x: CENTER_TRIPLE.d + 0.05 }, { seat: `${r.label}E`, x: CENTER_TRIPLE.e }, { seat: `${r.label}F`, x: CENTER_TRIPLE.f - 0.05 },
    ], 1, CENTER_BIN_BOTTOM, r.z, false);
  }

  // ---- Window glass (shader) and dimmer controls
  const { ourGlass, otherGlass, glassMaterial, ourGlassMaterial } = buildGlass();
  // Right-side lenses for H/J
  for (const r of ROWS) {
    for (const [seat, x] of [[`${r.label}J`, LEFT_PAIR.a + 0.07], [`${r.label}H`, LEFT_PAIR.b - 0.02]] as [string, number][]) {
      const lens = new THREE.Mesh(lensGeo, mats.lensOff.clone());
      lens.position.set(-x, BIN_BOTTOM - 0.0025, r.z - 0.16);
      lens.name = 'lens:' + seat;
      readingLenses.set(seat, lens);
      group.add(lens);
      fixtures.push({ seat, pos: lens.position.clone().add(v3(0, -0.01, 0)) });
    }
  }

  // Dimmer: pill-shaped control below every window (ours is interactive)
  const dimmer = new THREE.Group();
  const dimmerLeds: THREE.Mesh[] = [];
  const dimY = WINDOW_CY - 0.4;
  const dimFrame = (zw: number) => {
    const O = liningPoint(zw, dimY, -0.004);
    const nrm = v3(O.x, dimY - YC, 0).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), nrm.clone().negate());
    return { O, q, nrm };
  };
  for (const zw of WINDOW_ZS) {
    const { O, q } = dimFrame(zw);
    const mm = new THREE.Matrix4().compose(O, q, v3(1, 1, 1));
    const body = rbox(0.034, 0.085, 0.01, 0.012, 3);
    side.add('psuDark', body, mm);
    if (Math.abs(zw - WINDOW_Z0) < 1e-3) continue;
    const btn = rbox(0.022, 0.02, 0.006, 0.008, 2);
    side.add('shellLight', btn, mm.clone().multiply(M.t(0, 0.026, 0.006)));
    side.add('shellLight', btn, mm.clone().multiply(M.t(0, -0.026, 0.006)));
  }
  {
    const { O, q } = dimFrame(WINDOW_Z0);
    dimmer.position.copy(O); dimmer.quaternion.copy(q);
    const up = new THREE.Mesh(rbox(0.022, 0.02, 0.006, 0.008, 2), mats.shellLight.clone());
    up.position.set(0, 0.026, 0.006); up.name = 'dimmer:up';
    const dn = new THREE.Mesh(rbox(0.022, 0.02, 0.006, 0.008, 2), mats.shellLight.clone());
    dn.position.set(0, -0.026, 0.006); dn.name = 'dimmer:down';
    dimmer.add(up, dn);
    for (let i = 0; i < 5; i++) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.0035, 0.002),
        new THREE.MeshStandardMaterial({ color: '#111', emissive: new THREE.Color('#9fc6ff'), emissiveIntensity: 0 }));
      led.position.set(-0.0105 + i * 0.00525, 0, 0.0055);
      dimmerLeds.push(led); dimmer.add(led);
    }
    dimmer.name = 'dimmer';
    group.add(dimmer);
  }

  // ---- Bulkheads with aisle curtains
  const bulk = (z: number, facing: number) => {
    const shapes: THREE.Shape[] = [];
    const sideShape = () => {
      const pts: THREE.Vector2[] = [v2(-DADO_X, 0), v2(-1.44, 0), v2(-1.44, 2.02)];
      for (let i = 0; i <= 6; i++) { const x = -1.44 - (ARCH_HALF - 1.44) * (i / 6); pts.push(v2(x, archY(x))); }
      pts.push(v2(liningX(2.18), 2.18));
      for (let i = 0; i <= 14; i++) { const y = 2.18 - (2.18 - SIDEWALL_BOTTOM) * (i / 14); pts.push(v2(liningX(y), y)); }
      pts.push(v2(-DADO_X, DADO_TOP));
      return new THREE.Shape(pts);
    };
    shapes.push(sideShape());
    const center: THREE.Vector2[] = [v2(-0.92, 0), v2(0.92, 0)];
    for (let i = 0; i <= 16; i++) { const x = 0.92 - (1.84 * i) / 16; center.push(v2(x, archY(x))); }
    shapes.push(new THREE.Shape(center));
    const header: THREE.Vector2[] = [v2(-1.44, 2.02), v2(-0.92, 2.02)];
    for (let i = 0; i <= 6; i++) { const x = -0.92 - (0.52 * i) / 6; header.push(v2(x, archY(x))); }
    shapes.push(new THREE.Shape(header));
    const geos = shapes.map((s) => new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 4 }));
    const m = M.t(0, 0, z - (facing > 0 ? 0.05 : 0));
    for (let i = 0; i < geos.length; i++) {
      B.add('partition', geos[i], m);
      if (i !== 1) B.add('partition', geos[i], m.clone().premultiply(MIRROR_X));
    }
    // kick-strip and a horizontal panel joint
    B.add('dado', new THREE.BoxGeometry(1.84, 0.12, 0.012), M.t(0, 0.06, z + facing * 0.006));
    B.add('binSeam', new THREE.BoxGeometry(1.84, 0.004, 0.004), M.t(0, 1.2, z + facing * 0.002));
    // curtains in both aisle openings
    for (const sx of [-1, 1]) {
      const g = new THREE.PlaneGeometry(0.64, 2.03, 56, 6); // overlaps the opening's frame so no light leaks past its edges
      deformCurtain(g);
      B.add('curtain', g, M.t(sx * 1.18, 1.005, z + facing * 0.04));
      B.add('latch', new THREE.BoxGeometry(0.55, 0.015, 0.02), M.t(sx * 1.18, 2.015, z + facing * 0.04));
    }
  };
  bulk(Z0, 1);
  bulk(Z1, -1);

  // ---- assemble: left side batch + mirrored copy for the right
  const pathStrip = new THREE.MeshStandardMaterial({ color: '#2c2e2c', roughness: 0.6, emissive: new THREE.Color('#d6e3c4'), emissiveIntensity: 0.045 });
  // the cove above the windows catches a hidden uplight from the lip: same lining material,
  // plus a warm emission that fades with height
  const coveGlow = (mats.lining as THREE.MeshStandardMaterial).clone();
  coveGlow.onBeforeCompile = (sh) => {
    sh.uniforms.uLipY = { value: COVE_LIP_Y };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWy = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy;\nuniform float uLipY;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.78, 0.55) * (0.16 * exp(-max(vWy - uLipY, 0.0) / 0.07) + 0.07 * exp(-max(vWy - uLipY, 0.0) / 0.3));');
  };
  coveGlow.customProgramCacheKey = () => 'coveGlow';
  const allMats: Record<string, THREE.Material> = { ...mats, coveWash, coveUp, signs: signMaterial, pathStrip, coveGlow };
  const sideGroupL = side.build(allMats);
  const mirrored = new Batcher();
  sideGroupL.children.forEach((c) => {
    const mesh = c as THREE.Mesh;
    mirrored.add(mesh.userData.matKey, mesh.geometry, MIRROR_X);
  });
  group.add(sideGroupL);
  group.add(mirrored.build(allMats));
  group.add(leftBatch.build(allMats));
  group.add(B.build(allMats));
  group.add(ourGlass, otherGlass);

  const O = liningPoint(WINDOW_Z0, WINDOW_CY, 0);
  return {
    group, ourGlass, otherGlass, glassMaterial, ourGlassMaterial, dimmer, dimmerLeds, readingLenses, fixtures,
    coveMaterials: [coveWash, coveUp], signMaterial,
    windowCenter: O, windowNormal: v3(O.x, WINDOW_CY - YC, 0).normalize(),
  };
}

/** Point on a superellipse along a given direction from its centre. */
function seRay(a: number, b: number, n: number, dir: THREE.Vector2): THREE.Vector2 {
  const r = Math.pow(Math.pow(Math.abs(dir.x / a), n) + Math.pow(Math.abs(dir.y / b), n), -1 / n);
  return v2(dir.x * r, dir.y * r);
}

/**
 * Sample directions around a window so the outer ring walks the bay rectangle
 * perimeter *including its exact corners* (otherwise chords cut the corners and
 * leave gaps), while staying roughly uniform in angle for the hole.
 */
function bayDirections(halfZ: number, up: number, down: number, n: number) {
  const corners = [
    Math.atan2(up, halfZ), Math.atan2(up, -halfZ), Math.atan2(-down, -halfZ), Math.atan2(-down, halfZ),
  ].map((a) => (a + Math.PI * 2) % (Math.PI * 2));
  const angles: number[] = [];
  for (let i = 0; i < n; i++) angles.push((i / n) * Math.PI * 2);
  // replace the nearest sample with each exact corner angle
  for (const c of corners) {
    let best = 0, bd = 1e9;
    angles.forEach((a, i) => { const d = Math.abs(a - c); if (d < bd) { bd = d; best = i; } });
    angles[best] = c;
  }
  angles.sort((x, y) => x - y);
  return angles.map((t) => {
    const c = Math.cos(t), s = Math.sin(t);
    const tz = Math.abs(c) > 1e-9 ? halfZ / Math.abs(c) : 1e9;
    const ty = s > 1e-9 ? up / s : s < -1e-9 ? down / -s : 1e9;
    const tt = Math.min(tz, ty);
    return { dir: v2(c, s), rect: v2(c * tt, s * tt) };
  });
}

function deformCurtain(g: THREE.PlaneGeometry) {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const fold = Math.sin((x + 0.32) * Math.PI * 2 / 0.085) * 0.022 * (0.75 + 0.25 * Math.sin(y * 2.3));
    p.setZ(i, fold);
  }
  g.computeVertexNormals();
}

// ------------------------------------------------------------------- glass
const glassVert = /* glsl */ `
  attribute float aDim;
  varying vec2 vUv; varying vec3 vWorld; varying vec3 vN; varying float vDim;
  void main(){
    vUv = uv; vDim = aDim;
    vec4 w = modelMatrix * vec4(position,1.0);
    vWorld = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const glassFrag = /* glsl */ `
  uniform float uDim; uniform float uUseUniform; uniform vec3 uRefl; uniform float uTime;
  uniform float uRain; uniform float uFlash; uniform float uReflScale;
  varying vec2 vUv; varying vec3 vWorld; varying vec3 vN; varying float vDim;
  float h21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  // rain on the outer pane: small beads, and thin streaks the airflow drags aft (toward -u)
  float rain(vec2 uv, float t){
    float acc = 0.0;
    vec2 q = uv * vec2(14.0, 24.0);
    vec2 id = floor(q);
    if (h21(id) < 0.35) {
      vec2 f = fract(q) - (0.25 + 0.5 * vec2(h21(id + 3.0), h21(id + 7.0)));
      acc += smoothstep(0.09, 0.03, length(f * vec2(1.0, 1.4))) * 0.6;
    }
    float rows = 46.0;
    float ry = uv.y * rows; float rid = floor(ry);
    float on = step(h21(vec2(rid, 5.0)), 0.45);
    float sp = 0.35 + 0.5 * h21(vec2(rid, 9.0));
    float x = fract(uv.x * 0.9 + t * sp + h21(vec2(rid, 13.0)));
    float seg = smoothstep(0.0, 0.05, x) * smoothstep(0.32, 0.12, x);
    float thin = smoothstep(0.18, 0.0, abs(fract(ry) - 0.5));
    acc += on * seg * thin * 0.8;
    return clamp(acc, 0.0, 1.0);
  }
  void main(){
    float dim = mix(vDim, uDim, uUseUniform);
    vec3 V = normalize(cameraPosition - vWorld);
    float ndv = abs(dot(V, normalize(vN)));
    float fres = pow(1.0 - ndv, 4.0);
    // electrochromic gel tints toward a deep blue-violet
    vec3 tint = mix(vec3(0.02,0.03,0.07), vec3(0.004,0.006,0.022), dim);
    float a = 0.035 + dim * 0.93;
    // soft reflection of the warm cabin: brighter toward the lower edge, plus a faint diagonal sheen
    float low = smoothstep(0.75, 0.0, vUv.y);
    vec3 refl = uRefl * (0.003 + 0.010 * low + 0.10 * fres) * uReflScale;
    vec3 col = tint * a + refl;
    if (uRain > 0.001) {
      float r = rain(vUv, uTime) * uRain * (1.0 - dim * 0.8);
      // beads catch the warm cabin light and any lightning, and darken the view behind them a little
      col += (uRefl * 0.022 + vec3(0.5, 0.55, 0.75) * uFlash * 0.3) * r;
      a = min(1.0, a + r * 0.25);
      col += vec3(0.01, 0.012, 0.016) * uRain;
      a = min(1.0, a + 0.05 * uRain);
    }
    gl_FragColor = vec4(col, a);
  }`;

function glassGeometry(): THREE.BufferGeometry {
  // A flat superellipse disc in the window's local frame (built at the origin)
  const n = 72;
  const pos: number[] = [0, 0, 0], uv: number[] = [0.5, 0.5], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const se = superellipse(WIN.glassA + 0.004, WIN.glassB + 0.004, WIN.exp, (i / n) * Math.PI * 2);
    pos.push(se.x, se.y, 0);
    uv.push(0.5 + se.x / (2 * WIN.glassA), 0.5 + se.y / (2 * WIN.glassB));
  }
  for (let i = 0; i < n; i++) idx.push(0, 1 + i, 1 + ((i + 1) % n));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function glassMatrix(zw: number, mirror: boolean) {
  const O = liningPoint(zw, WINDOW_CY, 0);
  const nrm = v3(O.x, WINDOW_CY - YC, 0).normalize();
  const dxdy = (WINDOW_CY - YC) / Math.sqrt(R * R - (WINDOW_CY - YC) ** 2);
  const Ty = v3(dxdy, 1, 0).normalize();
  const Tz = v3(0, 0, 1);
  const Nin = nrm.clone().negate(); // faces cabin
  const pos = O.clone().addScaledVector(nrm, WIN.glassDepth);
  // local x -> world z, local y -> Ty, local z -> inward normal
  const basis = new THREE.Matrix4().makeBasis(Tz.clone().multiplyScalar(-1), Ty, Nin);
  // ensure right-handed: (-Tz) x Ty should equal Nin
  const m = basis.setPosition(pos);
  if (mirror) m.premultiply(MIRROR_X);
  return m;
}

function buildGlass() {
  const mk = (useUniform: number) => new THREE.ShaderMaterial({
    vertexShader: glassVert, fragmentShader: glassFrag, transparent: true, depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      uDim: { value: 0 }, uUseUniform: { value: useUniform }, uRefl: { value: new THREE.Color('#ffcf9a') }, uTime: { value: 0 },
      uRain: { value: 0 }, uFlash: { value: 0 }, uReflScale: { value: 1 },
    },
  });
  const glassMaterial = mk(0), ourGlassMaterial = mk(1);
  const base = glassGeometry();
  const parts: THREE.BufferGeometry[] = [];
  // Neighbours' windows: a few already dimmed for the night
  const dims = [0.85, 0.55, 1.0, 0.0, 0.0, 0.25, 0.95, 0.7, 1.0, 0.4];
  let k = 0;
  for (const mirror of [false, true]) for (const zw of WINDOW_ZS) {
    if (!mirror && Math.abs(zw - WINDOW_Z0) < 1e-3) continue;
    const g = base.clone().applyMatrix4(glassMatrix(zw, mirror));
    const d = dims[k++ % dims.length];
    g.setAttribute('aDim', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(d), 1));
    parts.push(g);
  }
  // merge manually (index-aware)
  const merged = mergeIndexed(parts);
  const otherGlass = new THREE.Mesh(merged, glassMaterial);
  otherGlass.name = 'glass:others';
  const og = base.clone().applyMatrix4(glassMatrix(WINDOW_Z0, false));
  og.setAttribute('aDim', new THREE.Float32BufferAttribute(new Float32Array(og.getAttribute('position').count), 1));
  const ourGlass = new THREE.Mesh(og, ourGlassMaterial);
  ourGlass.name = 'glass:ours';
  for (const m of [ourGlass, otherGlass]) { m.layers.set(1); m.renderOrder = 5; }
  return { ourGlass, otherGlass, glassMaterial, ourGlassMaterial };
}

function mergeIndexed(parts: THREE.BufferGeometry[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], dim: number[] = [], idx: number[] = [];
  let off = 0;
  for (const g of parts) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'), d = g.getAttribute('aDim');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u.getX(i), u.getY(i)); dim.push(d.getX(i));
    }
    const ix = g.index!;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
    off += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aDim', new THREE.Float32BufferAttribute(dim, 1));
  g.setIndex(idx);
  return g;
}
