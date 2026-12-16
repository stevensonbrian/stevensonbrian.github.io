import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { MOON_DIR } from './exterior';
import { liningX, WIN, liningPoint } from './cabin';
import {
  COVE_LIP_Y, FRONT_BULKHEAD_Z, REAR_BULKHEAD_Z, WINDOW_ZS, WINDOW_CY, WINDOW_Z0, CENTER_BIN_HALF, TRAY_TOP,
} from '../core/constants';

/**
 * Lighting rig. Warm (2700-3000 K) interior against cool (~7000 K+) moonlight.
 * Intensities are in three.js physical units; the pixel pipeline's exposure
 * maps them to the display.
 */
const FLASH_COL = new THREE.Color('#c8d4ff');

export class Lighting {
  readonly group = new THREE.Group();
  readonly reading: THREE.SpotLight;
  readonly moon: THREE.DirectionalLight;
  readonly windowFill: THREE.RectAreaLight[] = [];
  readonly coves: THREE.RectAreaLight[] = [];
  readonly hemi: THREE.HemisphereLight;
  readonly others: THREE.SpotLight[] = [];
  readonly bounce: THREE.PointLight;
  readingOn = true;
  private readingLevel = 1;
  private readonly readingFull = 3.4;
  private windowLevel = 1;
  /** 0..1 how much lit tray/laptop is there to bounce the reading light */
  bounceScale = 1;
  private moonBase = 1.25;

  constructor(fixtures: { seat: string; pos: THREE.Vector3 }[]) {
    RectAreaLightUniformsLib.init();
    const Z0 = FRONT_BULKHEAD_Z, Z1 = REAR_BULKHEAD_Z, L = Z1 - Z0, zc = (Z0 + Z1) / 2;

    // very low ambient so nothing is pure black
    this.hemi = new THREE.HemisphereLight(new THREE.Color('#3a4a80'), new THREE.Color('#2a1d12'), 0.3);
    this.group.add(this.hemi);

    // the visitor's reading light (10A)
    const fx = fixtures.find((f) => f.seat === '10A')!;
    this.reading = new THREE.SpotLight(new THREE.Color('#ffd2a1'), this.readingFull, 3.2, 0.4, 0.7, 2);
    this.reading.position.copy(fx.pos);
    this.reading.target.position.set(-2.33, TRAY_TOP, -0.42);
    this.reading.castShadow = true;
    this.reading.shadow.mapSize.set(1024, 1024);
    this.reading.shadow.bias = -0.0012;
    this.reading.shadow.normalBias = 0.02;
    this.reading.shadow.radius = 2;
    this.reading.shadow.camera.near = 0.15;
    this.reading.shadow.camera.far = 3.2;
    this.group.add(this.reading, this.reading.target);

    // fake first bounce: warm light reflected up from the lit tray and laptop
    this.bounce = new THREE.PointLight(new THREE.Color('#ffcf9e'), 0.0, 2.6, 2);
    this.bounce.position.set(-2.33, TRAY_TOP + 0.02, -0.36);
    this.group.add(this.bounce);

    // two other passengers still awake, far from us
    for (const seat of ['9F', '11J', '12D', '8H']) {
      const f = fixtures.find((q) => q.seat === seat);
      if (!f) continue;
      const s = new THREE.SpotLight(new THREE.Color('#ffd0a0'), 3.0, 3.0, 0.38, 0.7, 2);
      s.position.copy(f.pos);
      s.target.position.set(f.pos.x + (seat.endsWith('J') ? 0.04 : 0), 0.6, f.pos.z - 0.25);
      this.others.push(s);
      this.group.add(s, s.target);
    }

    // moonlight through the left windows (shadowed by the fuselage wall)
    this.moon = new THREE.DirectionalLight(new THREE.Color('#9fb6ff'), this.moonBase);
    this.moon.position.copy(MOON_DIR.clone().multiplyScalar(9)).add(new THREE.Vector3(-1.2, 1.0, 0));
    this.moon.target.position.set(-1.2, 1.0, 0);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -5.5; sc.right = 5.5; sc.top = 5.5; sc.bottom = -5.5; sc.near = 0.5; sc.far = 20;
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.01;
    this.moon.shadow.radius = 1.5;
    this.group.add(this.moon, this.moon.target);

    // cool sky fill just inside the nearest windows (no shadows; kept faint)
    const near = WINDOW_ZS.filter((z) => Math.abs(z - WINDOW_Z0) < 1.3);
    for (const z of near) {
      const ours = Math.abs(z - WINDOW_Z0) < 1e-3;
      const rl = new THREE.RectAreaLight(new THREE.Color('#7f97d6'), ours ? 1.1 : 0.5, WIN.glassA * 2, WIN.glassB * 2);
      const p = liningPoint(z, WINDOW_CY, WIN.glassDepth - 0.01);
      rl.position.copy(p);
      rl.lookAt(p.x + 1, p.y - 0.25, p.z);
      rl.userData.base = rl.intensity;
      rl.userData.ours = ours;
      this.windowFill.push(rl);
      this.group.add(rl);
    }

    // amber coves: window wash under the outboard bins + ceiling uplights
    const amber = new THREE.Color('#ffcfa2');
    for (const s of [-1, 1]) {
      const wash = new THREE.RectAreaLight(amber, 7, L, 0.05);
      wash.position.set(s * (-liningX(COVE_LIP_Y) - 0.12), COVE_LIP_Y - 0.03, zc);
      wash.lookAt(s * (-liningX(COVE_LIP_Y) + 0.25), 0.75, zc);
      this.coves.push(wash);
      const up = new THREE.RectAreaLight(new THREE.Color('#ffc996'), 22, L, 0.06);
      up.position.set(s * 1.58, 2.18, zc);
      up.lookAt(s * 1.1, 3.2, zc);
      this.coves.push(up);
      const up2 = new THREE.RectAreaLight(new THREE.Color('#ffc996'), 16, L, 0.06);
      up2.position.set(s * (CENTER_BIN_HALF - 0.08), 2.4, zc);
      up2.lookAt(s * 1.2, 3.2, zc);
      this.coves.push(up2);
    }
    // light bounced off the lit ceiling back down into each aisle (stand-in for GI)
    for (const s of [-1, 1]) {
      const fill = new THREE.RectAreaLight(new THREE.Color('#ecc49c'), 1.7, L, 0.5);
      // just below the lowest point of the ceiling it spans (2.27 m at its outer edge): set any higher
      // it cuts through the arch and burns a hard-edged bright patch onto the ceiling next to it
      fill.position.set(s * 1.18, 2.2, zc);
      fill.lookAt(s * 1.18, 0, zc);
      this.coves.push(fill);
    }
    // dim bounce across each aisle so bin doors read as shapes rather than black masses
    for (const s of [-1, 1]) {
      const toOut = new THREE.RectAreaLight(new THREE.Color('#d9b897'), 0.55, L, 0.4);
      toOut.position.set(s * 1.0, 1.75, zc);
      toOut.lookAt(s * 1.6, 1.95, zc);
      this.coves.push(toOut);
      const toIn = new THREE.RectAreaLight(new THREE.Color('#b9b2c8'), 0.45, L, 0.4);
      toIn.position.set(s * 1.35, 1.8, zc);
      toIn.lookAt(s * 0.7, 2.05, zc);
      this.coves.push(toIn);
    }
    this.coves.forEach((c) => { c.userData.base = c.intensity; this.group.add(c); });
  }

