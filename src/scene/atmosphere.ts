import * as THREE from 'three';
import { SHAFT_GLSL, shaftUniforms, applyShaftUniforms, type ShaftParams } from '../render/shafts';
import { archY } from './cabin';

/**
 * Air in the cabin: dust motes that sparkle where a sunbeam crosses them, and
 * soft, slow wisps of conditioned air sinking from the ceiling outlets.
 * Both are additive, depth-tested and depth-write-free, on layer 1 so the
 * outline/normal pass ignores them.
 */
const DUST_VERT = /* glsl */ `
  uniform float uTime; uniform float uPx; uniform vec3 uBoxMin; uniform vec3 uBoxSize;
  attribute vec4 seed;
  varying float vLit; varying float vBase;
  ${SHAFT_GLSL}
  void main(){
    // slow drift aft and down, wrapped in the box, with a lazy wobble
    vec3 p = position + vec3(0.0, -0.006, 0.012) * uTime;
    p += 0.04 * vec3(sin(uTime * 0.21 * seed.x + seed.y * 6.28), sin(uTime * 0.17 * seed.z + seed.w * 6.28), cos(uTime * 0.13 * seed.y + seed.x * 6.28));
    p = uBoxMin + mod(p - uBoxMin, uBoxSize);
    vLit = shaftAt(p) * uShStrength;
    vBase = 0.25 + 0.75 * seed.w;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPx * (0.7 + seed.z * 0.8) / -mv.z, 1.0, 3.0);
  }
`;
const DUST_FRAG = /* glsl */ `
  uniform vec3 uAmbient; uniform float uTime;
  varying float vLit; varying float vBase;
  ${SHAFT_GLSL}
  void main(){
    vec3 c = uShCol * vLit * 2.6 * vBase + uAmbient * vBase;
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;
const AIR_VERT = /* glsl */ `
  uniform float uTime; uniform float uPx;
  attribute vec4 seed; // x: life phase, y: speed, z: size, w: sway
  varying float vA; varying float vLit;
  ${SHAFT_GLSL}
  void main(){
    float life = fract(uTime / (18.0 + 8.0 * seed.y) + seed.x);
    vec3 p = position;
    // falls from the outlet, curling toward the window and spreading
    p.y -= life * (0.55 + 0.25 * seed.y);
    p.x += sign(position.x) * life * 0.18 + 0.05 * sin(uTime * 0.3 + seed.w * 6.28) * life;
    p.z += 0.08 * sin(uTime * 0.11 + seed.w * 9.0);
    vA = smoothstep(0.0, 0.2, life) * (1.0 - smoothstep(0.55, 1.0, life));
    vLit = shaftAt(p) * uShStrength;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPx * (0.16 + 0.14 * seed.z) * (0.6 + life) / -mv.z, 2.0, 90.0);
  }
`;
const AIR_FRAG = /* glsl */ `
  uniform vec3 uAmbient; uniform float uOpacity;
  varying float vA; varying float vLit;
  ${SHAFT_GLSL}
  void main(){
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r = dot(q, q);
    if (r > 1.0) discard;
    float soft = (1.0 - r); soft *= soft;
    vec3 c = (uAmbient + uShCol * vLit * 0.9) * soft * vA * uOpacity;
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class Atmosphere {
  readonly group = new THREE.Group();
  private dust: THREE.ShaderMaterial;
  private air: THREE.ShaderMaterial;
  constructor() {
    const additive = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending } as const;
    // ---- dust around our row
    const boxMin = new THREE.Vector3(-2.3, 0.35, -2.4), boxSize = new THREE.Vector3(2.9, 1.95, 4.0);
    const N = 1100;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = boxMin.x + r() * boxSize.x; pos[i * 3 + 1] = boxMin.y + r() * boxSize.y; pos[i * 3 + 2] = boxMin.z + r() * boxSize.z;
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.dust = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, ...additive,
      uniforms: { uTime: { value: 0 }, uPx: { value: 3 }, uBoxMin: { value: boxMin }, uBoxSize: { value: boxSize }, uAmbient: { value: new THREE.Color(0, 0, 0) }, ...shaftUniforms() },
    });
    const dust = new THREE.Points(g, this.dust);
    dust.frustumCulled = false;
    dust.layers.set(1);
    this.group.add(dust);

    // ---- air wisps from the linear outlets above the bins (both sides of both aisles)
    const M = 140;
    const ap = new Float32Array(M * 3), as = new Float32Array(M * 4);
    const xs = [-1.5, -0.66, 0.66, 1.5];
    for (let i = 0; i < M; i++) {
      const x = xs[i % xs.length];
      ap[i * 3] = x + (r() - 0.5) * 0.06; ap[i * 3 + 1] = archY(Math.abs(x)) - 0.05; ap[i * 3 + 2] = -6 + r() * 12;
      for (let k = 0; k < 4; k++) as[i * 4 + k] = r();
    }
    const ag = new THREE.BufferGeometry();
    ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    ag.setAttribute('seed', new THREE.BufferAttribute(as, 4));
    this.air = new THREE.ShaderMaterial({
      vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, ...additive,
      uniforms: { uTime: { value: 0 }, uPx: { value: 300 }, uAmbient: { value: new THREE.Color() }, uOpacity: { value: 1 }, ...shaftUniforms() },
    });
    const air = new THREE.Points(ag, this.air);
    air.frustumCulled = false;
    air.layers.set(1);
    this.group.add(air);
  }

  /**
   * @param pxPerM  internal-resolution pixels per metre at 1 m (for point sizes)
   * @param ambient cabin light level that the air catches (0..1 scale of the cove wash)
   */
  update(time: number, shafts: ShaftParams, pxPerM: number, ambient: THREE.Color, reducedMotion: boolean) {
    const t = reducedMotion ? 0 : time;
    for (const m of [this.dust, this.air]) {
      applyShaftUniforms(m.uniforms, shafts);
      m.uniforms.uTime.value = t;
    }
    this.dust.uniforms.uPx.value = pxPerM * 0.0035;
    this.dust.uniforms.uAmbient.value.copy(ambient).multiplyScalar(0.12);
    this.air.uniforms.uPx.value = pxPerM;
    this.air.uniforms.uAmbient.value.copy(ambient).multiplyScalar(0.022);
    this.air.uniforms.uOpacity.value = reducedMotion ? 0.6 : 1;
  }
}
