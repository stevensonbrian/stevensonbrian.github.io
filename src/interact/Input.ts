import * as THREE from 'three';
import type { CameraRig } from '../controls/CameraRig';

export interface InputHandlers {
  onClick(ndc: THREE.Vector2): void;
  onHover(ndc: THREE.Vector2 | null, clientX: number, clientY: number): void;
  onReset(): void;
  onEnter(): void;
  onActivity(): void;
}

/**
 * Pointer / touch / wheel / keyboard input for the seated head.
 * Drag (or two-finger swipe on a trackpad) to look, no pointer lock; mouse wheel
 * or pinch to lean; arrows + W/S; Escape/Home to reset. A press that does not
 * travel counts as a click. Hover picking is coalesced to one raycast per frame.
 */
export class Input {
  private down = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private dragged = false;
  private pinchDist = 0;
  private keys = new Set<string>();
  /** set by the on-screen walk buttons: 1 forward, -1 back, 0 still */
  walkHold = 0;
  enabled = true;
  private hoverPending: { x: number; y: number } | null = null;
  private trackpadUntil = 0;
  private ndcV = new THREE.Vector2();
  /** drag velocity (deg/s), kept after release so a flick glides to a stop */
  private vel = new THREE.Vector2();
  private lastMoveT = 0;
  private gliding = false;
  private keyRate = 0;

  constructor(private el: HTMLElement, private rig: CameraRig, private h: InputHandlers) {
    el.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', (e) => this.keys.delete(e.key));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointerleave', () => this.h.onHover(null, 0, 0));
  }

  private ndc(x: number, y: number, out = new THREE.Vector2()) {
    const r = this.el.getBoundingClientRect();
    return out.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** degrees of rotation per CSS pixel, matched to the field of view */
  private get sens() { return (this.rig.camera.fov / Math.max(300, this.el.clientHeight)) * 1.05; }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.el.setPointerCapture?.(e.pointerId);
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (this.down.size === 1) { this.dragged = false; this.gliding = false; this.vel.set(0, 0); this.lastMoveT = performance.now(); }
    if (this.down.size === 2) {
      const [a, b] = [...this.down.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    }
    this.h.onActivity();
  };

  private onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    const p = this.down.get(e.pointerId);
    if (!p) {
      // many mice report several hundred moves a second: pick once per frame instead
      if (e.target === this.el) this.hoverPending = { x: e.clientX, y: e.clientY };
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 5) this.dragged = true;
    if (this.down.size === 2) {
      const [a, b] = [...this.down.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      this.rig.leanBy((d - this.pinchDist) * 0.004);
      this.pinchDist = d;
      this.dragged = true;
      return;
    }
    if (this.dragged) {
      // drag the world: moving the pointer right turns the head left
      const s = this.sens;
      this.rig.look(dx * s, dy * s);
      // smoothed velocity for the glide after release
      const now = performance.now(), mdt = Math.max(4, now - this.lastMoveT) / 1000;
      this.lastMoveT = now;
      this.vel.lerp(new THREE.Vector2((dx * s) / mdt, (dy * s) / mdt), 0.35);
      this.h.onHover(null, 0, 0);
    }
    this.h.onActivity();
  };

  private onUp = (e: PointerEvent) => {
    const p = this.down.get(e.pointerId);
    if (!p) return;
    this.down.delete(e.pointerId);
    if (!this.dragged && this.down.size === 0 && this.enabled) this.h.onClick(this.ndc(e.clientX, e.clientY));
    // a flick keeps turning the head for a moment; a drag that stopped before release does not
    if (this.dragged && this.down.size === 0) {
      const still = performance.now() - this.lastMoveT > 60;
      this.gliding = !still && !this.rig.reducedMotion && this.vel.length() > 12;
      if (this.gliding) this.vel.clampLength(0, 260);
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = e.deltaX * px, dy = e.deltaY * px;
    // pinch on a trackpad arrives as a ctrl+wheel: lean
    if (e.ctrlKey) { this.rig.leanBy(-dy * 0.006); this.h.onActivity(); return; }
    // a mouse wheel moves in coarse integer notches with no sideways part; a trackpad swipe
    // sends fine (often fractional) deltas, frequently sideways too. Once a swipe is seen,
    // keep treating the gesture as a trackpad for a moment so it never flips mid-swipe.
    const now = performance.now();
    const notch = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (!notch || now < this.trackpadUntil) {
      this.trackpadUntil = now + 350;
      const s = this.sens * 0.8;
      this.rig.look(-dx * s, -dy * s);
      this.h.onHover(null, 0, 0);
    } else {
      this.rig.leanBy(-dy * 0.0016);
    }
    this.h.onActivity();
  };

  private onKey = (e: KeyboardEvent) => {
    if (!this.enabled) return;
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'Escape' || e.key === 'Home') { this.h.onReset(); return; }
    if (e.key === 'Enter' && (t === document.body || t === this.el)) { this.h.onEnter(); return; }
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 's'].includes(k)) {
      if (t === document.body || t === this.el) e.preventDefault();
      this.keys.add(k);
      this.h.onActivity();
    }
  };

  update(dt: number) {
    if (this.hoverPending && this.enabled && this.down.size === 0) {
      const { x, y } = this.hoverPending;
      this.h.onHover(this.ndc(x, y, this.ndcV), x, y);
    }
    this.hoverPending = null;
    if (this.gliding) {
      this.rig.look(this.vel.x * dt, this.vel.y * dt);
      this.vel.multiplyScalar(Math.exp(-dt * 5));
      if (this.vel.length() < 3 || !this.enabled) this.gliding = false;
    }
    // the on-screen walk buttons (phones): held down, walk at a steady pace
    if (this.enabled && this.walkHold) this.rig.walk(this.walkHold * dt * 1.6);
    if (!this.enabled || this.keys.size === 0) { this.keyRate = 0; return; }
    // arrow keys ease up to speed instead of starting at full rate
    this.keyRate = Math.min(1, this.keyRate + dt * 4);
    const rate = 70 * dt * (0.35 + 0.65 * this.keyRate);
    if (this.keys.has('ArrowLeft')) this.rig.look(rate, 0);
    if (this.keys.has('ArrowRight')) this.rig.look(-rate, 0);
    if (this.keys.has('ArrowUp')) this.rig.look(0, rate);
    if (this.keys.has('ArrowDown')) this.rig.look(0, -rate);
    if (this.keys.has('w')) this.rig.leanBy(dt * 0.9);
    if (this.keys.has('s')) this.rig.leanBy(-dt * 0.9);
  }
}
