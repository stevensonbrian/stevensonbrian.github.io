import * as THREE from 'three';
import { createMaterials, type MatLib } from './materials';
import { buildCabin, type CabinBuild } from './cabin';
import { CabinLife } from './cabinLife';
import { buildSeats, IFE, type SeatBuild } from './seats';
import { buildWorkspace, type Workspace } from './workspace';
import { Lighting } from './lighting';
import { TrayMotion } from './trayMotion';
import { buildOverhead } from './overhead';
import { buildPocketItems, type PocketItems } from './pocketItems';
import { buildOffDuty, type OffDutyBuild } from './offDuty';
import { Atmosphere } from './atmosphere';
import { liningX, WIN } from './cabin';
import type { ShaftParams } from '../render/shafts';
import { SAFETY_CARD } from './seats';
import { Exterior } from './exterior';
import { IfeScreen, greatCircle, ROUTE_MIN, type FlightState } from './screens';
import { WINDOW_CY, WINDOW_ZS, WINDOW_PITCH, WINDOW_Z0, LEFT_PAIR, ARMREST_TOP } from '../core/constants';
import type { ScreenInset } from '../render/PixelPipeline';

export type InteractId = 'laptop' | 'ife' | 'window' | 'dimmerUp' | 'dimmerDown' | 'readingLight' | 'earbuds' | 'tray'
  | 'passport' | 'ticket' | 'notebook' | 'safetyCard'
  | 'sketchbook' | 'guidebook' | 'meal' | 'boba' | 'carryOn';

/** Builds the whole environment and owns its per-frame animation state. */
export class World {
  readonly scene = new THREE.Scene();
  readonly mats: MatLib;
  readonly cabin: CabinBuild;
  /** ambient happenings: seatbelt sign, neighbours' lights, passing traffic */
  life!: CabinLife;
  readonly seats: SeatBuild;
  readonly ws: Workspace;
  readonly lights: Lighting;
  readonly exterior = new Exterior();
  readonly ife = new IfeScreen();
  readonly ifeMesh: THREE.Mesh;
  readonly ifeLight: THREE.RectAreaLight;
  readonly hitboxes = new THREE.Group();
  readonly insets: ScreenInset[];
  readonly trayMotion: TrayMotion;
  readonly pocket: PocketItems;
  /** the seat to the right: sketchbook, guidebook, meal, boba and backpack */
  readonly offDuty: OffDutyBuild;
  private movieMat: THREE.MeshBasicMaterial;
  flight: FlightState;
  private flightStart = 0.445;
  private elapsed = 0;
  windowDim = 0; // 0..1, applied smoothly
  readonly atmosphere = new Atmosphere();
  /** sunbeams through the port windows, shared by the pipeline's haze pass and the particles */
  readonly shafts: ShaftParams = {
    dir: new THREE.Vector3(1, 0, 0), color: new THREE.Color(), strength: 0, ourLevel: 1,
    wallX: liningX(WINDOW_CY), cy: WINDOW_CY, halfZ: WIN.revealA * 0.95, halfY: WIN.revealB * 0.95,
    pitch: WINDOW_PITCH, z0: WINDOW_Z0, zMin: WINDOW_ZS[0] - WINDOW_PITCH / 2, zMax: WINDOW_ZS[WINDOW_ZS.length - 1] + WINDOW_PITCH / 2, time: 0, light: null,
  };
  private airAmbient = new THREE.Color();
  private keyDir = new THREE.Vector3();
  private outsideArgs = { windowCol: new THREE.Color(), windowI: 1, keyCol: new THREE.Color(), keyLight: 1, key: this.keyDir };
  /** internal pixels per metre at 1 m, set by the app from the pipeline size and fov */
  pxPerM = 300;
  windowDimTarget = 0;
  private ifeTimer = 0;
  ifeFocus = 0;

