import * as THREE from 'three';
import { rbox, extrudePlan, v3, tube } from './geom';
import type { MatLib } from './materials';
import { tex } from './textures';
import { LEFT_PAIR, TRAY_TOP, CONSOLE_W } from '../core/constants';
import { LaptopScreen } from './screens';

/** Rounded rectangle with individual corner radii (bl, br, tr, tl) in plan. */
function planRect(x0: number, y0: number, x1: number, y1: number, r: [number, number, number, number]) {
  const s = new THREE.Shape();
  const [bl, br, tr, tl] = r;
  s.moveTo(x0 + bl, y0);
  s.lineTo(x1 - br, y0); if (br) s.quadraticCurveTo(x1, y0, x1, y0 + br);
  s.lineTo(x1, y1 - tr); if (tr) s.quadraticCurveTo(x1, y1, x1 - tr, y1);
  s.lineTo(x0 + tl, y1); if (tl) s.quadraticCurveTo(x0, y1, x0, y1 - tl);
  s.lineTo(x0, y0 + bl); if (bl) s.quadraticCurveTo(x0, y0, x0 + bl, y0);
  return s;
}

export const TRAY = {
  // deployed tray extents (world)
  x0: -2.535, x1: LEFT_PAIR.consoleX - CONSOLE_W / 2 + 0.01, z0: -0.55, z1: -0.29, t: 0.017,
};

export interface Workspace {
  tray: THREE.Group;
  trayHalves: THREE.Group[];
  laptop: THREE.Group;
  lid: THREE.Group;
  screen: LaptopScreen;
  screenMesh: THREE.Mesh;
  screenLight: THREE.SpotLight;
  earbuds: THREE.Group;
  earbudLed: THREE.Mesh;
  keyGlow: THREE.MeshStandardMaterial;
  /** Display-area corners in lid space for the crisp-screen inset. */
  displaySize: { w: number; h: number; cy: number };
}

