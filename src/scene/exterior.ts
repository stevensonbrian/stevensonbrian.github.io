import * as THREE from 'three';
import { CRUISE_ALT, GROUND_SPEED } from '../core/constants';

/**
 * The world outside: rendered in its own scene with a far-plane camera that
 * shares the cabin camera's orientation (translation of the head is
 * irrelevant at these distances). Units are metres; the aircraft sits at the
 * origin, ground at -CRUISE_ALT.
 */

export const MOON_DIR = new THREE.Vector3(-0.78, 0.34, -0.53).normalize();

const NOISE = /* glsl */ `
  float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
    return mix(mix(hash12(i), hash12(i+vec2(1,0)), u.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), u.x), u.y);
  }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*vnoise(p); p = p*2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
  float fbm3(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<3;i++){ s += a*vnoise(p); p = p*2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }

  // Land/sea mask (0..1): broad coastlines with fjord-like detail
  float landField(vec2 p){
    float n = fbm(p / 140000.0 + vec2(3.7, 1.3)) + 0.16;
    n += 0.22 * (fbm3(p / 26000.0 + 9.0) - 0.5);
    return n;
  }
  // Town density at p (sum of gaussian towns on a 7 km lattice)
  float townField(vec2 p){
    vec2 cell = floor(p / 7000.0);
    float acc = 0.0;
    for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){
      vec2 c = cell + vec2(float(i), float(j));
      float h = hash12(c);
      if (h < 0.42) {
        vec2 ctr = (c + 0.15 + 0.7*hash22(c + 7.0)) * 7000.0;
        float rad = mix(300.0, 3200.0, pow(hash12(c + 3.0), 3.0));
        vec2 d = p - ctr;
        acc += exp(-dot(d,d)/(rad*rad)) * (0.45 + 0.8*hash12(c + 5.0));
      }
    }
    return acc;
  }
`;

