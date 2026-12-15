import * as THREE from 'three';

/**
 * Sunbeams through the port-side windows. The cabin has one row of identical
 * windows on a regular pitch, so whether a point in the cabin is lit is a cheap
 * test: trace it back along the light direction to the window plane and check
 * whether it lands inside a window outline. The pixel pipeline ray-marches this
 * per pixel for the haze in the air; the dust and air particles use the same test.
 */
export interface ShaftParams {
  /** Direction the light travels (from the sun into the cabin), world space. */
  dir: THREE.Vector3;
  color: THREE.Color;
  strength: number;
  /** our own window's transmission (electrochromic dimming) */
  ourLevel: number;
  wallX: number; cy: number; halfZ: number; halfY: number;
  pitch: number; z0: number; zMin: number; zMax: number;
  time: number;
  /** the sun/moon light whose shadow map cuts the beams where seats and walls block them */
  light: THREE.DirectionalLight | null;
}

export const SHAFT_GLSL = /* glsl */ `
  uniform vec3 uShDir; uniform vec3 uShCol; uniform float uShStrength; uniform float uShOur;
  uniform float uShWallX; uniform float uShCY; uniform float uShHZ; uniform float uShHY;
  uniform float uShPitch; uniform float uShZ0; uniform float uShZMin; uniform float uShZMax;
  // 0..1: how much sunlight reaches world point p through the port windows
  float shaftAt(vec3 p){
    if (uShDir.x < 0.05) return 0.0;
    float t = (p.x - uShWallX) / uShDir.x;
    if (t < 0.0) return 0.0;
    vec3 q = p - uShDir * t;
    if (q.z < uShZMin || q.z > uShZMax) return 0.0;
    float k = floor((q.z - uShZ0) / uShPitch + 0.5);
    vec2 e = vec2((q.z - (uShZ0 + k * uShPitch)) / uShHZ, (q.y - uShCY) / uShHY);
    float s = pow(abs(e.x), 2.7) + pow(abs(e.y), 2.7);
    float m = smoothstep(1.0, 0.6, s) * exp(-t * 0.4);
    if (abs(k) < 0.5) m *= uShOur;
    return m;
  }
`;

export function shaftUniforms(): Record<string, THREE.IUniform> {
  return {
    uShDir: { value: new THREE.Vector3(1, 0, 0) }, uShCol: { value: new THREE.Color() }, uShStrength: { value: 0 }, uShOur: { value: 1 },
    uShWallX: { value: -2.6 }, uShCY: { value: 1.1 }, uShHZ: { value: 0.15 }, uShHY: { value: 0.25 },
    uShPitch: { value: 0.61 }, uShZ0: { value: 0 }, uShZMin: { value: -9 }, uShZMax: { value: 9 },
  };
}

export function applyShaftUniforms(u: Record<string, THREE.IUniform>, p: ShaftParams) {
  u.uShDir.value.copy(p.dir); u.uShCol.value.copy(p.color); u.uShStrength.value = p.strength; u.uShOur.value = p.ourLevel;
  u.uShWallX.value = p.wallX; u.uShCY.value = p.cy; u.uShHZ.value = p.halfZ; u.uShHY.value = p.halfY;
  u.uShPitch.value = p.pitch; u.uShZ0.value = p.z0; u.uShZMin.value = p.zMin; u.uShZMax.value = p.zMax;
}

/** Full-screen ray march (at half the internal resolution) of the lit haze. */
export const SHAFT_FRAG = /* glsl */ `
  uniform sampler2D tDepth; uniform mat4 uInvProj; uniform mat4 uCamWorld; uniform float uTime; uniform vec2 uRes;
  uniform float uSteps;
  uniform sampler2DShadow tShadow; uniform mat4 uShadowM; uniform float uShadowBias;
  varying vec2 vUv;
  ${SHAFT_GLSL}
  // fixed 4x4 ordered offsets: stable from frame to frame (no crawling grain)
  float bayer4(vec2 p){
    ivec2 i = ivec2(mod(p, 4.0)); int k = i.y * 4 + i.x;
    float b[16]; b[0]=0.;b[1]=8.;b[2]=2.;b[3]=10.;b[4]=12.;b[5]=4.;b[6]=14.;b[7]=6.;b[8]=3.;b[9]=11.;b[10]=1.;b[11]=9.;b[12]=15.;b[13]=7.;b[14]=13.;b[15]=5.;
    return (b[k] + 0.5) / 16.0;
  }
  float noise3(vec3 p){
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 57.0 + i.z * 113.0;
    #define H(o) fract(sin(n + o) * 43758.5453)
    return mix(mix(mix(H(0.0), H(1.0), f.x), mix(H(57.0), H(58.0), f.x), f.y),
               mix(mix(H(113.0), H(114.0), f.x), mix(H(170.0), H(171.0), f.x), f.y), f.z);
  }
  void main(){
    if (uShStrength <= 0.001) { gl_FragColor = vec4(0.0); return; }
    // the depth buffer is full resolution: take the nearest of the four texels this pixel covers
    vec2 px = 0.5 / uRes;
    float d = min(min(texture2D(tDepth, vUv + vec2(-px.x, -px.y)).x, texture2D(tDepth, vUv + vec2(px.x, -px.y)).x),
                  min(texture2D(tDepth, vUv + vec2(-px.x, px.y)).x, texture2D(tDepth, vUv + vec2(px.x, px.y)).x));
    vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vp /= vp.w;
    vec3 ro = (uCamWorld * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 pe = (uCamWorld * vec4(vp.xyz, 1.0)).xyz;
    vec3 rd = pe - ro; float len = min(length(rd), 7.0); rd = normalize(rd);
    float stepL = len / uSteps;
    float j = bayer4(gl_FragCoord.xy);
    float acc = 0.0;
    for (int i = 0; i < 48; i++) {
      if (float(i) >= uSteps) break;
      float dist = stepL * (float(i) + j);
      vec3 p = ro + rd * dist;
      // the air right around the viewer would veil the whole view: let beams build up with distance
      float w = shaftAt(p) * smoothstep(0.3, 1.3, dist);
      if (w > 0.0) {
        vec4 sc = uShadowM * vec4(p, 1.0); sc.xyz /= sc.w;
        if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0))))
          w *= texture(tShadow, vec3(sc.xy, sc.z + uShadowBias));
      }
      if (w > 0.0) {
        // slow, uneven haze so the beams have texture
        float n = noise3(p * vec3(2.5, 3.5, 2.5) + vec3(0.0, uTime * 0.05, uTime * 0.08));
        acc += w * (0.8 + 0.4 * n);
      }
    }
    acc *= stepL;
    // forward scattering: beams read strongest when looking toward the sun
    float g = max(dot(rd, -uShDir), 0.0);
    float phase = 0.35 + 0.9 * pow(g, 6.0) + 0.4 * g * g;
    gl_FragColor = vec4(uShCol * acc * uShStrength * phase * 1.3, 1.0);
  }
`;
