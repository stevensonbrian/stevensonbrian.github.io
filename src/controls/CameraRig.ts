import * as THREE from 'three';
import { EYE, FRONT_BULKHEAD_Z, REAR_BULKHEAD_Z } from '../core/constants';

/** where you stand in the left aisle: beside row 10, just behind your seat. The walk stops
 *  short of the curtains at either end, which are only a backdrop up close. */
const AISLE = { x: -1.13, y: 1.6, z: 0.45, zMin: FRONT_BULKHEAD_Z + 1.3, zMax: REAR_BULKHEAD_Z - 1.3 };

const D2R = Math.PI / 180;

export interface FocusPose { position: THREE.Vector3; target: THREE.Vector3; fov?: number }

/**
 * A seated first-person head. The camera hangs from a neck pivot so rotating
 * the head also translates the eyes (natural parallax). Leaning moves the
 * neck inside a clamped "head volume" that keeps the eyes clear of the
 * window wall, the seat ahead and the laptop.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  // current and target angles (degrees). yaw > 0 looks left (toward the window)
  yaw = 0; pitch = 0; tYaw = 0; tPitch = 0;
  lean = 0; tLean = 0; // -0.35 (sit back) .. 1 (lean in)
  readonly home = { yaw: 9, pitch: -15.5, lean: 0 };
  readonly limits = { left: 86, right: -84, up: 70, down: -76 };
  private neck0 = new THREE.Vector3(EYE.x + 0.01, EYE.y - 0.1, EYE.z + 0.085);
  private eyeOffset = new THREE.Vector3(0, 0.1, -0.085);
  private headMin = new THREE.Vector3(-2.52, 0.97, -0.2);
  private headMax = new THREE.Vector3(-2.2, 1.12, 0.1);
  private neck = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  // focus blending
  private focus: FocusPose | null = null;
  private focusW = 0; private tFocusW = 0;
  private freePos = new THREE.Vector3(); private freeQ = new THREE.Quaternion();
  private focusQ = new THREE.Quaternion(); private lookM = new THREE.Matrix4();
  baseFov = 58;
  private focusFov = 50;
  reducedMotion = false;
  time = 0;
  /** Gentle structural vibration and rare light turbulence (disabled for reduced motion). */
  vibration = 1;
  /** 0..1 light chop from the cabin's turbulence episode */
  chop = 0;
  /** standing in the aisle beside row 10 (look anywhere; lean walks along the aisle) */
  inAisle = false;
  private aisleW = 0;
  walkZ = AISLE.z; private tWalkZ = AISLE.z;
  private aisleNeck = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.03, 40);
    this.camera.layers.enable(1);
    this.reset(true);
  }

  setAspect(aspect: number) {
    // keep a ~88 deg horizontal view on landscape, clamp vertical on portrait
    const hfov = 94 * D2R;
    let v = 2 * Math.atan(Math.tan(hfov / 2) / aspect) / D2R;
    // ultrawide screens get a little more height (a slightly wider view) so the seatback screen stays in frame
    v = THREE.MathUtils.clamp(v, aspect > 2 ? 54 : 50, 86);
    this.baseFov = v;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // On narrow (portrait) screens the horizontal view shrinks; turn the home view a little toward
    // the window so a strip of it stays in frame while the screen and laptop stay whole.
    const realH = 2 * Math.atan(Math.tan((v * D2R) / 2) * aspect) / D2R;
    const homeYaw = 9 + THREE.MathUtils.clamp(94 - realH, 0, 50) * 0.18;
    const wasHome = this.isHome;
    this.home.yaw = homeYaw;
    if (wasHome) { this.tYaw = homeYaw; if (!this.started) this.yaw = homeYaw; }
  }
  /** set once the first frame has been drawn, so the initial home snap is instant */
  started = false;

  /** stand up into the aisle (looking forward along it), or sit back down */
  setAisle(on: boolean) {
    if (on === this.inAisle) return;
    this.clearFocus();
    this.inAisle = on;
    if (on) {
      this.tWalkZ = AISLE.z;
      this.tYaw = 0; this.tPitch = -4; this.tLean = 0;
    } else {
      // unwind a full turn so the head turns back the short way, then face the usual view
      const wrap = (a: number) => ((a + 180) % 360 + 360) % 360 - 180;
      this.yaw = wrap(this.yaw);
      this.tYaw = this.home.yaw; this.tPitch = this.home.pitch; this.tLean = this.home.lean;
    }
  }

  reset(instant = false) {
    if (this.inAisle) this.setAisle(false);
    this.tYaw = this.home.yaw; this.tPitch = this.home.pitch; this.tLean = this.home.lean;
    this.clearFocus();
    if (instant) { this.yaw = this.tYaw; this.pitch = this.tPitch; this.lean = this.tLean; this.focusW = 0; }
  }

  look(dYaw: number, dPitch: number) {
    if (this.tFocusW > 0.5 && this.focus) return;
    // standing, you can turn all the way round
    this.tYaw = this.inAisle ? this.tYaw + dYaw : THREE.MathUtils.clamp(this.tYaw + dYaw, this.limits.right, this.limits.left);
    this.tPitch = THREE.MathUtils.clamp(this.tPitch + dPitch, this.limits.down, this.limits.up);
  }
  leanBy(d: number) {
    if (this.inAisle) {
      // walk along the aisle, toward where you are facing
      this.tWalkZ = THREE.MathUtils.clamp(this.tWalkZ - d * 1.8 * Math.cos(this.yaw * D2R), AISLE.zMin, AISLE.zMax);
      return;
    }
    this.tLean = THREE.MathUtils.clamp(this.tLean + d, -0.35, 1); }
  /** standing at either end of the aisle walk */
  get atAisleEnd() { return this.inAisle && (this.walkZ < AISLE.zMin + 0.25 || this.walkZ > AISLE.zMax - 0.25); }
  /** walk along the aisle: + is forward (the way you are facing along it; toward the nose if side-on) */
  walk(d: number) {
    if (!this.inAisle) return;
    const c = Math.cos(this.yaw * D2R), dir = Math.abs(c) < 0.15 ? 1 : Math.sign(c);
    this.tWalkZ = THREE.MathUtils.clamp(this.tWalkZ - d * dir, AISLE.zMin, AISLE.zMax);
  }
  lookAtAngles(yaw: number, pitch: number, lean?: number) {
    if (this.inAisle) this.setAisle(false);
    this.clearFocus();
    this.tYaw = yaw; this.tPitch = pitch;
    if (lean !== undefined) this.tLean = lean;
  }

  setFocus(f: FocusPose | null) {
    if (!f) { this.clearFocus(); return; }
    this.focus = f; this.tFocusW = 1;
    if (f.fov) this.focusFov = f.fov;
  }
  clearFocus() { this.tFocusW = 0; }
  /** jump straight into the focus view (no ease) */
  snapFocus() { if (this.focus) this.focusW = this.tFocusW = 1; }
  get focused() { return this.tFocusW > 0.5 && this.focusW > 0.97; }
  /** 0..1 progress of the move into a focus view */
  get focusProgress() { return this.focusW; }
  get focusing() { return this.tFocusW > 0.5; }
  get isHome() {
    return !this.inAisle && Math.abs(this.tYaw - this.home.yaw) < 0.5 && Math.abs(this.tPitch - this.home.pitch) < 0.5 && Math.abs(this.tLean) < 0.02 && this.tFocusW === 0;
  }

  update(dt: number) {
    this.time += dt;
    const k = 1 - Math.exp(-dt * (this.reducedMotion ? 14 : 6));
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    this.lean += (this.tLean - this.lean) * (1 - Math.exp(-dt * 5));

    // head orientation
    this.euler.set(this.pitch * D2R, this.yaw * D2R, 0, 'YXZ');
    this.freeQ.setFromEuler(this.euler);

    // lean: move the neck along the horizontal look direction (and slightly down when leaning in)
    const fwd = new THREE.Vector3(-Math.sin(this.yaw * D2R), 0, -Math.cos(this.yaw * D2R));
    const leanAmt = this.lean >= 0 ? this.lean * 0.24 : this.lean * 0.12;
    this.neck.copy(this.neck0).addScaledVector(fwd, leanAmt);
    // turning far round: sit up and forward out of the headrest wings, as a person would
    const turn = THREE.MathUtils.smoothstep(Math.abs(this.yaw), 30, 80);
    this.neck.z -= 0.15 * turn;
    this.neck.y += 0.02 * turn;
    this.neck.y -= Math.max(0, this.lean) * 0.07 * (0.5 + 0.5 * Math.max(0, -Math.sin(this.pitch * D2R)));
    this.neck.clamp(this.headMin, this.headMax);
    // standing in the aisle: the neck rises out of the seat and over to the aisle (a slow,
    // stand-up pace), then follows the walk along it
    this.aisleW += ((this.inAisle ? 1 : 0) - this.aisleW) * (1 - Math.exp(-dt * (this.reducedMotion ? 12 : 2.4)));
    if (Math.abs(this.aisleW - (this.inAisle ? 1 : 0)) < 0.001) this.aisleW = this.inAisle ? 1 : 0;
    this.walkZ += (this.tWalkZ - this.walkZ) * (1 - Math.exp(-dt * 3));
    if (this.aisleW > 0) {
      const a = smooth(this.aisleW);
      this.aisleNeck.set(AISLE.x, AISLE.y - 0.1, this.walkZ + 0.085);
      this.neck.lerp(this.aisleNeck, a);
      // rise a little more in the middle of the move, clearing the seat beside you
      this.neck.y += Math.sin(Math.PI * a) * 0.08;
    }
    this.freePos.copy(this.eyeOffset).applyQuaternion(this.freeQ).add(this.neck);

    // subtle airframe vibration + rare soft turbulence
    if (!this.reducedMotion && this.vibration > 0) {
      const t = this.time;
      const v = 0.00025 * this.vibration;
      this.freePos.x += Math.sin(t * 37.1) * v + Math.sin(t * 23.3) * v * 0.6;
      this.freePos.y += Math.sin(t * 41.7 + 1.3) * v;
      // light chop: only while the cabin's turbulence episode runs (the seatbelt sign is on then)
      const c = this.chop;
      if (c > 0.001) {
        this.freePos.y += (Math.sin(t * 2.3) * 0.0035 + Math.sin(t * 5.1 + 0.7) * 0.0012) * c;
        this.freePos.x += Math.sin(t * 1.7 + 0.5) * 0.0015 * c;
      }
    }

    // blend toward a focus pose
    const fk = 1 - Math.exp(-dt * (this.reducedMotion ? 12 : 3.4));
    this.focusW += (this.tFocusW - this.focusW) * fk;
    if (Math.abs(this.focusW - this.tFocusW) < 0.0015) this.focusW = this.tFocusW;
    const w = smooth(this.focusW);
    if (this.focus && w > 0) {
      this.lookM.lookAt(this.focus.position, this.focus.target, new THREE.Vector3(0, 1, 0));
      this.focusQ.setFromRotationMatrix(this.lookM);
      this.camera.position.copy(this.freePos).lerp(this.focus.position, w);
      this.tmpQ.copy(this.freeQ).slerp(this.focusQ, w);
      this.camera.quaternion.copy(this.tmpQ);
      this.camera.fov = THREE.MathUtils.lerp(this.baseFov, this.focusFov, w);
    } else {
      this.camera.position.copy(this.freePos);
      this.camera.quaternion.copy(this.freeQ);
      this.camera.fov = this.baseFov;
    }
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** When leaving a focus, start the free head from where the focus left the view. */
  adoptCurrentView() {
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.yaw = this.tYaw = this.inAisle ? e.y / D2R : THREE.MathUtils.clamp(e.y / D2R, this.limits.right, this.limits.left);
    this.pitch = this.tPitch = THREE.MathUtils.clamp(e.x / D2R, this.limits.down, this.limits.up);
  }
}

function smooth(x: number) { return x * x * (3 - 2 * x); }
