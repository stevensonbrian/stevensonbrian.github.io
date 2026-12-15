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
  uniform vec3 uEarth; uniform vec3 uSea; uniform float uCity; uniform vec3 uGlitter; uniform float uHazeDist;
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
    // fields and woodland (albedo x key light from the active look); variation kept low-contrast
    float fields = fbm3(p / 9000.0 + 2.0);
    vec3 earth = uEarth * (0.75 + 0.5 * fields);
    vec3 col = mix(uSea, earth, land) * uMoonI;
    // moon glitter on open water
    vec3 V = normalize(vW);
    float wv = vnoise(p / 300.0 + uTime * 0.05) + 0.5*vnoise(p / 90.0 - uTime*0.08);
    vec3 N = normalize(vec3((wv-0.75)*0.08, 1.0, (vnoise(p/260.0 + 5.0)-0.5)*0.08));
    vec3 R = reflect(V, N);
    float spec = pow(max(dot(R, uMoon), 0.0), 220.0);
    col += uGlitter * spec * (1.0 - land) * 0.6 * uMoonI;
    // city lights fade a little into the haze but survive further than terrain
    float haze = 1.0 - exp(-dist / uHazeDist);
    col = mix(col, uHaze, haze);
    if (uCity > 0.001) {
      vec3 L = lights(p, foot, land, town);
      // diffuse amber glow over built-up areas (scattered street light), then the point lights
      col += vec3(1.0, 0.55, 0.22) * 0.05 * min(town, 1.5) * exp(-dist / 120000.0) * uCity;
      col += L * 9.0 * exp(-dist / 160000.0) * uCity;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const cloudFrag = /* glsl */ `
  uniform vec2 uOff; uniform vec3 uMoon; uniform float uMoonI; uniform float uScale; uniform float uCover;
  uniform float uOpacity; uniform vec3 uHaze; uniform float uSeed;
  uniform vec3 uShadowCol; uniform vec3 uLitCol; uniform vec3 uRim; uniform float uCity; uniform float uHazeDist;
  uniform float uFlash; uniform vec2 uFlashPos;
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
    vec3 V = normalize(vW);
    float back = pow(max(dot(-V, -uMoon) * -1.0, 0.0), 2.0);
    vec3 col = mix(uShadowCol, uLitCol, lit * (0.4 + 0.6 * thick)) * uMoonI;
    // thin edges glow with the key light; strongest looking toward it (forward scattering)
    float fwd = pow(max(dot(V, uMoon), 0.0), 6.0);
    col += uRim * (1.0 - thick) * (0.35 + 0.65 * lit) * (0.6 + 0.8 * back + 2.5 * fwd) * uMoonI;
    col += uRim * fwd * thick * 0.6 * uMoonI;
    // warm city glow from below on thin cloud
    if (uCity > 0.001) {
      float lf = landField(p); float town = townField(p) * smoothstep(0.48, 0.52, lf);
      col += vec3(0.30, 0.15, 0.05) * min(town, 1.5) * (1.0 - thick * 0.5) * 0.35 * uCity;
    }
    // lightning: a flash inside the deck lights it from within around the strike
    if (uFlash > 0.001) {
      vec2 fd = (p - uOff - uFlashPos) / 9000.0;
      float fl = exp(-dot(fd, fd)) * (0.5 + 0.8 * thick) * (0.6 + 0.4 * fbm3(p / 2500.0));
      col += vec3(0.55, 0.6, 0.85) * uFlash * fl;
    }
    float haze = 1.0 - exp(-dist / uHazeDist);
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
  uniform vec3 uZen; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uAir;
  uniform float uMoonDisk; uniform float uSunDisk; uniform vec3 uSunCol; uniform float uSunGlow;
  uniform float uStars; uniform float uAurora; uniform float uFlash;
  varying vec3 vDir;
  ${NOISE}
  void main(){
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHor, uMid, smoothstep(-0.03, 0.16, h));
    col = mix(col, uZen, smoothstep(0.14, 0.75, h));
    // thin airglow / twilight band hugging the horizon
    col += uAir * exp(-abs(h + 0.012) * 70.0);
    float md = dot(d, uMoon);
    // low sun: a broad warm band along the horizon, strongest under the sun, plus Mie glow and disk
    if (uSunGlow > 0.001) {
      vec2 ha = normalize(d.xz + 1e-5), hs = normalize(uMoon.xz + 1e-5);
      float az = 0.5 + 0.5 * dot(ha, hs);
      float band = exp(-max(h + 0.02, 0.0) * 9.0) * (0.25 + 0.75 * pow(az, 3.0));
      col += uSunCol * uSunGlow * (band * 0.55 + 0.5 * exp((md - 1.0) * 60.0) + 1.2 * exp((md - 1.0) * 900.0));
    }
    if (uSunDisk > 0.001) {
      float sang = acos(clamp(md, -1.0, 1.0));
      float spx = max(fwidth(sang), 1e-5);
      col += uSunCol * 6.0 * uSunDisk * smoothstep(0.0105 + spx, 0.0105 - spx, sang) * smoothstep(-0.02, 0.0, h);
    }
    // aurora: drifting curtains over the window side of the sky
    if (uAurora > 0.001 && h > -0.02) {
      float a = atan(d.z, d.x);
      float side = exp(-pow((a - 3.1416 * sign(a)) * 0.9, 2.0)) + 0.35 * exp(-pow((a + 2.2) * 1.2, 2.0));
      float x = a * 5.0 + 0.6 * sin(a * 2.0 + uTime * 0.03);
      float folds = fbm3(vec2(x * 1.6, uTime * 0.025)) ;
      float rays = 0.55 + 0.45 * vnoise(vec2(x * 22.0, uTime * 0.12));
      float base = 0.05 + 0.08 * folds;
      float body = smoothstep(base - 0.01, base + 0.03, h) * exp(-max(h - base, 0.0) * 4.2);
      float curtain = smoothstep(0.36, 0.72, folds) * body * rays * side;
      // a fainter second curtain further off
      float f2 = fbm3(vec2(x * 1.1 + 7.0, uTime * 0.018 + 3.0));
      curtain += 0.45 * smoothstep(0.45, 0.75, f2) * smoothstep(base + 0.02, base + 0.07, h) * exp(-max(h - base - 0.05, 0.0) * 6.0) * rays * side;
      vec3 ac = mix(vec3(0.12, 0.95, 0.45), vec3(0.75, 0.25, 0.7), smoothstep(base + 0.04, base + 0.32, h));
      col += ac * curtain * uAurora * 0.55;
    }
    // moon: soft halo + disk with faint maria
    col += vec3(0.55, 0.62, 0.8) * uMoonI * uMoonDisk * (0.025 * exp((md - 1.0) * 25.0) + 0.12 * exp((md - 1.0) * 1600.0));
    float ang = acos(clamp(md, -1.0, 1.0));
    float R = 0.0085; // ~0.5 deg radius (slightly generous for legibility)
    float px = max(fwidth(ang), 1e-5);
    float disk = smoothstep(R + px, R - px, ang);
    vec3 tang = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
    vec3 bit = cross(tang, uMoon);
    vec2 mp = vec2(dot(d - uMoon, tang), dot(d - uMoon, bit)) / R;
    float maria = vnoise(mp * 2.3 + 1.0) * 0.5 + vnoise(mp * 5.0) * 0.25;
    col = mix(col, vec3(1.35, 1.38, 1.45) * (0.82 + 0.25 * maria) * uMoonI, disk * uMoonDisk);
    // stars: sparse, anti-aliased, faint twinkle, absent near the horizon and the moon
    vec2 sc = vec2(atan(d.z, d.x), asin(clamp(h, -1.0, 1.0))) * 57.2958;
    const float CELL = 1.6;
    vec2 ci = floor(sc / CELL);
    vec2 cf = fract(sc / CELL);
    float hs = hash12(ci);
    if (hs < 0.11 && h > 0.06 && uStars > 0.001) {
      vec2 sp = 0.2 + 0.6 * hash22(ci + 3.0);
      vec2 dd = (cf - sp) * CELL;
      float fw = max(fwidth(sc.x), fwidth(sc.y));
      float sig = max(0.035, fw * 0.5);
      float mag = pow(hash12(ci + 9.0), 3.0);
      float tw = 0.85 + 0.15 * sin(uTime * (1.3 + hash12(ci + 1.0) * 2.0) + hs * 50.0);
      float s = mag * tw * (0.0012 / (sig*sig)) * exp(-dot(dd, dd) / (2.0 * sig * sig));
      s *= smoothstep(0.06, 0.25, h) * (1.0 - smoothstep(0.96, 0.995, md));
      col += vec3(0.85, 0.9, 1.0) * s * uStars;
    }
    // lightning below lights the underside of the sky faintly
    col += vec3(0.25, 0.28, 0.4) * uFlash * 0.12 * exp(-max(h, 0.0) * 6.0);
    if (h < -0.02) col = mix(col, uHaze, smoothstep(-0.02, -0.06, h));
    gl_FragColor = vec4(col, 1.0);
  }
`;

// ------------------------------------------------------------------ looks
export type SkyId = 'night' | 'aurora' | 'sunset' | 'storm' | 'day';
export const SKY_ORDER: SkyId[] = ['night', 'aurora', 'sunset', 'storm', 'day'];
export const SKY_LABEL: Record<SkyId, string> = {
  night: 'Clear night', aurora: 'Northern lights', sunset: 'Sunset', storm: 'Storm', day: 'Daylight',
};

type C = THREE.Color; type V = THREE.Vector3;
/** Everything that differs between looks; all fields blend linearly. */
interface Look {
  zen: C; mid: C; hor: C; air: C; haze: C; hazeDist: number;
  key: V; keyI: number; moonDisk: number; sunDisk: number; sunCol: C; sunGlow: number;
  stars: number; aurora: number;
  earth: C; sea: C; city: number; glitter: C;
  cloudShadow: C; cloudLit: C; cloudRim: C; cover: number[]; opacity: number[];
  storm: number; rain: number;
  // cabin response
  windowCol: C; windowI: number; keyCol: C; keyLight: number; reflScale: number;
  /** sunbeams in the cabin air, the warm film grade, and bloom */
  rays: number; rayCol: C; warm: number; bloom: number;
}
const c = (h: string) => new THREE.Color(h);
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const SUN_LOW = new THREE.Vector3(-0.72, 0.045, -0.69).normalize();
const SUN_HIGH = new THREE.Vector3(-0.62, 0.62, -0.48).normalize();

const LOOKS: Record<SkyId, Look> = {
  night: {
    zen: rgb(0.010, 0.016, 0.044), mid: rgb(0.020, 0.032, 0.080), hor: rgb(0.040, 0.056, 0.105), air: rgb(0.020, 0.030, 0.048),
    haze: rgb(0.022, 0.032, 0.066), hazeDist: 140000,
    key: MOON_DIR.clone(), keyI: 1, moonDisk: 1, sunDisk: 0, sunCol: rgb(1, 0.5, 0.2), sunGlow: 0, stars: 1, aurora: 0,
    earth: rgb(0.010, 0.012, 0.019), sea: rgb(0.004, 0.006, 0.014), city: 1, glitter: rgb(0.55, 0.62, 0.8),
    cloudShadow: rgb(0.016, 0.020, 0.040), cloudLit: rgb(0.075, 0.090, 0.135), cloudRim: rgb(0.06, 0.07, 0.10),
    cover: [0.5, 0.8, 2.0], opacity: [0.95, 0.7, 0], storm: 0, rain: 0,
    windowCol: c('#7f97d6'), windowI: 1, keyCol: c('#9fb6ff'), keyLight: 1.25, reflScale: 1,
    rays: 0.1, rayCol: c('#7f97d6'), warm: 0.12, bloom: 0.4,
  },
  aurora: {
    zen: rgb(0.006, 0.012, 0.030), mid: rgb(0.012, 0.026, 0.050), hor: rgb(0.026, 0.050, 0.070), air: rgb(0.02, 0.05, 0.04),
    haze: rgb(0.016, 0.030, 0.045), hazeDist: 160000,
    key: MOON_DIR.clone(), keyI: 0.7, moonDisk: 0, sunDisk: 0, sunCol: rgb(1, 0.5, 0.2), sunGlow: 0, stars: 1.25, aurora: 1,
    earth: rgb(0.020, 0.026, 0.030), sea: rgb(0.004, 0.008, 0.012), city: 0.15, glitter: rgb(0.3, 0.7, 0.5),
    cloudShadow: rgb(0.012, 0.022, 0.030), cloudLit: rgb(0.05, 0.10, 0.09), cloudRim: rgb(0.03, 0.09, 0.06),
    cover: [0.62, 0.9, 2.0], opacity: [0.85, 0.5, 0], storm: 0, rain: 0,
    windowCol: c('#6fd6a6'), windowI: 1.15, keyCol: c('#8fd8c0'), keyLight: 0.8, reflScale: 1,
    rays: 0.1, rayCol: c('#6fd6a6'), warm: 0.1, bloom: 0.42,
  },
  sunset: {
    zen: rgb(0.06, 0.08, 0.20), mid: rgb(0.30, 0.20, 0.30), hor: rgb(0.95, 0.42, 0.18), air: rgb(0.35, 0.12, 0.05),
    haze: rgb(0.30, 0.17, 0.16), hazeDist: 90000,
    key: SUN_LOW.clone(), keyI: 1, moonDisk: 0, sunDisk: 1, sunCol: rgb(1.0, 0.55, 0.22), sunGlow: 1.4, stars: 0, aurora: 0,
    earth: rgb(0.05, 0.035, 0.04), sea: rgb(0.03, 0.03, 0.05), city: 0.35, glitter: rgb(1.0, 0.55, 0.25),
    cloudShadow: rgb(0.16, 0.09, 0.14), cloudLit: rgb(0.95, 0.52, 0.30), cloudRim: rgb(1.0, 0.55, 0.25),
    cover: [0.5, 0.78, 2.0], opacity: [0.95, 0.75, 0], storm: 0, rain: 0,
    windowCol: c('#ff9a52'), windowI: 3.2, keyCol: c('#ff9d5c'), keyLight: 3.2, reflScale: 0.6,
    rays: 0.55, rayCol: rgb(1.0, 0.5, 0.2), warm: 0.85, bloom: 0.47,
  },
  storm: {
    zen: rgb(0.008, 0.010, 0.016), mid: rgb(0.014, 0.017, 0.026), hor: rgb(0.025, 0.028, 0.040), air: rgb(0.006, 0.008, 0.012),
    haze: rgb(0.018, 0.020, 0.030), hazeDist: 40000,
    key: MOON_DIR.clone(), keyI: 0.35, moonDisk: 0, sunDisk: 0, sunCol: rgb(1, 0.5, 0.2), sunGlow: 0, stars: 0, aurora: 0,
    earth: rgb(0.006, 0.007, 0.010), sea: rgb(0.003, 0.004, 0.008), city: 0.25, glitter: rgb(0.2, 0.2, 0.25),
    cloudShadow: rgb(0.024, 0.026, 0.036), cloudLit: rgb(0.085, 0.09, 0.115), cloudRim: rgb(0.03, 0.032, 0.042),
    cover: [0.2, 0.45, 0.35], opacity: [1.0, 0.9, 1.0], storm: 1, rain: 1,
    windowCol: c('#8a96b8'), windowI: 0.45, keyCol: c('#aab4d6'), keyLight: 0.35, reflScale: 1.3,
    rays: 0, rayCol: c('#8a96b8'), warm: 0, bloom: 0.38,
  },
  day: {
    zen: rgb(0.10, 0.25, 0.75), mid: rgb(0.25, 0.48, 0.95), hor: rgb(0.62, 0.76, 0.98), air: rgb(0.10, 0.12, 0.14),
    haze: rgb(0.55, 0.68, 0.90), hazeDist: 70000,
    key: SUN_HIGH.clone(), keyI: 1, moonDisk: 0, sunDisk: 1, sunCol: rgb(1.4, 1.3, 1.15), sunGlow: 0.35, stars: 0, aurora: 0,
    earth: rgb(0.10, 0.12, 0.08), sea: rgb(0.03, 0.08, 0.16), city: 0, glitter: rgb(1.2, 1.15, 1.0),
    cloudShadow: rgb(0.50, 0.56, 0.68), cloudLit: rgb(1.15, 1.15, 1.12), cloudRim: rgb(0.4, 0.4, 0.4),
    cover: [0.38, 0.78, 2.0], opacity: [1.0, 0.8, 0], storm: 0, rain: 0,
    windowCol: c('#cfe0ff'), windowI: 7.5, keyCol: c('#fff2dc'), keyLight: 5.5, reflScale: 0.25,
    rays: 0.45, rayCol: rgb(1.0, 0.94, 0.82), warm: 0.4, bloom: 0.45,
  },
};

function cloneLook(l: Look): Look {
  const o: any = {};
  for (const [k, v] of Object.entries(l)) o[k] = Array.isArray(v) ? [...v] : (v as any).clone ? (v as any).clone() : v;
  return o as Look;
}
function lerpLook(out: Look, a: Look, b: Look, t: number) {
  for (const k of Object.keys(out) as (keyof Look)[]) {
    const va = a[k] as any, vb = b[k] as any, vo = out[k] as any;
    if (typeof va === 'number') (out as any)[k] = va + (vb - va) * t;
    else if (Array.isArray(va)) for (let i = 0; i < va.length; i++) vo[i] = va[i] + (vb[i] - va[i]) * t;
    else if (va instanceof THREE.Color) vo.copy(va).lerp(vb, t);
    else if (va instanceof THREE.Vector3) vo.copy(va).lerp(vb, t).normalize();
  }
}

export class Exterior {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, 50, 900000);
  private ground: THREE.ShaderMaterial;
  private clouds: THREE.ShaderMaterial[] = [];
  private cloudMeshes: THREE.Mesh[] = [];
  private sky: THREE.ShaderMaterial;
  /** Aircraft position over the (procedural) earth, metres. */
  private pos = new THREE.Vector2(0, 0);
  private wind = new THREE.Vector2(0, 0);
  moonIntensity = 1;
  readonly haze = new THREE.Color(0.022, 0.032, 0.066);
  // looks
  sky_id: SkyId = 'night';
  readonly look: Look = cloneLook(LOOKS.night);
  private from: Look = cloneLook(LOOKS.night);
  private to: Look = LOOKS.night;
  private blend = 1;
  /** true while a change of look is in progress (shadows need refreshing) */
  changing = false;
  // lightning
  flash = 0;
  private flashPos = new THREE.Vector2();
  private nextStrike = 4;
  private strikeT = -1;
  private strikePulses: number[] = [];
  /** set false (reduced motion) to suppress lightning flashes */
  allowFlashes = true;

  constructor() {
    const common = () => ({
      uOff: { value: new THREE.Vector2() }, uMoon: { value: MOON_DIR.clone() }, uMoonI: { value: 1 },
      uTime: { value: 0 }, uHaze: { value: this.haze }, uHazeDist: { value: 140000 }, uCity: { value: 1 },
    });
    // sky
    this.sky = new THREE.ShaderMaterial({
      vertexShader: skyVert, fragmentShader: skyFrag, side: THREE.BackSide, depthWrite: false,
      uniforms: {
        ...common(), uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
        uAir: { value: new THREE.Color() }, uMoonDisk: { value: 1 }, uSunDisk: { value: 0 }, uSunCol: { value: new THREE.Color() },
        uSunGlow: { value: 0 }, uStars: { value: 1 }, uAurora: { value: 0 }, uFlash: { value: 0 },
      },
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(800000, 48, 32), this.sky);
    sky.renderOrder = 0;
    this.scene.add(sky);
    // ground
    this.ground = new THREE.ShaderMaterial({
      vertexShader: groundVert, fragmentShader: groundFrag, depthWrite: false,
      uniforms: { ...common(), uEarth: { value: new THREE.Color() }, uSea: { value: new THREE.Color() }, uGlitter: { value: new THREE.Color() } },
    });
    const gGeo = new THREE.PlaneGeometry(800000, 800000, 1, 1).rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(gGeo, this.ground);
    ground.position.y = -CRUISE_ALT;
    ground.renderOrder = 1;
    this.scene.add(ground);
    // cloud decks: broken stratocumulus, higher scattered patches, and (storm only) a towering deck just below us
    const layers = [
      { y: -CRUISE_ALT + 1800, scale: 9000, seed: 0 },
      { y: -CRUISE_ALT + 4200, scale: 17000, seed: 13.7 },
      { y: -1900, scale: 6500, seed: 41.3 },
    ];
    layers.forEach((L, i) => {
      const m = new THREE.ShaderMaterial({
        vertexShader: groundVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        uniforms: {
          ...common(), uScale: { value: L.scale }, uCover: { value: 0.5 }, uOpacity: { value: 1 }, uSeed: { value: L.seed },
          uShadowCol: { value: new THREE.Color() }, uLitCol: { value: new THREE.Color() }, uRim: { value: new THREE.Color() },
          uFlash: { value: 0 }, uFlashPos: { value: this.flashPos },
        },
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(800000, 800000).rotateX(-Math.PI / 2), m);
      mesh.position.y = L.y;
      mesh.renderOrder = 4 - i; // nearest deck drawn last
      this.clouds.push(m);
      this.cloudMeshes.push(mesh);
      this.scene.add(mesh);
    });
    this.scene.background = null;
    this.applyLook();
  }

  /** Change the view outside; `instant` skips the cross-fade. */
  setSky(id: SkyId, instant = false) {
    if (id === this.sky_id && this.blend >= 1) return;
    this.sky_id = id;
    this.from = cloneLook(this.look);
    this.to = LOOKS[id];
    this.blend = instant ? 1 : 0;
    if (instant) { lerpLook(this.look, this.from, this.to, 1); this.applyLook(); }
    this.changing = true;
  }

  private applyLook() {
    const L = this.look;
    this.haze.copy(L.haze);
    const su = this.sky.uniforms;
    su.uZen.value.copy(L.zen); su.uMid.value.copy(L.mid); su.uHor.value.copy(L.hor); su.uAir.value.copy(L.air);
    su.uMoonDisk.value = L.moonDisk; su.uSunDisk.value = L.sunDisk; su.uSunCol.value.copy(L.sunCol);
    su.uSunGlow.value = L.sunGlow; su.uStars.value = L.stars; su.uAurora.value = L.aurora;
    const gu = this.ground.uniforms;
    gu.uEarth.value.copy(L.earth); gu.uSea.value.copy(L.sea); gu.uGlitter.value.copy(L.glitter);
    for (const m of [this.sky, this.ground, ...this.clouds]) {
      m.uniforms.uMoon.value.copy(L.key);
      m.uniforms.uHazeDist.value = L.hazeDist;
      m.uniforms.uCity.value = L.city;
    }
    this.clouds.forEach((m, i) => {
      m.uniforms.uShadowCol.value.copy(L.cloudShadow); m.uniforms.uLitCol.value.copy(L.cloudLit); m.uniforms.uRim.value.copy(L.cloudRim);
      m.uniforms.uCover.value = L.cover[i]; m.uniforms.uOpacity.value = L.opacity[i];
      this.cloudMeshes[i].visible = L.opacity[i] > 0.01 && L.cover[i] < 1.6;
    });
  }

  private updateLightning(dt: number) {
    const storm = this.look.storm;
    if (storm < 0.5 || !this.allowFlashes) { this.flash = 0; this.strikeT = -1; return; }
    if (this.strikeT < 0) {
      this.nextStrike -= dt;
      if (this.nextStrike <= 0) {
        // a strike: at most two pulses within half a second (well under 3 flashes/s)
        this.strikeT = 0;
        this.strikePulses = Math.random() < 0.5 ? [0] : [0, 0.22 + Math.random() * 0.15];
        const ang = Math.PI - 0.8 + Math.random() * 1.6; // mostly on the window (-x) side
        const r = 6000 + Math.random() * 26000;
        this.flashPos.set(Math.cos(ang) * r, Math.sin(ang) * r);
        this.nextStrike = 4 + Math.random() * 7;
      }
      this.flash = 0;
      return;
    }
    this.strikeT += dt;
    let f = 0;
    for (const t0 of this.strikePulses) { const u = this.strikeT - t0; if (u >= 0) f = Math.max(f, Math.exp(-u * 11) * (u < 0.03 ? u / 0.03 : 1)); }
    this.flash = f * storm;
    if (this.strikeT > 1.2) this.strikeT = -1;
  }

  update(dt: number, time: number, cabinCam: THREE.PerspectiveCamera, motionScale: number) {
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 2.5);
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      lerpLook(this.look, this.from, this.to, t);
      this.applyLook();
      if (this.blend >= 1) this.changing = false;
    } else this.changing = false;
    this.updateLightning(dt);
    // fly toward -Z (heading over the procedural earth)
    this.pos.y -= GROUND_SPEED * dt * motionScale;
    this.wind.x += 6 * dt * motionScale; this.wind.y += 4 * dt * motionScale;
    // slow high-cirrus modulation of moonlight
    const flicker = 0.88 + 0.12 * (0.5 + 0.5 * Math.sin(time * 0.021) * Math.sin(time * 0.0137 + 1.2));
    this.moonIntensity = flicker * this.look.keyI;
    const set = (m: THREE.ShaderMaterial, off: THREE.Vector2) => {
      m.uniforms.uOff.value.copy(off);
      m.uniforms.uTime.value = time;
      m.uniforms.uMoonI.value = this.moonIntensity;
    };
    set(this.ground, this.pos);
    set(this.sky, this.pos);
    this.sky.uniforms.uFlash.value = this.flash;
    this.clouds.forEach((m, i) => {
      set(m, this.pos.clone().add(this.wind.clone().multiplyScalar(i === 1 ? 1.6 : i === 2 ? 2.2 : 1)));
      m.uniforms.uFlash.value = this.flash;
    });

    this.camera.fov = cabinCam.fov;
    this.camera.aspect = cabinCam.aspect;
    this.camera.updateProjectionMatrix();
    cabinCam.getWorldQuaternion(this.camera.quaternion);
    this.camera.position.set(0, 0, 0);
    this.camera.updateMatrixWorld();
  }
}
