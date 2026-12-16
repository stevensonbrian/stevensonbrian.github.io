import * as THREE from 'three';
import type { Workspace } from './workspace';
import { TRAY } from './workspace';

/**
 * Stow / deploy choreography for the armrest tray.
 *
 * A single scalar `s` runs 0 (deployed) -> 1 (stowed); every part is a pure
 * function of it, so reversing is just running the same timeline backwards:
 *   1. laptop lid closes
 *   2. laptop and earbud case move onto the empty seat (10B)
 *   3. the outboard tray leaf folds over onto the inboard leaf
 *   4. the folded pack swings upright about its inboard edge
 *   5. and drops into the centre armrest
 */
export class TrayMotion {
  s = 0;
  target = 0;
  private readonly foldPivot = new THREE.Group();
  private readonly packPivot = new THREE.Group();
  private readonly seam: THREE.Object3D | null;
  private readonly lidOpen: number;
  private readonly screenLightBase: number;
  private readonly keyGlowBase: number;
  private readonly from: { laptop: Pose; earbuds: Pose };
  private readonly to: { laptop: Pose; earbuds: Pose };
  private readonly packPivotY: number;
  /** keeps the support arm hanging straight down while the pack stands up, so it ends inside the armrest */
  private readonly armPivot = new THREE.Group();

  constructor(private ws: Workspace, neighbourSeat: THREE.Matrix4) {
    const tray = ws.tray;
    tray.updateMatrixWorld(true);
    const w = TRAY.x1 - TRAY.x0;
    // pivots: fold hinge on the seam's top edge, pack hinge on the inboard bottom edge
    this.packPivot.position.set(w / 2, 0, 0);
    tray.add(this.packPivot);
    this.packPivot.updateMatrixWorld(true);
    this.packPivotY = this.packPivot.position.y;
    this.foldPivot.position.set(0, TRAY.t, 0);
    tray.add(this.foldPivot);
    this.foldPivot.updateMatrixWorld(true);
    this.foldPivot.attach(ws.trayHalves[0]);
    // the seam shadow is a thin dark strip: find it before re-parenting
    this.seam = tray.children.find((c) => (c as THREE.Mesh).isMesh && (c as THREE.Mesh).geometry.type === 'BoxGeometry'
      && Math.abs(((c as THREE.Mesh).geometry as THREE.BoxGeometry).parameters.width - 0.003) < 1e-6) ?? null;
    for (const c of [...tray.children]) if (c !== this.packPivot) this.packPivot.attach(c);
    // the arm swings about the knuckle it hangs from
    this.armPivot.position.copy(ws.trayArm.knuckle.position);
    this.packPivot.add(this.armPivot);
    this.armPivot.updateMatrixWorld(true);
    this.armPivot.attach(ws.trayArm.arm);

    this.lidOpen = ws.lid.rotation.x;
    this.screenLightBase = ws.screenLight.intensity;
    this.keyGlowBase = ws.keyGlow.emissiveIntensity;

    const pose = (o: THREE.Object3D): Pose => ({ p: o.position.clone(), q: o.quaternion.clone() });
    this.from = { laptop: pose(ws.laptop), earbuds: pose(ws.earbuds) };
    // resting on the empty seat cushion of 10B (cushion top ~0.476 m there, measured by raycast), clear of the belt buckle
    // and in front of the backpack leaning on that seat (offDuty.ts)
    const lp = new THREE.Vector3(-0.02, 0.4765, -0.42).applyMatrix4(neighbourSeat);
    const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.085, 0));
    // earbud case on the closed lid, near its front-right corner
    const closedTop = 0.0155 + 0.0049;
    const ep = new THREE.Vector3(0.085, closedTop, 0.05).applyQuaternion(lq).add(lp);
    const eq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.5, 0));
    this.to = { laptop: { p: lp, q: lq }, earbuds: { p: ep, q: eq } };
  }

  get moving() { return Math.abs(this.s - this.target) > 1e-4; }
  get deployed() { return this.s < 1e-4 && this.target === 0; }
  get stowed() { return this.s > 1 - 1e-4; }
  /** 0..1 how open the laptop lid is (1 = working position). */
  get lidOpenness() { return 1 - phase(this.s, 0, 0.18); }
  /** How much of the tray is out (for the bounce light it feeds). */
  get trayPresence() { return 1 - phase(this.s, 0.5, 0.86); }

  toggle() { this.target = this.target > 0.5 ? 0 : 1; }

  update(dt: number, reducedMotion: boolean) {
    const dur = reducedMotion ? 0.9 : 3.4;
    const step = dt / dur;
    this.s += THREE.MathUtils.clamp(this.target - this.s, -step, step);
    this.apply();
  }

  apply() {
    const s = this.s, ws = this.ws;
    // 1. lid
    const lid = phase(s, 0, 0.18);
    ws.lid.rotation.x = THREE.MathUtils.lerp(this.lidOpen, Math.PI / 2 - 0.004, lid);
    ws.screenLight.intensity = this.screenLightBase * (1 - lid);
    ws.keyGlow.emissiveIntensity = this.keyGlowBase * (1 - lid);
    // 2. carry the laptop, then the earbud case, along gentle arcs
    move(ws.laptop, this.from.laptop, this.to.laptop, phase(s, 0.16, 0.5), 0.16);
    move(ws.earbuds, this.from.earbuds, this.to.earbuds, phase(s, 0.22, 0.52), 0.19);
    // 3. fold the outboard leaf over the seam hinge
    const fold = phase(s, 0.5, 0.71);
    this.foldPivot.rotation.z = -Math.PI * fold;
    if (this.seam) this.seam.visible = fold < 0.02;
    // 4. swing the pack upright, 5. drop it into the armrest
    const stand = phase(s, 0.71, 0.85), drop = phase(s, 0.85, 1);
    this.packPivot.rotation.z = -Math.PI / 2 * stand;
    this.armPivot.rotation.z = Math.PI / 2 * stand;
    this.packPivot.position.x = (TRAY.x1 - TRAY.x0) / 2 + 0.004 * stand;
    this.packPivot.position.y = this.packPivotY - 0.255 * drop;
    ws.tray.visible = drop < 0.999;
  }
}

interface Pose { p: THREE.Vector3; q: THREE.Quaternion }

function ease(t: number) { return t * t * (3 - 2 * t); }
function phase(s: number, a: number, b: number) { return ease(THREE.MathUtils.clamp((s - a) / (b - a), 0, 1)); }

const _p = new THREE.Vector3();
function move(o: THREE.Object3D, a: Pose, b: Pose, t: number, lift: number) {
  _p.lerpVectors(a.p, b.p, t);
  _p.y += Math.sin(Math.PI * t) * lift;
  o.position.copy(_p);
  o.quaternion.slerpQuaternions(a.q, b.q, t);
}