export function buildWorkspace(mats: MatLib): Workspace {
  // ------------------------------------------------------------ tray table
  const tray = new THREE.Group();
  tray.name = 'tray';
  const { x0, x1, z0, z1, t } = TRAY;
  const w = x1 - x0, d = z1 - z0;
  const xm = (x0 + x1) / 2;
  tray.position.set(xm, TRAY_TOP - t, (z0 + z1) / 2);
  const halves: THREE.Group[] = [];
  const R = 0.034;
  for (const s of [-1, 1]) {
    const half = new THREE.Group();
    const hw = w / 2 - 0.001;
    // plan shape in half-local coords, the seam edge at x = 0
    const shape = s < 0
      ? planRect(-hw, -d / 2, 0, d / 2, [R, 0.003, 0.003, R])
      : planRect(0, -d / 2, hw, d / 2, [0.003, R, R, 0.003]);
    const g = extrudePlan(shape, t, 0.004, 2, 8);
    // top-face UVs in metres so the speckle texture keeps a stable density
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3.2, uv.getY(i) * 3.2);
    const m = new THREE.Mesh(g, mats.trayTop);
    m.castShadow = true; m.receiveShadow = true;
    half.add(m);
    // recessed hinges at the seam ends
    for (const zz of [-d / 2 + 0.03, d / 2 - 0.03]) {
      const h = new THREE.Mesh(rbox(0.01, 0.002, 0.018, 0.0008, 1), mats.trayEdge);
      h.position.set(s * 0.006, t - 0.0004, zz);
      half.add(h);
    }
    half.position.x = s * 0.001;
    halves.push(half);
    tray.add(half);
  }
  // seam shadow line
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, d - 0.012), mats.black);
  seam.position.set(0, t - 0.0005, 0);
  tray.add(seam);
  // support hardware: arm rising from the console slot to a bracket under the tray's inboard edge
  const slotX = LEFT_PAIR.consoleX - 0.052 - xm;
  const arm = new THREE.Mesh(rbox(0.012, 0.06, 0.12, 0.004, 2), mats.champagne);
  arm.position.set(slotX, -0.022, 0.0 - 0.02);
  const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 14).rotateX(Math.PI / 2), mats.champagne);
  knuckle.position.set(slotX - 0.004, 0.003, -0.02);
  const bracket = new THREE.Mesh(rbox(0.05, 0.006, 0.14, 0.002, 1), mats.frameDark);
  bracket.position.set(w / 2 - 0.03, -0.0015, -0.02);
  for (const m of [arm, knuckle, bracket]) { m.castShadow = true; m.receiveShadow = true; tray.add(m); }

  // ------------------------------------------------------------ laptop
  const laptop = new THREE.Group();
  laptop.name = 'laptop';
  const LW = 0.302, LD = 0.212, LH = 0.0155;
  laptop.position.set(-2.305, TRAY_TOP, -0.43);
  laptop.rotation.y = 0.035;
  const base = new THREE.Mesh(rbox(LW, LH, LD, 0.006, 3), mats.laptopAlu);
  base.position.y = LH / 2; base.castShadow = true; base.receiveShadow = true;
  laptop.add(base);
  // keyboard well (dark, faint backlight glow between keys)
  const keyGlow = new THREE.MeshStandardMaterial({ color: '#0c0d10', roughness: 0.8, emissive: new THREE.Color('#ffe7c4'), emissiveIntensity: 0.06 });
  const well = new THREE.Mesh(new THREE.BoxGeometry(0.276, 0.001, 0.112), keyGlow);
  well.position.set(0, LH + 0.0001, -0.032);
  laptop.add(well);
  // keys: instanced rounded boxes following a real QWERTY layout
  const U = 0.0186, GAP = 0.0028;
  const rowsSpec: { y: number; h: number; keys: number[] }[] = [
    { y: 0, h: 0.55, keys: Array(14).fill(1).map((_, i) => (i === 0 ? 1.5 : i === 13 ? 1.0 : (14.5 - 2.5) / 12)) },
    { y: 1, h: 1, keys: [...Array(13).fill(1), 1.5] },
    { y: 2, h: 1, keys: [1.5, ...Array(13).fill(1)] },
    { y: 3, h: 1, keys: [1.75, ...Array(11).fill(1), 1.75] },
    { y: 4, h: 1, keys: [2.25, ...Array(10).fill(1), 2.25] },
    { y: 5, h: 1, keys: [1, 1, 1, 1.25, 5.0, 1.25, 1, 1, 1, 1] },
  ];
  const keyGeo = rbox(1, 1, 1, 0.12, 2);
  const keyMats: THREE.Matrix4[] = [];
  let zCursor = -0.032 - 0.112 / 2 + 0.006; // back of the well
  for (const row of rowsSpec) {
    const total = row.keys.reduce((a, b) => a + b, 0);
    let x = -(total * U) / 2;
    const rh = row.h * U;
    for (const kw of row.keys) {
      const ww = kw * U - GAP;
      const isArrows = row.y === 5 && kw === 1 && x > 0.05;
      const hh = isArrows ? rh * 0.45 : rh - GAP;
      const m = new THREE.Matrix4().compose(
        v3(x + (kw * U) / 2, LH + 0.0009, zCursor + rh / 2 + (isArrows ? rh * 0.25 : 0)),
        new THREE.Quaternion(), v3(ww, 0.0016, hh),
      );
      keyMats.push(m);
      if (isArrows) keyMats.push(new THREE.Matrix4().compose(v3(x + (kw * U) / 2, LH + 0.0009, zCursor + rh * 0.25), new THREE.Quaternion(), v3(ww, 0.0016, hh)));
      x += kw * U;
    }
    zCursor += rh;
  }
  const keys = new THREE.InstancedMesh(keyGeo, mats.keys, keyMats.length);
  keyMats.forEach((m, i) => keys.setMatrixAt(i, m));
  keys.castShadow = false; keys.receiveShadow = true;
  laptop.add(keys);
  // trackpad
  const pad = new THREE.Mesh(rbox(0.128, 0.001, 0.074, 0.004, 2), mats.trackpad);
  pad.position.set(0, LH + 0.0001, LD / 2 - 0.044);
  laptop.add(pad);
  // front lip notch
  const notch = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.002, 0.002), mats.laptopDark);
  notch.position.set(0, LH - 0.003, LD / 2 + 0.0005);
  laptop.add(notch);
  // hinge barrel
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.26, 16).rotateZ(Math.PI / 2), mats.laptopDark);
  hinge.position.set(0, LH - 0.0005, -LD / 2 + 0.004);
  laptop.add(hinge);
  // lid: pivot at the hinge; modelled upright, display facing +z
  const lid = new THREE.Group();
  lid.position.set(0, LH, -LD / 2 + 0.004);
  const LIDH = 0.206, LIDT = 0.0048;
  const shellLid = new THREE.Mesh(rbox(LW, LIDH, LIDT, 0.005, 3), mats.laptopAlu);
  shellLid.position.set(0, LIDH / 2, -LIDT / 2);
  shellLid.castShadow = true;
  lid.add(shellLid);
  const glassFront = new THREE.Mesh(rbox(LW - 0.002, LIDH - 0.002, 0.0008, 0.004, 2), mats.laptopDark);
  glassFront.position.set(0, LIDH / 2, 0.0002);
  lid.add(glassFront);
  const screen = new LaptopScreen();
  const DW = 0.284, DH = DW * (200 / 320); // 16:10 active area
  const DCY = LIDH / 2 + 0.003;
  const screenMat = new THREE.MeshBasicMaterial({ map: screen.world, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: false });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), screenMat);
  screenMesh.position.set(0, DCY, 0.0008);
  screenMesh.name = 'laptop:screen';
  lid.add(screenMesh);
  const cam = new THREE.Mesh(new THREE.CircleGeometry(0.0015, 8), mats.black);
  cam.position.set(0, LIDH - 0.006, 0.0007);
  lid.add(cam);
  lid.rotation.x = -(112 - 90) * Math.PI / 180;
  laptop.add(lid);
  // screen glow onto the keyboard, tray and the seatback ahead
  // (a soft spot rather than a RectAreaLight: LTC area lights produce negative/saturated
  // artefacts on surfaces this close to the emitter plane, e.g. the keyboard deck)
  const screenLight = new THREE.SpotLight(new THREE.Color('#9fb6ff'), 0.35, 1.6, 1.25, 1.0, 2);
  screenLight.position.set(0, DCY, 0.03);
  screenLight.target.position.set(0, DCY - 0.05, 0.6);
  lid.add(screenLight, screenLight.target);
  // contact shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(LW * 1.25, LD * 1.3).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, alphaMap: tex.boxBlob(), depthWrite: false }));
  blob.position.y = 0.0006;
  blob.layers.set(1);
  laptop.add(blob);
  laptop.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== blob && o !== screenMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // ------------------------------------------------------------ earbud charging case
  const earbuds = new THREE.Group();
  earbuds.name = 'earbuds';
  earbuds.position.set(-2.497, TRAY_TOP, -0.355);
  earbuds.rotation.y = 0.32;
  const caseBody = new THREE.Mesh(rbox(0.046, 0.021, 0.06, 0.0095, 4), mats.earbud);
  caseBody.position.y = 0.0105;
  caseBody.castShadow = true; caseBody.receiveShadow = true;
  const lidLine = new THREE.Mesh(rbox(0.0462, 0.0008, 0.0602, 0.004, 2), new THREE.MeshStandardMaterial({ color: '#bcb8ae', roughness: 0.5 }));
  lidLine.position.y = 0.0145;
  const earbudLed = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.002, 0.0006),
    new THREE.MeshStandardMaterial({ color: '#111', emissive: new THREE.Color('#7dffa8'), emissiveIntensity: 0 }));
  earbudLed.position.set(0, 0.012, 0.0302);
  const ebBlob = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.09).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, alphaMap: tex.blob(), depthWrite: false }));
  ebBlob.position.y = 0.0006; ebBlob.layers.set(1);
  earbuds.add(caseBody, lidLine, earbudLed, ebBlob);

  return {
    tray, trayHalves: halves, laptop, lid, screen, screenMesh, screenLight, earbuds, earbudLed, keyGlow,
    displaySize: { w: DW, h: DH, cy: DCY },
  };
}

