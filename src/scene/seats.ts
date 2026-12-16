import * as THREE from 'three';
import { Batcher, v2, v3, roundPolyline, extrudeSide, rbox, tube, deform, normalizeForMerge, M } from './geom';
import type { MatLib } from './materials';
import {
  ROWS, LEFT_PAIR, CENTER_TRIPLE, CUSHION_W, CONSOLE_W, ARMREST_TOP,
} from '../core/constants';

/**
 * Premium-economy seat, modelled after a Collins MiQ-style recliner.
 * Local frame: x across the seat (centre 0), z along the cabin with z = 0
 * at the cushion/back junction, y up from the floor.
 */

// Shell side profile (shape.x = z, shape.y = y)
const SHELL_PTS = [
  v2(0.035, 0.4), v2(0.19, 1.06), v2(0.205, 1.13), v2(0.255, 1.155), v2(0.3, 1.13),
  v2(0.305, 1.02), v2(0.29, 0.86), v2(0.255, 0.68), v2(0.2, 0.5), v2(0.165, 0.4), v2(0.11, 0.37),
];
const SHELL_R = [0.02, 0.02, 0.04, 0.03, 0.04, 0.05, 0.1, 0.1, 0.06, 0.04, 0.03];

/** Rear face of the shell (z as a function of y), used to place IFE and pocket. */
export function shellRearZ(y: number): number {
  const pts = [v2(0.305, 1.02), v2(0.29, 0.86), v2(0.255, 0.68), v2(0.2, 0.5), v2(0.165, 0.4)];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (y <= a.y && y >= b.y) { const t = (y - b.y) / (a.y - b.y); return b.x + (a.x - b.x) * t; }
  }
  return y > 1.02 ? 0.305 : 0.165;
}
/** Front face line of the shell (where the back cushion attaches). */
const frontZ = (y: number) => 0.035 + (y - 0.4) * ((0.19 - 0.035) / (1.06 - 0.4));

const WRAP = 0.045; // plan-view wrap: shell edges sit forward of the centre
const wrap = (halfW: number) => (p: THREE.Vector3) => { const u = p.x / halfW; p.z -= WRAP * u * u; };
/**
 * Rendered shell rear surface z at seat-local (x, y), with the plan-view wrap
 * (y below the lift zone). The extruded shell's bevel sits ~19 mm forward of
 * the nominal profile; measured by raycast against the built geometry.
 */
const SHELL_BEVEL_INSET = 0.019;
export function pocketZ(x: number, y: number): number { const u = x / 0.25; return shellRearZ(y) - WRAP * u * u - SHELL_BEVEL_INSET; }
/** Literature pocket opening and the safety card tucked in it (seat-local). */
export const POCKET = { y0: 0.43, y1: 0.66, halfW: 0.19 };
/** Pocket panel front, measured aft of the shell rear face, at fraction t of its height (0 bottom, 1 top). */
export const POCKET_FRONT = (t: number) => 0.016 + 0.014 * t;
// z: offset out from the shell surface (it used to sit partly inside the shell, which hid its lower half)
export const SAFETY_CARD = { x: 0.118, y: 0.66, w: 0.1, h: 0.15, z: 0.02 };
/** Seat 9B's card: lower in the pocket, only its top edge showing. */
const SAFETY_CARD_LOW_Y = 0.615;
/** The (already placed) card geometry slid down to SAFETY_CARD_LOW_Y, keeping to the shell's rear face. */
let lowCardGeo: THREE.BufferGeometry | null = null;
function lowCard(g: THREE.BufferGeometry) {
  const x = SAFETY_CARD.x, y0 = SAFETY_CARD.y, y1 = SAFETY_CARD_LOW_Y;
  return (lowCardGeo ??= g.clone().translate(0, y1 - y0, pocketZ(x, y1) - pocketZ(x, y0)));
}
/**
 * Every other seat's card: about one pocket in six has none, and the rest sit a little differently:
 * pushed down 0-5 cm, slid sideways, tilted a few degrees. Seeded by the seat label, so it is the
 * same on every visit. 9A (yours, with a hitbox) and 9B (handled above) keep their own placement.
 */