const groundVert = /* glsl */ `
  varying vec3 vW;
  void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;
const groundFrag = /* glsl */ `
  uniform vec2 uOff; uniform vec3 uMoon; uniform float uMoonI; uniform float uTime; uniform vec3 uHaze;
  varying vec3 vW;
  ${NOISE}
  vec3 lights(vec2 p, float foot, float land, float town){
    vec3 sodium = vec3(1.0, 0.58, 0.22), led = vec3(0.95, 0.88, 0.78);
    // street-grid lights in towns (one candidate per 70 m cell)
    const float S = 70.0;
    vec2 g = p / S; vec2 gi = floor(g);
    vec2 jit = (hash22(gi) - 0.5) * 0.7;
    vec2 d = (fract(g) - 0.5 - jit) * S;
    float present = step(hash12(gi + 11.0), town * 1.3 + 0.012) * land;
    float sig = max(5.0, foot * 0.55);
    float pt = present * (25.0 / (sig*sig)) * exp(-dot(d,d) / (2.0*sig*sig));
    float avg = min(town * 1.3 + 0.012, 1.0) * land * (6.283 * 25.0) / (S*S);
    float w = smoothstep(S*0.35, S*1.2, foot);
    float grid = mix(pt, avg, w);
    vec3 col = mix(sodium, led, step(0.7, hash12(gi + 2.0))) * grid * (0.6 + 0.8*hash12(gi + 4.0));
    // highways: iso-lines of a warped noise field, lit in sodium
    float n = fbm3(p / 23000.0 + vec2(1.7, 8.3));
    float gw = max(fwidth(n), 1e-6) / max(foot, 1e-3); // d(n)/dmetre
    float distM = abs(n - 0.5) / gw;
    float halfW = 14.0, eff = max(halfW, foot * 0.6);
    float road = smoothstep(eff, 0.0, distM) * (halfW / eff);
    float seg = smoothstep(0.35, 0.6, vnoise(p / 9000.0 + 3.0));
    col += sodium * road * land * seg * (0.5 + 1.5 * clamp(town * 2.0, 0.0, 1.0)) * 0.55;
    return col;
  }
  void main(){
    vec2 p = vW.xz + uOff;
    float dist = length(vW);
    vec2 fwp = fwidth(p); float foot = max(fwp.x, fwp.y);
    float lf = landField(p);
    float aa = clamp(fwidth(lf), 0.002, 0.05);
    float land = smoothstep(0.5 - aa, 0.5 + aa, lf);
    float town = townField(p) * land;
    // moonlit snow-covered land with dark forest, very dark sea
    // dark, faintly moonlit fields and woodland; variation kept low-contrast so it never reads as waves
    float fields = fbm3(p / 9000.0 + 2.0);
    vec3 earth = vec3(0.010, 0.012, 0.019) * (0.75 + 0.5 * fields);
    vec3 sea = vec3(0.004, 0.006, 0.014);
    vec3 col = mix(sea, earth, land) * uMoonI;
    // moon glitter on open water
    vec3 V = normalize(vW);
    float wv = vnoise(p / 300.0 + uTime * 0.05) + 0.5*vnoise(p / 90.0 - uTime*0.08);
    vec3 N = normalize(vec3((wv-0.75)*0.08, 1.0, (vnoise(p/260.0 + 5.0)-0.5)*0.08));
    vec3 R = reflect(V, N);
    float spec = pow(max(dot(R, uMoon), 0.0), 220.0);
    col += vec3(0.55, 0.62, 0.8) * spec * (1.0 - land) * 0.6 * uMoonI;
    // city lights fade a little into the haze but survive further than terrain
    vec3 L = lights(p, foot, land, town);
    float haze = 1.0 - exp(-dist / 140000.0);
    col = mix(col, uHaze, haze);
    // diffuse amber glow over built-up areas (scattered street light), then the point lights
    col += vec3(1.0, 0.55, 0.22) * 0.05 * min(town, 1.5) * exp(-dist / 120000.0);
    col += L * 9.0 * exp(-dist / 160000.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const cloudFrag = /* glsl */ `
  uniform vec2 uOff; uniform vec3 uMoon; uniform float uMoonI; uniform float uScale; uniform float uCover;
  uniform float uOpacity; uniform vec3 uHaze; uniform float uSeed;
  varying vec3 vW;
  ${NOISE}
  float cells(vec2 q){
    vec2 i = floor(q), f = fract(q); float d = 1.0;
    for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++){
      vec2 g = vec2(float(x), float(y)); vec2 o = hash22(i + g);
      vec2 r = g + o - f; d = min(d, dot(r, r));
    }
    return 1.0 - sqrt(d);
  }
  float dens(vec2 p){
    vec2 q = p / uScale + uSeed;
    float w = fbm3(q * 0.45 + 4.0);
    q += (w - 0.5) * 1.4;
    float clump = fbm3(q * 0.33 + 2.0);              // where the cloud fields are
    float base = (fbm(q) - 0.5) * 1.6 + 0.5;          // cloud-scale structure
    float puff = cells(q * 2.6) * 0.6 + cells(q * 6.1 + 3.0) * 0.4;
    return (clump - 0.5) * 2.4 + base * 0.55 + puff * 0.22 + 0.05;
  }
  void main(){
    vec2 p = vW.xz + uOff;
    float dist = length(vW);
    float n = dens(p);
    float soft = 0.1 + clamp(fwidth(n) * 1.2, 0.0, 0.16);
    float c = smoothstep(uCover, uCover + soft, n);
    if (c < 0.003) discard;
    // shading normal from a smoother version of the field (puffy forms, not ripples)
    // shading normal from the puff (cellular) field: each billow gets a lit and a shaded flank
    vec2 qs = p / uScale + uSeed;
    float pe = 0.035;
    float c0 = cells(qs * 2.6), cx = cells((qs + vec2(pe, 0.0)) * 2.6), cz = cells((qs + vec2(0.0, pe)) * 2.6);
    float b0 = fbm3(qs * 0.9), bx = fbm3((qs + vec2(pe, 0.0)) * 0.9), bz = fbm3((qs + vec2(0.0, pe)) * 0.9);
    vec2 grad = vec2(cx - c0, cz - c0) * 0.55 + vec2(bx - b0, bz - b0) * 1.2;
    // fade the billow relief with distance (it would only alias near the horizon)
    grad *= 1.0 - smoothstep(40000.0, 120000.0, dist);
    vec3 Nn = normalize(vec3(-grad.x * 9.0, 1.0, -grad.y * 9.0));
    float lit = clamp(dot(Nn, uMoon) * 0.8 + 0.2, 0.0, 1.0);
    float thick = smoothstep(uCover, uCover + 0.35, n);
    vec3 shadowCol = vec3(0.016, 0.020, 0.040);
    vec3 litCol = vec3(0.075, 0.090, 0.135);
    // moon is ahead-left: clouds are partly back-lit, so thin edges glow silver
    vec3 V = normalize(vW);
    float back = pow(max(dot(-V, -uMoon) * -1.0, 0.0), 2.0);
    vec3 col = mix(shadowCol, litCol, lit * (0.4 + 0.6 * thick)) * uMoonI;
    col += vec3(0.06, 0.07, 0.10) * (1.0 - thick) * (0.35 + 0.65 * lit) * (0.6 + 0.8 * back) * uMoonI;
    // warm city glow from below on thin cloud
    float town = 0.0;
    { float lf = landField(p); town = townField(p) * smoothstep(0.48, 0.52, lf); }
    col += vec3(0.30, 0.15, 0.05) * min(town, 1.5) * (1.0 - thick * 0.5) * 0.35;
    float haze = 1.0 - exp(-dist / 150000.0);
    col = mix(col, uHaze, haze * 0.9);
    float a = c * uOpacity * (1.0 - smoothstep(250000.0, 380000.0, dist));
    gl_FragColor = vec4(col * a, a);
  }
`;

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main(){ vDir = position; vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uMoon; uniform float uMoonI; uniform float uTime; uniform vec3 uHaze;
  varying vec3 vDir;
  ${NOISE}
  void main(){
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 zen = vec3(0.010, 0.016, 0.044);
    vec3 mid = vec3(0.020, 0.032, 0.080);
    vec3 hor = vec3(0.040, 0.056, 0.105);
    vec3 col = mix(hor, mid, smoothstep(-0.03, 0.16, h));
    col = mix(col, zen, smoothstep(0.14, 0.75, h));
    // thin airglow band hugging the horizon
    col += vec3(0.020, 0.030, 0.048) * exp(-abs(h + 0.012) * 70.0);
    // moon: soft halo + disk with faint maria
    float md = dot(d, uMoon);
    col += vec3(0.55, 0.62, 0.8) * uMoonI * (0.025 * exp((md - 1.0) * 25.0) + 0.12 * exp((md - 1.0) * 1600.0));
    float ang = acos(clamp(md, -1.0, 1.0));
    float R = 0.0085; // ~0.5 deg radius (slightly generous for legibility)
    float px = max(fwidth(ang), 1e-5);
    float disk = smoothstep(R + px, R - px, ang);
    vec3 tang = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
    vec3 bit = cross(tang, uMoon);
    vec2 mp = vec2(dot(d - uMoon, tang), dot(d - uMoon, bit)) / R;
    float maria = vnoise(mp * 2.3 + 1.0) * 0.5 + vnoise(mp * 5.0) * 0.25;
    col = mix(col, vec3(1.35, 1.38, 1.45) * (0.82 + 0.25 * maria) * uMoonI, disk);
    // stars: sparse, anti-aliased, faint twinkle, absent near the horizon and the moon
    vec2 sc = vec2(atan(d.z, d.x), asin(clamp(h, -1.0, 1.0))) * 57.2958;
    const float CELL = 1.6;
    vec2 ci = floor(sc / CELL);
    vec2 cf = fract(sc / CELL);
    float hs = hash12(ci);
    if (hs < 0.11 && h > 0.06) {
      vec2 sp = 0.2 + 0.6 * hash22(ci + 3.0);
      vec2 dd = (cf - sp) * CELL;
      float fw = max(fwidth(sc.x), fwidth(sc.y));
      float sig = max(0.035, fw * 0.5);
      float mag = pow(hash12(ci + 9.0), 3.0);
      float tw = 0.85 + 0.15 * sin(uTime * (1.3 + hash12(ci + 1.0) * 2.0) + hs * 50.0);
      float s = mag * tw * (0.0012 / (sig*sig)) * exp(-dot(dd, dd) / (2.0 * sig * sig));
      s *= smoothstep(0.06, 0.25, h) * (1.0 - smoothstep(0.96, 0.995, md));
      col += vec3(0.85, 0.9, 1.0) * s;
    }
    if (h < -0.02) col = mix(col, uHaze, smoothstep(-0.02, -0.06, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Exterior {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 50, 900000);
  private ground: THREE.ShaderMaterial;
  private clouds: THREE.ShaderMaterial[] = [];
  private sky: THREE.ShaderMaterial;
  /** Aircraft position over the (procedural) earth, metres. */
  private pos = new THREE.Vector2(0, 0);
  private wind = new THREE.Vector2(0, 0);
  moonIntensity = 1;
  readonly haze = new THREE.Color(0.022, 0.032, 0.066);

  constructor() {
    const common = () => ({
      uOff: { value: new THREE.Vector2() }, uMoon: { value: MOON_DIR.clone() }, uMoonI: { value: 1 },
      uTime: { value: 0 }, uHaze: { value: this.haze },
    });
    // sky
    this.sky = new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: common(), side: THREE.BackSide, depthWrite: false });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(800000, 48, 32), this.sky);
    sky.renderOrder = 0;
    this.scene.add(sky);
    // ground
    this.ground = new THREE.ShaderMaterial({ vertexShader: groundVert, fragmentShader: groundFrag, uniforms: common(), depthWrite: false });
    const gGeo = new THREE.PlaneGeometry(800000, 800000, 1, 1).rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(gGeo, this.ground);
    ground.position.y = -CRUISE_ALT;
    ground.renderOrder = 1;
    this.scene.add(ground);
    // two cloud decks: a broken stratocumulus layer and higher scattered patches
    const layers = [
      { y: -CRUISE_ALT + 1800, scale: 9000, cover: 0.5, opacity: 0.95, seed: 0 },
      { y: -CRUISE_ALT + 4200, scale: 17000, cover: 0.8, opacity: 0.7, seed: 13.7 },
    ];
    layers.forEach((L, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: groundVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: { ...common(), uScale: { value: L.scale }, uCover: { value: L.cover }, uOpacity: { value: L.opacity }, uSeed: { value: L.seed } },
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(800000, 800000).rotateX(-Math.PI / 2), m);
      mesh.position.y = L.y;
      mesh.renderOrder = 2 + i;
      this.clouds.push(m);
      this.scene.add(mesh);
    });
    this.scene.background = null;
  }

  update(dt: number, time: number, cabinCam: THREE.PerspectiveCamera, motionScale: number) {
    // fly toward -Z (heading over the procedural earth)
    this.pos.y -= GROUND_SPEED * dt * motionScale;
    this.wind.x += 6 * dt * motionScale; this.wind.y += 4 * dt * motionScale;
    // slow high-cirrus modulation of moonlight
    this.moonIntensity = 0.88 + 0.12 * (0.5 + 0.5 * Math.sin(time * 0.021) * Math.sin(time * 0.0137 + 1.2));
    const set = (m: THREE.ShaderMaterial, off: THREE.Vector2) => {
      m.uniforms.uOff.value.copy(off);
      m.uniforms.uTime.value = time;
      m.uniforms.uMoonI.value = this.moonIntensity;
    };
    set(this.ground, this.pos);
    set(this.sky, this.pos);
    this.clouds.forEach((m, i) => set(m, this.pos.clone().add(this.wind.clone().multiplyScalar(i ? 1.6 : 1))));

    this.camera.fov = cabinCam.fov;
    this.camera.aspect = cabinCam.aspect;
    this.camera.updateProjectionMatrix();
    cabinCam.getWorldQuaternion(this.camera.quaternion);
    this.camera.position.set(0, 0, 0);
    this.camera.updateMatrixWorld();
  }
}