  setReading(on: boolean) { this.readingOn = on; }

  /** Light coming in from outside: colour/strength of the window glow and the key (moon or sun) light. */
  private outside = { windowCol: new THREE.Color('#7f97d6'), windowI: 1, keyCol: new THREE.Color('#9fb6ff'), keyLight: 1.25, flash: 0 };
  setOutside(o: { windowCol: THREE.Color; windowI: number; keyCol: THREE.Color; keyLight: number; key: THREE.Vector3 }, flash: number) {
    this.outside.windowCol.copy(o.windowCol); this.outside.windowI = o.windowI;
    this.outside.keyCol.copy(o.keyCol); this.outside.keyLight = o.keyLight; this.outside.flash = flash;
    this.moon.color.copy(o.keyCol);
    this.moonBase = o.keyLight;
    this.moon.position.copy(o.key).multiplyScalar(9).add(this.moon.target.position);
  }

  /** 0 = clear, 1 = fully dimmed electrochromic window */
  setWindowDim(level: number) { this.windowLevel = 1 - level * 0.94; }

  update(dt: number, moonIntensity: number) {
    const k = 1 - Math.exp(-dt * 9);
    this.readingLevel += ((this.readingOn ? 1 : 0) - this.readingLevel) * k;
    this.reading.intensity = this.readingFull * this.readingLevel;
    this.bounce.intensity = 0.75 * this.readingLevel * this.bounceScale;
    this.moon.intensity = this.moonBase * moonIntensity * (0.25 + 0.75 * this.windowLevel);
    const fl = this.outside.flash;
    this.moon.intensity += fl * 2.5 * (0.25 + 0.75 * this.windowLevel);
    for (const w of this.windowFill) {
      const lvl = w.userData.ours ? this.windowLevel : 1;
      w.color.copy(this.outside.windowCol).lerp(FLASH_COL, Math.min(1, fl));
      w.intensity = w.userData.base * (moonIntensity * this.outside.windowI + fl * 6) * lvl;
    }
  }

  get readingAmount() { return this.readingLevel; }
}