function seatHash(label: string) { let h = 2166136261; for (const ch of label) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => ((h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0) / 4294967296); }
function variedCard(g: THREE.BufferGeometry, label: string): THREE.BufferGeometry | null {
  const r = seatHash(label);
  if (r() < 0.17) return null;
  const dy = -r() * 0.05, dx = (r() - 0.65) * 0.08, roll = (r() - 0.5) * 0.12;
  const x0 = SAFETY_CARD.x, y0 = SAFETY_CARD.y, z0 = pocketZ(x0, y0) + SAFETY_CARD.z;
  const x1 = x0 + dx, y1 = y0 + dy;
  return g.clone().translate(-x0, -y0, -z0).rotateZ(roll).translate(x1, y1, pocketZ(x1, y1) + SAFETY_CARD.z);
}
/** Placement of a safety card centred at height y, lying on the shell's rear face (whose top leans aft). */
function cardMatrix(y: number) {
  const ang = Math.atan2(shellRearZ(0.66) - shellRearZ(0.5), 0.16);
  return M.trs(v3(SAFETY_CARD.x, y, pocketZ(SAFETY_CARD.x, y) + SAFETY_CARD.z), new THREE.Euler(ang, 0.0, 0.02));
}

/**
 * Seat-back height. The shell is modelled at a base height (top 1.155 m) and
 * then lifted: everything above LIFT_Y1 rises rigidly by SEAT_LIFT, with a
 * smooth stretch between LIFT_Y0 and LIFT_Y1 (through the back cushion, below
 * the IFE and above the literature pocket). Final shell top: ~1.25 m.
 */
export const SEAT_LIFT = 0.095;
const LIFT_Y0 = 0.67, LIFT_Y1 = 0.84;
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Base (as-modelled) height -> final height. */
export function liftY(y: number): number {
  if (y <= LIFT_Y0) return y;
  if (y >= LIFT_Y1) return y + SEAT_LIFT;
  const t = (y - LIFT_Y0) / (LIFT_Y1 - LIFT_Y0);
  return y + SEAT_LIFT * smooth(t);
}
function liftSlope(y: number): number {
  if (y <= LIFT_Y0 || y >= LIFT_Y1) return 1;
  const t = (y - LIFT_Y0) / (LIFT_Y1 - LIFT_Y0);
  return 1 + SEAT_LIFT * 6 * t * (1 - t) / (LIFT_Y1 - LIFT_Y0);
}
function liftGeometry(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = liftSlope(y);
    p.setY(i, liftY(y));
    if (k !== 1) { v.fromBufferAttribute(n, i); v.y /= k; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  }
}

const IFE_Y0 = 0.955; // as modelled
export const IFE = { w: 0.296, h: 0.167, y: IFE_Y0 + SEAT_LIFT, tiltDeg: 12 };

interface SeatGeos { [k: string]: { key: string; g: THREE.BufferGeometry; m?: THREE.Matrix4 }[] }

let seatCache: SeatGeos | null = null;