// ---------------------------------------------------------------- soft goods
/** A blanket draped over an occupied seat (a sleeping passenger), plus pillow. */
export function sleeperBlanket(mat: THREE.Material, pillowMat: THREE.Material, seed: number): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.62, 1.15, 26, 40);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const frontZ = (y: number) => 0.035 + (y - 0.4) * ((0.19 - 0.035) / (1.06 - 0.4));
  const rnd = (a: number) => Math.sin(a * 12.9898 + seed * 78.233) * 0.5 + 0.5;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 0.31; // -1..1 across
    const v = 0.5 - p.getY(i) / 1.15; // 0 (shoulders) .. 1 (feet)
    // path down the backrest, across the cushion, down over the leg rest
    let y: number, z: number, ny: number, nz: number;
    if (v < 0.42) {
      const t = v / 0.42; y = 0.98 - t * 0.48; z = frontZ(y) - 0.07; ny = 0.25; nz = -1;
    } else if (v < 0.8) {
      const t = (v - 0.42) / 0.38; y = 0.48; z = -0.04 - t * 0.44; ny = 1; nz = -0.1;
    } else {
      const t = (v - 0.8) / 0.2; y = 0.47 - t * 0.27; z = -0.5 - t * 0.04; ny = 0.1; nz = -1;
    }
    const nl = Math.hypot(ny, nz); ny /= nl; nz /= nl;
    // body volume under the blanket: torso, then two legs
    const torso = v < 0.45 ? 0.15 * Math.sqrt(Math.max(0, 1 - Math.pow(u / 0.78, 2))) : 0;
    const legs = v >= 0.42 ? 0.12 * Math.max(0, Math.cos(Math.abs(Math.abs(u) - 0.33) * 3.4)) * (v < 0.85 ? 1 : 0.6) : 0;
    const hip = v > 0.35 && v < 0.55 ? 0.05 * (1 - Math.abs(u)) : 0;
    let h = Math.max(torso, legs) + hip + 0.015;
    // sides fall away
    const side = Math.max(0, Math.abs(u) - 0.72) / 0.28;
    h -= side * side * 0.12;
    const wr = 0.006 * Math.sin(u * 9 + v * 13 + seed) + 0.004 * rnd(u * 3 + v * 7);
    const x = u * 0.31 * (1 + 0.06 * side);
    p.setXYZ(i, x, y + ny * (h + wr) - side * 0.06, z + nz * (h + wr) * (v < 0.42 ? 1 : 1));
  }
  geo.computeVertexNormals();
  const blanket = new THREE.Mesh(geo, mat);
  blanket.castShadow = true; blanket.receiveShadow = true;
  g.add(blanket);
  const pillow = new THREE.Mesh(rbox(0.3, 0.17, 0.08, 0.035, 4), pillowMat);
  pillow.position.set(0.04 * (seed % 2 ? 1 : -1), 1.02, frontZ(1.02) - 0.06);
  pillow.rotation.set(-0.25, 0, (seed % 2 ? 1 : -1) * 0.12);
  pillow.castShadow = true; pillow.receiveShadow = true;
  g.add(pillow);
  return g;
}

