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
 * Drag to look (no pointer lock), wheel or pinch to lean, arrows + W/S,
 * Escape/Home to reset. A press that does not travel counts as a click.
 */
export class Input {
  private down = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private dragged = false;
  private pinchDist = 0;
  private keys = new Set<string>();
  enabled = true;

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

  private ndc(x: number, y: number) {
    const r = this.el.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** degrees of rotation per CSS pixel, matched to the field of view */
  private get sens() { return (this.rig.camera.fov / Math.max(300, this.el.clientHeight)) * 1.05; }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    this.el.setPointerCapture?.(e.pointerId);
    this.down.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (this.down.size === 1) this.dragged = false;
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
      if (e.target === this.el) this.h.onHover(this.ndc(e.clientX, e.clientY), e.clientX, e.clientY);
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
      this.h.onHover(null, 0, 0);
    }
    this.h.onActivity();
  };

  private onUp = (e: PointerEvent) => {
    const p = this.down.get(e.pointerId);
    if (!p) return;
    this.down.delete(e.pointerId);
    if (!this.dragged && this.down.size === 0 && this.enabled) this.h.onClick(this.ndc(e.clientX, e.clientY));
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    this.rig.leanBy(-d * 0.0016);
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
    if (!this.enabled || this.keys.size === 0) return;
    const rate = 70 * dt;
    if (this.keys.has('ArrowLeft')) this.rig.look(rate, 0);
    if (this.keys.has('ArrowRight')) this.rig.look(-rate, 0);
    if (this.keys.has('ArrowUp')) this.rig.look(0, rate);
    if (this.keys.has('ArrowDown')) this.rig.look(0, -rate);
    if (this.keys.has('w')) this.rig.leanBy(dt * 0.9);
    if (this.keys.has('s')) this.rig.leanBy(-dt * 0.9);
  }
}