function seatGeometries(): SeatGeos {
  if (seatCache) return seatCache;
  const parts: { key: string; g: THREE.BufferGeometry; m?: THREE.Matrix4 }[] = [];
  const add = (key: string, g: THREE.BufferGeometry, m?: THREE.Matrix4) => parts.push({ key, g, m });

  // --- back shell
  {
    const pts = roundPolyline(SHELL_PTS, SHELL_R, 5, true);
    const shape = new THREE.Shape(pts);
    const g = extrudeSide(shape, 0.5, 0.02, 4);
    deform(g, wrap(0.25));
    add('shell', g);
    // champagne trim cap along the top edge
    const trimPts = roundPolyline([v2(0.2, 1.128), v2(0.255, 1.157), v2(0.3, 1.133)], 0.03, 5);
    const trimShape = new THREE.Shape([...trimPts, ...trimPts.slice().reverse().map((p) => v2(p.x, p.y - 0.008))]);
    const tg = extrudeSide(trimShape, 0.44, 0.003, 1);
    deform(tg, (p) => { p.y += 0.002; wrap(0.25)(p); });
    add('champagne', tg);
  }
  // --- back cushion: three upholstered panels (lumbar, mid, head) with seams between
  const panel = (y0: number, y1: number, t0: number, t1: number, w: number, bulge: number) => {
    const n = 8;
    const front: THREE.Vector2[] = [], back: THREE.Vector2[] = [];
    for (let i = 0; i <= n; i++) {
      const y = y0 + (y1 - y0) * (i / n);
      const s = Math.sin(Math.PI * (i / n));
      const t = t0 + (t1 - t0) * (i / n) + bulge * s;
      front.push(v2(frontZ(y) - t, y));
      back.push(v2(frontZ(y) + 0.01, y));
    }
    const shape = new THREE.Shape([...back, ...front.reverse()]);
    const g = extrudeSide(shape, w, 0.022, 4);
    deform(g, wrap(0.25));
    return g;
  };
  add('leather', panel(0.465, 0.7, 0.06, 0.055, 0.44, 0.022));
  add('leather', panel(0.708, 0.915, 0.05, 0.045, 0.44, 0.012));
  add('leatherDark', panel(0.925, 1.118, 0.05, 0.045, 0.36, 0.015));
  // stitched seams: thin light lines across the panel joins
  for (const y of [0.703, 0.92]) {
    const g = rbox(0.4, 0.003, 0.004, 0.001, 1);
    deform(g, wrap(0.25), false);
    add('stitch', g, M.t(0, y, frontZ(y) - 0.05));
  }

  // --- seat pan cushion and its molded base
  {
    const prof = roundPolyline([
      v2(-0.5, 0.33), v2(-0.515, 0.41), v2(-0.47, 0.455), v2(-0.06, 0.445), v2(0.02, 0.43), v2(0.03, 0.34),
    ], [0.02, 0.04, 0.04, 0.03, 0.02, 0.02], 5, true);
    const g = extrudeSide(new THREE.Shape(prof), CUSHION_W, 0.025, 4);
    add('leather', g);
    add('stitch', rbox(0.42, 0.003, 0.003, 0.001, 1), M.t(0, 0.451, -0.38));
    add('shell', rbox(0.47, 0.06, 0.47, 0.015, 2), M.t(0, 0.305, -0.24));
    // leg rest (stowed), hanging from the cushion front
    const lr = roundPolyline([v2(-0.49, 0.33), v2(-0.47, 0.13), v2(-0.43, 0.13), v2(-0.45, 0.33)], 0.012, 3, true);
    add('leather', extrudeSide(new THREE.Shape(lr), 0.42, 0.012, 2));
  }

  // --- IFE: bezel + screen recess on the shell rear, tilted up toward the passenger behind
  {
    const tilt = -IFE.tiltDeg * Math.PI / 180;
    const zc = shellRearZ(IFE_Y0) - 0.002;
    const m = M.trs(v3(0, IFE_Y0, zc), new THREE.Euler(tilt, 0, 0));
    add('bezel', rbox(0.336, 0.206, 0.03, 0.014, 3), m);
    // under-screen USB port + jack
    add('black', new THREE.BoxGeometry(0.014, 0.006, 0.004), M.t(-0.03, IFE_Y0 - 0.118, shellRearZ(IFE_Y0 - 0.118) + 0.004));
    add('black', new THREE.CylinderGeometry(0.003, 0.003, 0.004, 8).rotateX(Math.PI / 2), M.t(0.03, IFE_Y0 - 0.118, shellRearZ(IFE_Y0 - 0.118) + 0.004));
    // grab handle near the top of the shell's rear face, set just into it: higher up, the
    // shell's top curves forward and a handle there hangs in the air behind it
    add('shellLight', rbox(0.07, 0.016, 0.02, 0.007, 2), M.t(0, 1.1, 0.287));
  }

  // --- literature pocket with a tucked safety card
  {
    const y0 = 0.43, y1 = 0.66;
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 6; i++) { const y = y0 + (y1 - y0) * (i / 6); pts.push(v2(shellRearZ(y) + POCKET_FRONT(i / 6), y)); }
    const back = pts.map((p) => v2(p.x - 0.012, p.y)).reverse();
    const g = extrudeSide(new THREE.Shape([...pts, ...back]), 0.38, 0.006, 2);
    deform(g, wrap(0.25), true);
    add('pocket', g);
    add('shellLight', rbox(0.38, 0.012, 0.016, 0.005, 2), M.t(0, y1, shellRearZ(y1) + POCKET_FRONT(1) - 0.004));
    const card = new THREE.PlaneGeometry(SAFETY_CARD.w, SAFETY_CARD.h);
    add('card', card, cardMatrix(SAFETY_CARD.y)); // lies on the rear face, whose top leans aft
  }

  // --- stowed footrest under the seat (for the passenger behind)
  add('frameDark', rbox(0.34, 0.022, 0.1, 0.008, 2), M.trs(v3(0, 0.2, 0.14), new THREE.Euler(-0.9, 0, 0)));
  add('leatherDark', rbox(0.32, 0.012, 0.08, 0.005, 2), M.trs(v3(0, 0.21, 0.155), new THREE.Euler(-0.9, 0, 0)));
  // its hinge arms, up into the base of the seat back (it hung in mid-air without them)
  for (const s of [-1, 1]) add('frameDark', tube(v3(s * 0.165, 0.19, 0.13), v3(s * 0.165, 0.39, 0.1), 0.008, 8));
  add('frameDark', tube(v3(-0.165, 0.39, 0.1), v3(0.165, 0.39, 0.1), 0.008, 8));

  // --- seatbelt halves lying on the cushion (empty seats)
  add('frameDark', rbox(0.035, 0.008, 0.16, 0.004, 2), M.trs(v3(-0.19, 0.456, -0.12), new THREE.Euler(0, 0.25, 0)));
  add('frameDark', rbox(0.035, 0.008, 0.16, 0.004, 2), M.trs(v3(0.19, 0.456, -0.12), new THREE.Euler(0, -0.25, 0)));
  add('frame', rbox(0.04, 0.01, 0.05, 0.004, 2), M.t(-0.16, 0.458, -0.2));

  // bake each part's placement, then raise the back to its final height
  const baked = parts.map((p) => {
    const g = normalizeForMerge(p.g.clone());
    if (p.m) g.applyMatrix4(p.m);
    liftGeometry(g);
    return { key: p.key, g };
  });
  seatCache = { seat: baked };
  return seatCache;
}

