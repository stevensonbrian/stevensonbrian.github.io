import * as THREE from 'three';
import { tex } from './textures';
import type { CabinBuild } from './cabin';
import type { Exterior } from './exterior';

/**
 * Small things that happen on their own, so the cabin feels lived in:
 * - now and then the air gets bumpy: the first bumps arrive, the fasten-seatbelt sign
 *   comes on with its chime, the chop builds and lasts a minute or two, eases off, and
 *   once it has been smooth for a while the sign goes off again
 * - other passengers switch their reading lights on and leave them on for a few
 *   minutes (reading, eating), then switch them off
 * - at night and sunset, another aircraft's lights slide past outside the window
 * Nothing here adds or removes a light (that would recompile every shader); it only swaps
 * textures and changes emissive levels and opacities.
 */
export class CabinLife {
  /** 0..1 how bumpy the air is right now (drives the camera's turbulence) */
  turbulence = 0;
  /** set for one update when the seatbelt sign switches: the chime to play */
  chime: 'on' | 'off' | null = null;
  beltOn = false;

  private t = 0;
  /** a turbulence episode: [start, sign on, chop peaks, chop eases, smooth, sign off] times */
  private ep: number[] | null = null;
  private nextBumps = 70 + Math.random() * 40;
  private flash = 0;
  private signOff: THREE.Texture;
  private signOn: THREE.Texture;

  private seats: string[];
  private lit = new Map<string, number>();     // seat -> target 0/1
  private level = new Map<string, number>();   // seat -> current 0..1
  private until = new Map<string, number>();   // seat -> when that lit light goes off
  private nextSeat = 30 + Math.random() * 30;

  private plane: THREE.Points;
  private strobe: THREE.Points;
  private planeMat: THREE.PointsMaterial;
  private strobeMat: THREE.PointsMaterial;
  private nextPlane = 45 + Math.random() * 40;
  private planeT = -1;
  private planeDur = 30;
  private planeLane = { x: -26000, y: 700, dir: 1 };

