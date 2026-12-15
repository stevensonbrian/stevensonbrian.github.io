import * as THREE from 'three';
import { tex } from './textures';
import type { CabinBuild } from './cabin';
import type { Exterior } from './exterior';

/**
 * Small things that happen on their own, so the cabin feels lived in:
 * - now and then the fasten-seatbelt sign comes on (with the chime) through a patch of
 *   light chop, then goes off again
 * - other passengers switch their reading lights on and off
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
  private nextBelt = 95 + Math.random() * 50;
  private beltStart = 0;
  private beltEnd = 0;
  private signOff: THREE.Texture;
  private signOn: THREE.Texture;

  private seats: string[];
  private lit = new Map<string, number>();     // seat -> target 0/1
  private level = new Map<string, number>();   // seat -> current 0..1
  private nextSeat = 20 + Math.random() * 25;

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
    for (const s of ['9F', '11J', '12D', '8H']) if (this.seats.includes(s)) { this.lit.set(s, 1); this.level.set(s, 1); }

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
    if (what === 'belt') this.nextBelt = this.t;
    if (what === 'plane') { this.nextPlane = this.t; this.planeT = -1; }
    if (what === 'light') this.nextSeat = this.t;
  }

  private setSign(on: boolean) {
    const m = this.cabin.signMaterial;
    m.map = m.emissiveMap = on ? this.signOn : this.signOff;
    m.emissiveIntensity = on ? 1.15 : 0.8;
  }

  update(dt: number) {
    this.t += dt;
    this.chime = null;

    // ---- fasten seatbelt: a patch of light chop every few minutes
    if (!this.beltOn && this.t >= this.nextBelt) {
      this.beltOn = true; this.chime = 'on'; this.setSign(true);
      this.beltStart = this.t;
      this.beltEnd = this.t + 40 + Math.random() * 35;
    } else if (this.beltOn && this.t >= this.beltEnd) {
      this.beltOn = false; this.chime = 'off'; this.setSign(false);
      this.nextBelt = this.t + 180 + Math.random() * 200;
    }
    // the bumps start a few seconds after the chime and ease off before the sign goes out
    const S = THREE.MathUtils.smoothstep;
    const want = this.beltOn ? S(this.t, this.beltStart + 5, this.beltStart + 12) * (1 - S(this.t, this.beltEnd - 14, this.beltEnd - 3)) : 0;
    this.turbulence += (want - this.turbulence) * Math.min(1, dt * 0.8);

    // ---- other passengers' reading lights
    if (this.t >= this.nextSeat) {
      this.nextSeat = this.t + 25 + Math.random() * 45;
      const s = this.seats[Math.floor(Math.random() * this.seats.length)];
      const litCount = [...this.lit.values()].filter((v) => v > 0).length;
      const on = this.lit.get(s) ? 0 : litCount >= 7 ? 0 : 1;
      this.lit.set(s, on);
      if (!this.level.has(s)) this.level.set(s, 0);
    }
    for (const [s, target] of this.lit) {
      const cur = this.level.get(s) ?? 0;
      const next = cur + THREE.MathUtils.clamp(target - cur, -dt * 3, dt * 3);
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