/** Outer (window or aisle) armrest. */
function outerArm(b: Batcher, x: number, z0: number) {
  b.add('leatherDark', rbox(0.056, 0.042, 0.47, 0.018, 3), M.t(x, ARMREST_TOP - 0.021, z0 - 0.13));
  b.add('stitch', new THREE.BoxGeometry(0.003, 0.002, 0.43), M.t(x, ARMREST_TOP + 0.0005, z0 - 0.13));
  b.add('shell', rbox(0.05, 0.25, 0.36, 0.012, 2), M.t(x, ARMREST_TOP - 0.165, z0 - 0.09));
  b.add('champagne', rbox(0.05, 0.035, 0.02, 0.008, 2), M.t(x, ARMREST_TOP - 0.03, z0 - 0.365));
}

/**
 * Centre console between paired seats: two padded armrests over a dark body,
 * a champagne forward housing with drink surface and two tray-arm slots.
 * `trayDeployedSide` hides the left slot cover when the tray is out.
 */
export function centerConsole(b: Batcher, xc: number, z0: number) {
  for (const s of [-1, 1]) {
    b.add('leatherDark', rbox(0.057, 0.042, 0.4, 0.018, 3), M.t(xc + s * 0.031, ARMREST_TOP - 0.021, z0 - 0.11));
    b.add('stitch', new THREE.BoxGeometry(0.003, 0.002, 0.36), M.t(xc + s * 0.031, ARMREST_TOP + 0.0005, z0 - 0.11));
  }
  b.add('console', rbox(CONSOLE_W, 0.25, 0.42, 0.014, 2), M.t(xc, 0.5, z0 - 0.1));
  // forward housing: side profile with a rounded nose
  const prof = roundPolyline([
    v2(-0.29, 0.395), v2(-0.29, 0.614), v2(-0.5, 0.614), v2(-0.545, 0.58), v2(-0.55, 0.42), v2(-0.52, 0.395),
  ], [0.01, 0.01, 0.025, 0.03, 0.03, 0.01], 5, true);
  const hg = extrudeSide(new THREE.Shape(prof), CONSOLE_W, 0.01, 3);
  b.add('champagne', hg, M.t(xc, 0, z0));
  // recessed drink surface and its shadow gap
  b.add('black', rbox(0.072, 0.004, 0.152, 0.01, 2), M.t(xc, 0.6145, z0 - 0.445));
  b.add('drink', rbox(0.066, 0.004, 0.146, 0.009, 2), M.t(xc, 0.6155, z0 - 0.445));
  // tray-arm slots either side of the drink surface
  for (const s of [-1, 1]) b.add('black', new THREE.BoxGeometry(0.01, 0.003, 0.16), M.t(xc + s * 0.052, 0.615, z0 - 0.44));
  // headphone jack + seat controls on the inboard face
  b.add('black', new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 8).rotateZ(Math.PI / 2), M.t(xc - CONSOLE_W / 2 - 0.001, 0.58, z0 - 0.2));
  b.add('shellLight', rbox(0.004, 0.012, 0.03, 0.002, 1), M.t(xc - CONSOLE_W / 2 - 0.001, 0.6, z0 - 0.07));
  b.add('shellLight', rbox(0.004, 0.012, 0.03, 0.002, 1), M.t(xc + CONSOLE_W / 2 + 0.001, 0.6, z0 - 0.07));
}