  constructor(private cabin: CabinBuild, private exterior: Exterior) {
    this.signOff = tex.psuSign(false);
    this.signOn = tex.psuSign(true);
    this.setSign(false);

    this.seats = [...cabin.readingLenses.keys()].filter((s) => s !== '10A' && s !== '10B');
    for (const s of ['9F', '11J', '12D', '8H']) if (this.seats.includes(s)) {
      this.lit.set(s, 1); this.level.set(s, 1); this.until.set(s, 60 + Math.random() * 300);
    }

    // another aircraft: red/green wingtips + white tail (steady), white strobes (blinking)
    const steady = new THREE.BufferGeometry();
    steady.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -320, 0, 0, 320, 0, 60, 0], 3));
    steady.setAttribute('color', new THREE.Float32BufferAttribute([3, 0.25, 0.2, 0.3, 3, 0.6, 2.2, 2.2, 2.0], 3));
    this.planeMat = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.plane = new THREE.Points(steady, this.planeMat);
    const flash = new THREE.BufferGeometry();
    flash.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -330, 0, 0, 330], 3));
    this.strobeMat = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, color: new THREE.Color(4, 4, 4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.strobe = new THREE.Points(flash, this.strobeMat);
    for (const o of [this.plane, this.strobe]) { o.frustumCulled = false; o.renderOrder = 5; exterior.scene.add(o); }
  }

  /** for QA: make something happen now */
  trigger(what: 'belt' | 'plane' | 'light') {
    if (what === 'belt') { this.nextBumps = this.t; this.ep = null; }
    if (what === 'plane') { this.nextPlane = this.t; this.planeT = -1; }
    if (what === 'light') this.nextSeat = this.t;
  }

  private setSign(on: boolean) {
    const m = this.cabin.signMaterial;
    m.map = m.emissiveMap = on ? this.signOn : this.signOff;
    m.emissiveIntensity = on ? 2.4 : 0.8;
  }

  update(dt: number) {
    this.t += dt;
    this.chime = null;

    // ---- turbulence and the fasten-seatbelt sign, as one episode
    const S = THREE.MathUtils.smoothstep;
    if (!this.ep && this.t >= this.nextBumps) {
      const t0 = this.t, chop = 70 + Math.random() * 60;
      // first bumps → sign on after 4 s → builds → chop → eases → 15 s smooth → sign off
      this.ep = [t0, t0 + 4, t0 + 12, t0 + 12 + chop, t0 + 22 + chop, t0 + 37 + chop];
    }
    let want = 0;
    if (this.ep) {
      const [t0, on, peak, ease, calm, off] = this.ep;
      if (!this.beltOn && this.t >= on && this.t < off) { this.beltOn = true; this.chime = 'on'; this.flash = 1.6; }
      if (this.t >= off) {
        this.beltOn = false; this.chime = 'off'; this.setSign(false);
        this.ep = null; this.nextBumps = this.t + 150 + Math.random() * 150;
      } else {
        // a first jolt, then the chop builds; it swells and settles in slow waves while it lasts
        const jolt = S(this.t, t0, t0 + 0.6) * (1 - S(this.t, t0 + 1.2, t0 + 3)) * 0.6;
        const body = S(this.t, on, peak) * (1 - S(this.t, ease, calm));
        const swell = 0.75 + 0.25 * Math.sin(this.t * 0.21) * Math.sin(this.t * 0.083 + 1);
        want = Math.max(jolt, body * swell);
      }
    }
    this.turbulence += (want - this.turbulence) * Math.min(1, dt * 1.2);
    // the sign: on steady, after a short double blink as it comes on to catch the eye
    if (this.beltOn) {
      this.flash = Math.max(0, this.flash - dt);
      const blink = this.flash > 0 && (this.flash % 0.8) < 0.3;
      this.setSign(!blink);
    }

    // ---- other passengers' reading lights: on for a few minutes at a time
    for (const [s, end] of this.until) {
      if (this.t >= end) { this.lit.set(s, 0); this.until.delete(s); }
    }
    if (this.t >= this.nextSeat) {
      this.nextSeat = this.t + 40 + Math.random() * 50;
      const off = this.seats.filter((s) => !this.lit.get(s));
      if (this.until.size < 6 && off.length) {
        const s = off[Math.floor(Math.random() * off.length)];
        this.lit.set(s, 1);
        this.until.set(s, this.t + 150 + Math.random() * 330);
        if (!this.level.has(s)) this.level.set(s, 0);
      }
    }
    for (const [s, target] of this.lit) {
      const cur = this.level.get(s) ?? 0;
      const next = cur + THREE.MathUtils.clamp(target - cur, -dt * 2, dt * 4);
      this.level.set(s, next);
      const m = this.cabin.readingLenses.get(s)!.material as THREE.MeshStandardMaterial;
      m.emissive.set('#ffd8a8');
      m.emissiveIntensity = 1.8 * next;
    }

    // ---- passing traffic (only where its lights would show: not in daylight)
    const sky = this.exterior.sky_id;
    if (this.planeT < 0 && this.t >= this.nextPlane) {
      if (sky === 'day') this.nextPlane = this.t + 60;
      else {
        this.planeT = 0;
        this.planeDur = 26 + Math.random() * 14;
        this.planeLane = { x: -(18000 + Math.random() * 16000), y: 300 + Math.random() * 1400, dir: Math.random() < 0.6 ? 1 : -1 };
      }
    }
    if (this.planeT >= 0) {
      this.planeT += dt;
      const k = this.planeT / this.planeDur;
      if (k >= 1 || sky === 'day') {
        this.planeT = -1; this.planeMat.opacity = 0; this.strobeMat.opacity = 0;
        this.nextPlane = this.t + 110 + Math.random() * 150;
      } else {
        const { x, y, dir } = this.planeLane;
        const z = dir * (-60000 + 120000 * k);
        for (const o of [this.plane, this.strobe]) { o.position.set(x, y, z); o.rotation.y = dir > 0 ? Math.PI : 0; }
        const fade = Math.min(1, k * 6, (1 - k) * 6);
        this.planeMat.opacity = fade;
        const ph = (this.planeT * 1.0) % 1.2;
        this.strobeMat.opacity = fade * (ph < 0.06 || (ph > 0.16 && ph < 0.21) ? 1 : 0);
      }
    }
  }
}