/** Folded blanket and pillow left on the empty seat beside the visitor. */
export function foldedBlanket(mat: THREE.Material, pillowMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const layer = new THREE.Mesh(rbox(0.34 - i * 0.004, 0.022, 0.26 - i * 0.004, 0.01, 3), mat);
    layer.position.set(0.01 * i, 0.462 + i * 0.021, -0.27 + i * 0.002);
    layer.rotation.y = 0.06 + i * 0.015;
    layer.castShadow = true; layer.receiveShadow = true;
    g.add(layer);
  }
  const pillow = new THREE.Mesh(rbox(0.32, 0.2, 0.085, 0.04, 4), pillowMat);
  pillow.position.set(-0.02, 0.62, 0.02);
  pillow.rotation.set(-0.28, 0.05, 0.02);
  pillow.castShadow = true; pillow.receiveShadow = true;
  g.add(pillow);
  // a sealed water bottle in the console drink well area of the neighbour
  return g;
}

/** A small clear water cup on the visitor's drink surface. */
export function waterCup(): THREE.Group {
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.025, 0.085, 20, 1, true),
    new THREE.MeshStandardMaterial({ color: '#cfe0ff', roughness: 0.05, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  cup.position.y = 0.0425;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.0255, 0.05, 20),
    new THREE.MeshStandardMaterial({ color: '#7f9ccc', roughness: 0.1, transparent: true, opacity: 0.25, depthWrite: false }));
  water.position.y = 0.026;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.0012, 6, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e8eefc', roughness: 0.2 }));
  rim.position.y = 0.085;
  for (const m of [cup, water]) m.layers.set(1);
  g.add(cup, water, rim);
  void tube;
  return g;
}