/** Seat-pair or triple leg assemblies anchored in the floor tracks. */
function legs(b: Batcher, trackXs: number[], x0: number, x1: number, z0: number) {
  for (const x of trackXs) {
    b.add('frame', tube(v3(x, 0.02, z0 - 0.44), v3(x, 0.3, z0 - 0.4), 0.017, 10));
    b.add('frame', tube(v3(x, 0.02, z0 + 0.2), v3(x, 0.3, z0 - 0.06), 0.017, 10));
    b.add('frame', rbox(0.03, 0.03, 0.7, 0.008, 2), M.t(x, 0.018, z0 - 0.12));
    b.add('frameDark', rbox(0.045, 0.025, 0.06, 0.006, 2), M.t(x, 0.014, z0 - 0.44));
    b.add('frameDark', rbox(0.045, 0.025, 0.06, 0.006, 2), M.t(x, 0.014, z0 + 0.2));
    // diagonal brace
    b.add('frame', tube(v3(x, 0.05, z0 - 0.4), v3(x, 0.28, z0 + 0.0), 0.009, 8));
  }
  for (const zz of [z0 - 0.4, z0 - 0.06]) b.add('frame', tube(v3(x0, 0.3, zz), v3(x1, 0.3, zz), 0.024, 12));
  // electronics box under the seat (IFE seat box)
  b.add('frameDark', rbox(0.2, 0.09, 0.24, 0.01, 2), M.t(trackXs[trackXs.length - 1] - 0.18, 0.06, z0 - 0.15));
}

export interface SeatBuild {
  group: THREE.Group;
  ifeSlots: { seat: string; matrix: THREE.Matrix4 }[];
  /** Back surface matrix for each seat . */
  seatFrames: Map<string, THREE.Matrix4>;
}

export function buildSeats(mats: MatLib): SeatBuild {
  const b = new Batcher();
  const parts = seatGeometries().seat;
  const ifeSlots: { seat: string; matrix: THREE.Matrix4 }[] = [];
  const seatFrames = new Map<string, THREE.Matrix4>();
  const placeSeat = (label: string, x: number, z0: number) => {
    const T = M.t(x, 0, z0);
    for (const p of parts) {
      // 9B's card (the seat to the right) sits further down in its pocket, behind the sketchbook and guidebook
      if (p.key === 'card' && label === '9B') { b.add(p.key, lowCard(p.g), T); continue; }
      if (p.key === 'card' && label !== '9A') { const v = variedCard(p.g, label); if (v) b.add(p.key, v, T); continue; }
      b.add(p.key, p.g, p.m ? T.clone().multiply(p.m) : T);
    }
    const tilt = -IFE.tiltDeg * Math.PI / 180;
    ifeSlots.push({ seat: label, matrix: T.clone().multiply(M.trs(v3(0, IFE.y, shellRearZ(IFE_Y0) + 0.0145), new THREE.Euler(tilt, 0, 0))) });
    seatFrames.set(label, T);
  };

  for (const row of ROWS) {
    const z = row.z;
    const L = row.label;
    // left pair (A, B)
    placeSeat(`${L}A`, LEFT_PAIR.a, z);
    placeSeat(`${L}B`, LEFT_PAIR.b, z);
    outerArm(b, LEFT_PAIR.wallArm, z);
    outerArm(b, LEFT_PAIR.aisleArm, z);
    centerConsole(b, LEFT_PAIR.consoleX, z);
    legs(b, [-2.47, -1.62], LEFT_PAIR.wallArm, LEFT_PAIR.aisleArm, z);
    // right pair (H, J) mirrored positions
    placeSeat(`${L}H`, -LEFT_PAIR.b, z);
    placeSeat(`${L}J`, -LEFT_PAIR.a, z);
    outerArm(b, -LEFT_PAIR.wallArm, z);
    outerArm(b, -LEFT_PAIR.aisleArm, z);
    centerConsole(b, -LEFT_PAIR.consoleX, z);
    legs(b, [1.62, 2.47], -LEFT_PAIR.aisleArm, -LEFT_PAIR.wallArm, z);
    // centre triple (D, E, F)
    placeSeat(`${L}D`, CENTER_TRIPLE.d, z);
    placeSeat(`${L}E`, CENTER_TRIPLE.e, z);
    placeSeat(`${L}F`, CENTER_TRIPLE.f, z);
    for (const x of CENTER_TRIPLE.consoles) centerConsole(b, x, z);
    for (const x of CENTER_TRIPLE.arms) outerArm(b, x, z);
    legs(b, [-0.66, 0.66], CENTER_TRIPLE.arms[0], CENTER_TRIPLE.arms[1], z);
  }
  const group = b.build(mats as any);
  group.name = 'seats';
  return { group, ifeSlots, seatFrames };
}