  constructor() {
    this.mats = createMaterials();
    this.cabin = buildCabin(this.mats);
    this.scene.add(this.cabin.group);
    this.life = new CabinLife(this.cabin, this.exterior);
    this.scene.add(buildOverhead(this.mats).group);
    this.seats = buildSeats(this.mats);
    this.scene.add(this.seats.group);
    this.ws = buildWorkspace(this.mats);
    this.scene.add(this.ws.tray, this.ws.laptop, this.ws.earbuds);
    this.lights = new Lighting(this.cabin.fixtures);
    this.scene.add(this.lights.group);

    // our reading lens glows while the light is on
    // ---- seatback screens
    const offMat = new THREE.MeshStandardMaterial({ color: '#06070a', roughness: 0.12, metalness: 0.2 });
    this.movieMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 0.05, 0.08) });
    const mapMat = new THREE.MeshBasicMaterial({ map: this.ife.world, color: new THREE.Color(1.05, 1.05, 1.05) });
    // a couple of neighbours left the moving map up at low brightness
    const dimMapMat = new THREE.MeshBasicMaterial({ map: this.ife.world, color: new THREE.Color(0.32, 0.34, 0.4) });
    let ifeMesh: THREE.Mesh | null = null;
    const screenGeo = new THREE.PlaneGeometry(IFE.w, IFE.h);
    for (const slot of this.seats.ifeSlots) {
      const mat = slot.seat === '9A' ? mapMat
        : ['9F', '8H', '8E'].includes(slot.seat) ? this.movieMat
        : ['9J', '8B'].includes(slot.seat) ? dimMapMat : offMat;
      const m = new THREE.Mesh(screenGeo, mat);
      m.applyMatrix4(slot.matrix);
      m.name = 'ife:' + slot.seat;
      m.receiveShadow = mat === offMat;
      this.scene.add(m);
      if (slot.seat === '9A') ifeMesh = m;
    }
    this.ifeMesh = ifeMesh!;
    this.ifeLight = new THREE.RectAreaLight(new THREE.Color('#9db2e8'), 0.9, IFE.w, IFE.h);
    this.ifeLight.position.set(0, 0, 0.01);
    this.ifeLight.rotation.y = Math.PI; // emit along the screen's +z
    this.ifeMesh.add(this.ifeLight);

    // passport, boarding pass and notebook in the pocket of the seat in front
    this.pocket = buildPocketItems();
    this.pocket.group.applyMatrix4(this.seats.seatFrames.get('9A')!);
    this.scene.add(this.pocket.group);
    this.offDuty = buildOffDuty(this.mats, this.seats.seatFrames);
    this.scene.add(this.offDuty.group);
    this.scene.add(this.atmosphere.group);
    this.shafts.light = this.lights.moon;


    this.flight = this.computeFlight(this.flightStart);
    this.ife.draw(this.flight);

    // ---- hitboxes (never rendered; raycast only)
    this.buildHitboxes();
    this.hitboxes.updateMatrixWorld(true);
    this.trayMotion = new TrayMotion(this.ws, this.seats.seatFrames.get('10B')!);

    // ---- crisp screen insets
    this.insets = [
      { enabled: true, texture: this.ws.screen.world, grid: new THREE.Vector2(this.ws.screen.w, this.ws.screen.h), origin: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3(), brightness: 0.9, mix: 0.75 },
      { enabled: true, texture: this.ife.world, grid: new THREE.Vector2(this.ife.w, this.ife.h), origin: new THREE.Vector3(), u: new THREE.Vector3(), v: new THREE.Vector3(), brightness: 0.82, mix: 0.72 },
    ];
    this.scene.updateMatrixWorld(true);
    this.updateInsets();
  }

  private buildHitboxes() {
    const add = (id: InteractId, geo: THREE.BufferGeometry, parent: THREE.Object3D | null, pos: THREE.Vector3, rot?: THREE.Euler) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      m.position.copy(pos);
      if (rot) m.rotation.copy(rot);
      m.userData.interact = id;
      if (parent) { parent.add(m); m.visible = false; m.layers.set(31); } else this.hitboxes.add(m);
      return m;
    };
    // laptop: whole body + lid (attached to the laptop so it follows animations)
    add('laptop', new THREE.BoxGeometry(0.31, 0.03, 0.22), this.ws.laptop, new THREE.Vector3(0, 0.01, 0));
    add('laptop', new THREE.BoxGeometry(0.3, 0.21, 0.02), this.ws.lid, new THREE.Vector3(0, 0.105, 0));
    add('ife', new THREE.BoxGeometry(IFE.w + 0.03, IFE.h + 0.03, 0.03), this.ifeMesh, new THREE.Vector3());
    add('earbuds', new THREE.BoxGeometry(0.06, 0.04, 0.075), this.ws.earbuds, new THREE.Vector3(0, 0.012, 0));
    // tray: its top surface (moves with it) and the armrest it stows into
    add('tray', new THREE.BoxGeometry(0.4, 0.012, 0.25), this.ws.tray, new THREE.Vector3(0, 0.022, 0));
    // the whole armrest beside the tray: its padded top and the forward housing the tray folds out of
    add('tray', new THREE.BoxGeometry(0.135, 0.32, 0.68), null, new THREE.Vector3(LEFT_PAIR.consoleX, ARMREST_TOP - 0.12, -0.24));
    // window opening
    const c = this.cabin.windowCenter, n = this.cabin.windowNormal;
    const wpos = c.clone().addScaledVector(n, 0.06);
    add('window', new THREE.BoxGeometry(0.12, 0.6, 0.38), null, wpos);
    // dimmer buttons
    const up = this.cabin.dimmer.getObjectByName('dimmer:up')!;
    const dn = this.cabin.dimmer.getObjectByName('dimmer:down')!;
    add('dimmerUp', new THREE.BoxGeometry(0.04, 0.035, 0.03), up, new THREE.Vector3());
    add('dimmerDown', new THREE.BoxGeometry(0.04, 0.035, 0.03), dn, new THREE.Vector3());
    // reading light lens + PSU button
    const lens = this.cabin.readingLenses.get('10A')!;
    add('readingLight', new THREE.SphereGeometry(0.06, 10, 8), null, lens.position.clone());
    // seat-pocket items (boxes a little larger than the objects, so they are easy to hit)
    const it = this.pocket.meshes;
    add('notebook', new THREE.BoxGeometry(0.16, 0.22, 0.03), it.get('notebook')!, new THREE.Vector3());
    add('passport', new THREE.BoxGeometry(0.1, 0.135, 0.03), it.get('passport')!, new THREE.Vector3(0, -0.004, 0));
    add('ticket', new THREE.BoxGeometry(0.09, 0.09, 0.02), it.get('ticket')!, new THREE.Vector3(0, 0.06, 0));
    add('safetyCard', new THREE.BoxGeometry(SAFETY_CARD.w + 0.01, SAFETY_CARD.h + 0.01, 0.025), it.get('safetyCard')!, new THREE.Vector3());
    // the seat to the right
    const od = this.offDuty.meshes;
    add('sketchbook', new THREE.BoxGeometry(0.18, 0.24, 0.03), od.get('sketchbook')!, new THREE.Vector3());
    add('guidebook', new THREE.BoxGeometry(0.115, 0.17, 0.035), od.get('guidebook')!, new THREE.Vector3());
    add('meal', new THREE.BoxGeometry(0.31, 0.08, 0.225), od.get('meal')!, new THREE.Vector3(0, 0.035, 0));
    add('boba', new THREE.BoxGeometry(0.1, 0.24, 0.1), od.get('boba')!, new THREE.Vector3(0, 0.11, 0));
    // the backpack and the bottle get their own snug boxes (measured from the meshes, in 10B's seat
    // frame), so a look at the food on the tray just in front never lands on the backpack. The pack's
    // box stops short of the strip of its base that tucks under the tray's back edge.
    add('carryOn', new THREE.BoxGeometry(0.21, 0.41, 0.24), od.get('carryOn')!, new THREE.Vector3(0.045, 0.675, -0.145));
    add('carryOn', new THREE.BoxGeometry(0.095, 0.23, 0.165), od.get('carryOn')!, new THREE.Vector3(-0.0885, 0.577, -0.104));
    void WINDOW_CY;
  }

  raycastTargets(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (o.userData.interact) out.push(o); });
    this.hitboxes.children.forEach((c) => out.push(c));
    return out;
  }

  private computeFlight(p: number): FlightState {
    const here = greatCircle(p), ahead = greatCircle(Math.min(1, p + 0.002));
    const y = Math.sin((ahead.lon - here.lon) * Math.PI / 180) * Math.cos(ahead.lat * Math.PI / 180);
    const x = Math.cos(here.lat * Math.PI / 180) * Math.sin(ahead.lat * Math.PI / 180) -
      Math.sin(here.lat * Math.PI / 180) * Math.cos(ahead.lat * Math.PI / 180) * Math.cos((ahead.lon - here.lon) * Math.PI / 180);
    const hdg = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    const t = this.elapsed;
    return {
      progress: p, altitudeFt: 37000 + Math.round(Math.sin(t * 0.01) * 8) * 1,
      groundSpeedKt: 489 + Math.sin(t * 0.013) * 3, remainingMin: (1 - p) * ROUTE_MIN, outsideC: -56 + Math.sin(t * 0.005),
      headingDeg: hdg, lat: here.lat, lon: here.lon,
    };
  }

  updateInsets() {
    const setFrom = (ins: ScreenInset, mesh: THREE.Mesh, w: number, h: number) => {
      const m = mesh.matrixWorld;
      ins.origin.set(-w / 2, -h / 2, 0).applyMatrix4(m);
      const o2 = new THREE.Vector3(w / 2, -h / 2, 0).applyMatrix4(m);
      const o3 = new THREE.Vector3(-w / 2, h / 2, 0).applyMatrix4(m);
      ins.u.copy(o2).sub(ins.origin);
      ins.v.copy(o3).sub(ins.origin);
    };
    setFrom(this.insets[0], this.ws.screenMesh, this.ws.displaySize.w, this.ws.displaySize.h);
    setFrom(this.insets[1], this.ifeMesh, IFE.w, IFE.h);
  }

  update(dt: number, time: number, cam: THREE.PerspectiveCamera, reducedMotion: boolean) {
    this.elapsed += dt;
    const p = Math.min(0.999, this.flightStart + this.elapsed / (ROUTE_MIN * 60));
    this.ifeTimer -= dt;
    if (this.ifeTimer <= 0) {
      this.flight = this.computeFlight(p);
      this.ife.draw(this.flight, this.ifeFocus);
      this.ifeTimer = 1.0;
    }
    this.ws.screen.sky = this.exterior.sky_id;
    this.ws.screen.draw(time);
    // window tint: electrochromic glass changes slowly (real 787s take tens of seconds; compressed here)
    const rate = reducedMotion ? 3 : 0.9;
    this.windowDim += THREE.MathUtils.clamp(this.windowDimTarget - this.windowDim, -rate * dt, rate * dt);
    this.cabin.ourGlassMaterial.uniforms.uDim.value = this.windowDim;
    this.lights.setWindowDim(this.windowDim);
    const lvl = Math.round(this.windowDimTarget * 4);
    this.cabin.dimmerLeds.forEach((led, i) => {
      (led.material as THREE.MeshStandardMaterial).emissiveIntensity = i <= lvl ? 1.6 : 0.08;
    });
    // reading light lens glow tracks the lamp
    const lens = this.cabin.readingLenses.get('10A')!;
    const lm = lens.material as THREE.MeshStandardMaterial;
    lm.emissive.set('#ffd8a8');
    lm.emissiveIntensity = 2.2 * this.lights.readingAmount;
    this.life.update(dt);
    this.offDuty.update(dt, time, reducedMotion);
    // a neighbour's film: slow, muted colour drift
    const ph = time * 0.11;
    this.movieMat.color.setRGB(0.035 + 0.02 * Math.sin(ph), 0.05 + 0.02 * Math.sin(ph * 1.3 + 1), 0.09 + 0.03 * Math.sin(ph * 0.7 + 2));
    // keyboard backlight breathes very slightly with the screen
    this.trayMotion.update(dt, reducedMotion);
    this.insets[0].enabled = this.trayMotion.lidOpenness > 0.92;
    this.lights.bounceScale = this.trayMotion.trayPresence * (0.35 + 0.65 * this.trayMotion.lidOpenness);
    this.exterior.allowFlashes = !reducedMotion;
    this.exterior.update(dt, time, cam, reducedMotion ? 0.35 : 1);
    const look = this.exterior.look;
    // the cabin's key light comes in a little steeper than the low sun really would, so the beams
    // clear the seat backs and fall across the cabin; the sky keeps the true sun position
    // (and more abeam: at a raking angle the deep window reveals would swallow it)
    this.keyDir.copy(look.key); this.keyDir.z *= 0.45; this.keyDir.y = Math.max(this.keyDir.y, 0.13); this.keyDir.normalize();
    this.outsideArgs.windowCol = look.windowCol; this.outsideArgs.windowI = look.windowI; this.outsideArgs.keyCol = look.keyCol; this.outsideArgs.keyLight = look.keyLight;
    this.lights.setOutside(this.outsideArgs, this.exterior.flash);
    this.lights.update(dt, this.exterior.moonIntensity);
    for (const g of [this.cabin.ourGlassMaterial, this.cabin.glassMaterial]) {
      g.uniforms.uTime.value = time;
      g.uniforms.uRain.value = look.rain;
      g.uniforms.uFlash.value = this.exterior.flash;
      g.uniforms.uReflScale.value = look.reflScale;
    }
    // sunbeams and the air they light
    const sh = this.shafts;
    sh.dir.copy(this.keyDir).negate();
    sh.color.copy(look.rayCol);
    sh.strength = look.rays * this.exterior.moonIntensity * (1 + this.exterior.flash * 2);
    sh.ourLevel = 1 - this.windowDim * 0.94;
    sh.time = reducedMotion ? 0 : time;
    this.airAmbient.set('#ffd2a6').multiplyScalar(0.55 + 0.45 * this.lights.readingAmount).lerp(look.windowCol, 0.35)
      .multiplyScalar(Math.min(1.6, 0.6 + look.windowI * 0.12));
    this.atmosphere.update(time, sh, this.pxPerM, this.airAmbient, reducedMotion);
    this.updateInsets();
  }
}
