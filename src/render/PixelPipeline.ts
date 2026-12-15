import * as THREE from 'three';
import { SHAFT_FRAG, shaftUniforms, applyShaftUniforms, type ShaftParams } from './shafts';

/**
 * Low-resolution, art-directed pixel pipeline.
 *
 * 1. exterior scene  -> rtScene (HDR)            far camera, same orientation
 * 2. cabin scene     -> rtScene (HDR + depth)    after clearing depth
 * 3. normal pre-pass -> rtNormal                 view-space normals, layer 0 only
 * 4. SSAO            -> rtAO
 * 5. bloom chain     -> rtBloom (1/2 and 1/4 res)
 * 6. composite       -> rtFinal: edges, AO, bloom, tone map, grade, dithered quantise
 * 7. blit            -> canvas at an exact integer scale (nearest), with crisp
 *                       in-world screen insets ray-cast per output pixel.
 */

export interface ScreenInset {
  enabled: boolean;
  texture: THREE.Texture;
  grid: THREE.Vector2; // virtual pixel grid of the screen content
  origin: THREE.Vector3; // world: bottom-left corner of the active area
  u: THREE.Vector3; // world: full width vector
  v: THREE.Vector3; // world: full height vector
  brightness: number;
  mix: number;
}

export interface GradeSettings {
  exposure: number;
  bloom: number;
  bloomThreshold: number;
  levels: number;
  dither: number;
  outline: number;
  highlight: number;
  ao: number;
  vignette: number;
  /** View depth (m) where the darkness falloff begins, and its exponential rate per metre. */
  fadeStart: number;
  fadeRate: number;
  /** 0..1 warm, slightly lifted film-like grade (strongest at sunset) */
  warm: number;
}

const FS_VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SSAO_FRAG = /* glsl */ `
  uniform sampler2D tDepth; uniform sampler2D tNormal;
  uniform mat4 uProj; uniform mat4 uInvProj; uniform vec2 uRes; uniform float uRadius;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv){
    float d = texture2D(tDepth, uv).x;
    vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
    vec4 v = uInvProj * c; return v.xyz / v.w;
  }
  const int NS = 12;
  void main(){
    vec4 nn = texture2D(tNormal, vUv);
    if (nn.a < 0.5) { gl_FragColor = vec4(1.0); return; }
    vec3 P = viewPos(vUv);
    vec3 N = normalize(nn.xyz * 2.0 - 1.0);
    // 4x4 ordered rotation (blurred out in the composite)
    ivec2 ip = ivec2(mod(gl_FragCoord.xy, 4.0));
    int bi = ip.y * 4 + ip.x;
    float bay[16]; bay[0]=0.;bay[1]=8.;bay[2]=2.;bay[3]=10.;bay[4]=12.;bay[5]=4.;bay[6]=14.;bay[7]=6.;bay[8]=3.;bay[9]=11.;bay[10]=1.;bay[11]=9.;bay[12]=15.;bay[13]=7.;bay[14]=13.;bay[15]=5.;
    float rot = bay[bi] / 16.0 * 6.2831;
    vec3 T = normalize(abs(N.y) < 0.95 ? cross(N, vec3(0,1,0)) : cross(N, vec3(1,0,0)));
    vec3 Bt = cross(N, T);
    float occ = 0.0;
    float r = uRadius * clamp(-P.z * 0.35 + 0.6, 0.6, 2.5);
    for (int i = 0; i < NS; i++){
      float fi = float(i);
      float a = fi * 2.39996 + rot;
      float rr = sqrt((fi + 0.5) / float(NS));
      float h = 0.15 + 0.85 * fract(fi * 0.618 + 0.3);
      vec3 k = vec3(cos(a) * rr, sin(a) * rr, h);
      vec3 S = P + (T * k.x + Bt * k.y + N * k.z) * r * (0.35 + 0.65 * fract(fi * 0.37 + 0.11));
      vec4 c = uProj * vec4(S, 1.0);
      vec2 suv = c.xy / c.w * 0.5 + 0.5;
      if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
      float sz = viewPos(suv).z;
      float range = smoothstep(0.0, 1.0, r / max(abs(P.z - sz), 1e-4));
      occ += (sz >= S.z + 0.006 ? 1.0 : 0.0) * range;
    }
    float ao = 1.0 - occ / float(NS);
    gl_FragColor = vec4(vec3(ao), 1.0);
  }
`;

const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tColor; uniform float uThreshold; uniform float uExposure;
  varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tColor, vUv).rgb * uExposure;
    float l = max(c.r, max(c.g, c.b));
    float k = smoothstep(uThreshold, uThreshold * 2.5, l);
    gl_FragColor = vec4(c * k, 1.0);
  }
`;
const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 uDir;
  varying vec2 vUv;
  void main(){
    vec3 s = texture2D(tSrc, vUv).rgb * 0.227027;
    s += texture2D(tSrc, vUv + uDir * 1.3846).rgb * 0.316216;
    s += texture2D(tSrc, vUv - uDir * 1.3846).rgb * 0.316216;
    s += texture2D(tSrc, vUv + uDir * 3.2308).rgb * 0.070270;
    s += texture2D(tSrc, vUv - uDir * 3.2308).rgb * 0.070270;
    gl_FragColor = vec4(s, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tNormal; uniform sampler2D tAO;
  uniform sampler2D tBloomA; uniform sampler2D tBloomB; uniform sampler2D tShafts;
  uniform float uWarm;
  uniform vec2 uRes; uniform float uNear; uniform float uFar;
  uniform float uExposure; uniform float uBloom; uniform float uLevels; uniform float uDither;
  uniform float uOutline; uniform float uHighlight; uniform float uAO; uniform float uVignette;
  uniform float uFadeStart; uniform float uFadeRate;
  varying vec2 vUv;

  float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
  float bayer4(vec2 p){
    ivec2 i = ivec2(mod(p, 4.0));
    int k = i.y * 4 + i.x;
    float b[16]; b[0]=0.;b[1]=8.;b[2]=2.;b[3]=10.;b[4]=12.;b[5]=4.;b[6]=14.;b[7]=6.;b[8]=3.;b[9]=11.;b[10]=1.;b[11]=9.;b[12]=15.;b[13]=7.;b[14]=13.;b[15]=5.;
    return (b[k] + 0.5) / 16.0;
  }
  vec3 tonemap(vec3 x){
    // extended Reinhard per channel with a soft shoulder (keeps warm highlights from clipping)
    const float W = 5.0;
    return x * (1.0 + x / (W * W)) / (1.0 + x);
  }
  vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }

  void main(){
    vec2 px = 1.0 / uRes;
    vec3 col = texture2D(tColor, vUv).rgb;
    col = max(col, vec3(0.0)); if (any(isnan(col))) col = vec3(0.0);
    vec4 nn0 = texture2D(tNormal, vUv);
    float geo = nn0.a;
    float d0 = lin(texture2D(tDepth, vUv).x);

    // ---- AO: depth-aware 4x4 blur of the ordered-noise SSAO
    float ao = 1.0;
    if (geo > 0.5) {
      float acc = 0.0, wsum = 0.0;
      for (int j = -2; j <= 1; j++) for (int i = -2; i <= 1; i++) {
        vec2 o = (vec2(float(i), float(j)) + 0.5) * px;
        float dn = lin(texture2D(tDepth, vUv + o).x);
        float w = 1.0 / (1.0 + abs(dn - d0) * 40.0);
        acc += texture2D(tAO, vUv + o).r * w; wsum += w;
      }
      ao = acc / wsum;
    }

    // ---- edges: dark outline on the near side of silhouettes, light on convex creases
    vec3 n0 = normalize(nn0.xyz * 2.0 - 1.0);
    float outline = 0.0, crease = 0.0;
    if (geo > 0.5) {
      vec2 offs[4]; offs[0] = vec2(px.x, 0.0); offs[1] = vec2(-px.x, 0.0); offs[2] = vec2(0.0, px.y); offs[3] = vec2(0.0, -px.y);
      float thr = 0.012 + d0 * 0.035;
      for (int i = 0; i < 4; i++) {
        vec4 nnN = texture2D(tNormal, vUv + offs[i]);
        float dN = lin(texture2D(tDepth, vUv + offs[i]).x);
        if (nnN.a < 0.5) { outline += 0.5; continue; }
        float dd = dN - d0;
        outline += step(thr, dd);
        vec3 nN = normalize(nnN.xyz * 2.0 - 1.0);
        float nd = dot(n0 - nN, vec3(1.0, 1.0, 1.0));
        float nInd = smoothstep(-0.02, 0.02, nd);
        float dInd = clamp(sign(dd * 0.25 + 0.0025), 0.0, 1.0);
        crease += (1.0 - dot(n0, nN)) * nInd * dInd;
      }
      outline = clamp(outline, 0.0, 1.0);
      crease = clamp(crease * 1.4, 0.0, 1.0) * (1.0 - outline);
    }
    // distance attenuates both so far detail stays calm
    float edgeFade = 1.0 - smoothstep(2.5, 7.0, d0);
    col *= mix(1.0, ao, uAO);
    // ---- depth falloff: the cabin sinks into darkness away from the seat
    if (geo > 0.5) {
      float fall = exp(-max(d0 - uFadeStart, 0.0) * uFadeRate);
      col *= mix(vec3(1.0), vec3(0.78, 0.84, 1.0), 1.0 - fall) * fall;
    }
    float lum0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= 1.0 - uOutline * outline * edgeFade;
    col += col * uHighlight * crease * edgeFade + vec3(0.010, 0.009, 0.008) * crease * edgeFade * uHighlight * smoothstep(0.0, 0.08, lum0);

    // ---- exposure, bloom, tone
    col *= uExposure;
    col += (texture2D(tBloomA, vUv).rgb * 0.6 + texture2D(tBloomB, vUv).rgb * 0.8) * uBloom;
    col = tonemap(col);

    // ---- grade: indigo shadows, warm highlights, gentle desaturation
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(lum), col, 0.92);
    float sh = 1.0 - smoothstep(0.0, 0.3, lum);
    col = mix(col, vec3(lum) * vec3(0.62, 0.74, 1.35), sh * 0.6);
    col += vec3(0.0025, 0.0035, 0.010) * pow(1.0 - clamp(lum, 0.0, 1.0), 3.0);
    float hi = smoothstep(0.3, 0.85, lum);
    col *= mix(vec3(1.0), vec3(1.05, 1.0, 0.9), hi);
    // gentle S-curve for depth
    col = clamp(col, 0.0, 1.0); // (the cubic below goes negative above 1.5 -> hue flips)
    col = col * col * (3.0 - 2.0 * col) * 0.35 + col * 0.65;
    // ---- sunbeams in the air (half-res ray march, bilinear upsampled), added after the grade so they keep their hue
    vec2 sp = 1.5 / uRes;
    vec3 shf = (texture2D(tShafts, vUv).rgb * 2.0 + texture2D(tShafts, vUv + vec2(sp.x, sp.y)).rgb + texture2D(tShafts, vUv + vec2(-sp.x, sp.y)).rgb
              + texture2D(tShafts, vUv + vec2(sp.x, -sp.y)).rgb + texture2D(tShafts, vUv + vec2(-sp.x, -sp.y)).rgb) / 6.0 * uExposure;
    col += shf / (1.0 + shf);
    // warm film: amber mids, lifted violet-brown blacks, a touch softer
    float lw = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 warmCol = col * mix(vec3(1.0), vec3(1.10, 0.98, 0.84), smoothstep(0.05, 0.7, lw)) + vec3(0.030, 0.016, 0.034) * (1.0 - lw);
    col = mix(col, warmCol, uWarm);
    // vignette
    vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y;
    col *= 1.0 - uVignette * dot(q, q);

    // ---- to display space and quantise with ordered dither
    col = toSRGB(clamp(col, 0.0, 1.0));
    // quantise luma into tonal ramps (pixel-art style bands) and chroma more finely,
    // ordered dither only across band boundaries
    float b = bayer4(gl_FragCoord.xy) - 0.5;
    float Y = dot(col, vec3(0.25, 0.5, 0.25));
    float Co = dot(col, vec3(0.5, 0.0, -0.5));
    float Cg = dot(col, vec3(-0.25, 0.5, -0.25));
    float LY = uLevels - 1.0;
    Y = floor(Y * LY + 0.5 + b * uDither) / LY;
    float LC = 48.0;
    Co = floor(Co * LC + 0.5 + b * 0.5) / LC;
    Cg = floor(Cg * LC + 0.5 - b * 0.5) / LC;
    col = vec3(Y + Co - Cg, Y + Cg, Y - Co - Cg);
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

const BLIT_FRAG = /* glsl */ `
  uniform sampler2D tFinal; uniform sampler2D tDepth;
  uniform vec2 uLow; uniform float uScale; uniform vec2 uCanvas;
  uniform mat4 uInvViewProj; uniform vec3 uCamPos; uniform vec3 uCamFwd; uniform float uNear; uniform float uFar;
  uniform sampler2D tInset0; uniform sampler2D tInset1;
  uniform vec4 uI0On; uniform vec3 uI0O; uniform vec3 uI0U; uniform vec3 uI0V; uniform vec2 uI0G;
  uniform vec4 uI1On; uniform vec3 uI1O; uniform vec3 uI1U; uniform vec3 uI1V; uniform vec2 uI1G;
  varying vec2 vUv;

  float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
  vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c)); }
  void ray(vec2 frag, out vec3 ro, out vec3 rd){
    vec2 ndc = frag / uCanvas * 2.0 - 1.0;
    vec4 a = uInvViewProj * vec4(ndc, -1.0, 1.0); a /= a.w;
    vec4 b = uInvViewProj * vec4(ndc, 1.0, 1.0); b /= b.w;
    ro = a.xyz; rd = normalize(b.xyz - a.xyz);
  }
  bool hitScreen(vec3 ro, vec3 rd, vec3 O, vec3 U, vec3 V, out vec2 uv, out float viewZ){
    vec3 n = normalize(cross(U, V));
    float den = dot(rd, n);
    if (abs(den) < 1e-5) return false;
    float t = dot(O - ro, n) / den;
    if (t <= 0.0) return false;
    vec3 h = ro + rd * t - O;
    uv = vec2(dot(h, U) / dot(U, U), dot(h, V) / dot(V, V));
    viewZ = dot(ro + rd * t - uCamPos, uCamFwd);
    return uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0;
  }
  vec3 inset(vec3 col, vec2 frag, vec2 lowPx, sampler2D tex, vec4 on, vec3 O, vec3 U, vec3 V, vec2 G){
    if (on.x < 0.5) return col;
    vec3 ro, rd; vec2 uv; float vz;
    // the low-res pixel centre must lie on the screen (keeps screen edges on the pixel grid)
    ray((lowPx + 0.5) * uScale, ro, rd);
    vec2 uvc; float vzc;
    if (!hitScreen(ro, rd, O, U, V, uvc, vzc)) return col;
    float sceneZ = lin(texture2D(tDepth, (lowPx + 0.5) / uLow).x);
    if (abs(sceneZ - vzc) > 0.004 + vzc * 0.01) return col;
    ray(frag, ro, rd);
    if (!hitScreen(ro, rd, O, U, V, uv, vz)) uv = clamp(uvc, 0.0, 1.0);
    vec2 tuv = (floor(uv * G) + 0.5) / G;
    float texelPx = max(fwidth(uv.x * G.x), fwidth(uv.y * G.y));
    // magnified: exact texel centres (crisp); minified (small window): mip-filtered, never hazy
    vec3 crisp = textureLod(tex, tuv, 0.0).rgb;
    vec3 soft = textureGrad(tex, uv, dFdx(uv), dFdy(uv)).rgb;
    vec3 s = mix(crisp, soft, smoothstep(0.8, 1.4, texelPx)) * on.y;
    // sit the screen in the cabin air: softer contrast, slightly desaturated, a faint warm veil
    vec3 sc = toSRGB(clamp(s, 0.0, 1.0));
    float sl = dot(sc, vec3(0.2126, 0.7152, 0.0722));
    sc = mix(vec3(sl), sc, 0.88);
    sc = sc * 0.86 + vec3(0.075, 0.062, 0.07);
    return mix(col, sc, on.z);
  }
  void main(){
    vec2 frag = gl_FragCoord.xy;
    vec2 lowPx = floor(frag / uScale);
    vec3 col = texture2D(tFinal, (lowPx + 0.5) / uLow).rgb;
    col = inset(col, frag, lowPx, tInset0, uI0On, uI0O, uI0U, uI0V, uI0G);
    col = inset(col, frag, lowPx, tInset1, uI1On, uI1O, uI1U, uI1V, uI1G);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function rt(w: number, h: number, opts: THREE.RenderTargetOptions = {}) {
  return new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...opts,
  });
}

export class PixelPipeline {
  readonly renderer: THREE.WebGLRenderer;
  lowW = 640; lowH = 360; scale = 2;
  targetHeight = 360;
  private rtScene!: THREE.WebGLRenderTarget;
  private rtNormal!: THREE.WebGLRenderTarget;
  private rtAO!: THREE.WebGLRenderTarget;
  private rtBrightA!: THREE.WebGLRenderTarget; private rtBlurA!: THREE.WebGLRenderTarget;
  private rtBrightB!: THREE.WebGLRenderTarget; private rtBlurB!: THREE.WebGLRenderTarget;
  private rtFinal!: THREE.WebGLRenderTarget;
  private fsScene = new THREE.Scene();
  private fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsQuad: THREE.Mesh;
  private normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  private ssaoMat: THREE.ShaderMaterial;
  private brightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private blitMat: THREE.ShaderMaterial;
  shadowsDirty = true;
  grade: GradeSettings = {
    exposure: 1.5, bloom: 0.4, bloomThreshold: 1.0, levels: 28, dither: 0.85,
    outline: 0.28, highlight: 0.22, ao: 0.62, vignette: 0.32, fadeStart: 1.0, fadeRate: 0.3, warm: 0,
  };
  /** sunbeam parameters; strength 0 skips the ray march */
  shafts: ShaftParams | null = null;
  /** ray-march samples per pixel for the sunbeams (lowered with quality) */
  shaftSteps = 36;
  private shaftMat: THREE.ShaderMaterial;
  private rtShafts!: THREE.WebGLRenderTarget;
  insets: ScreenInset[] = [];
  private tmpM = new THREE.Matrix4();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the composite does its own encoding
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = false;

    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
    this.ssaoMat = mk(SSAO_FRAG, {
      tDepth: { value: null }, tNormal: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() },
      uRes: { value: new THREE.Vector2() }, uRadius: { value: 0.09 },
    });
    this.brightMat = mk(BRIGHT_FRAG, { tColor: { value: null }, uThreshold: { value: 0.8 }, uExposure: { value: 1 } });
    this.blurMat = mk(BLUR_FRAG, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.compMat = mk(COMPOSITE_FRAG, {
      tColor: { value: null }, tDepth: { value: null }, tNormal: { value: null }, tAO: { value: null },
      tBloomA: { value: null }, tBloomB: { value: null }, uRes: { value: new THREE.Vector2() },
      uNear: { value: 0.03 }, uFar: { value: 40 }, uExposure: { value: 1 }, uBloom: { value: 0.5 },
      uLevels: { value: 30 }, uDither: { value: 1 }, uOutline: { value: 0.3 }, uHighlight: { value: 0.2 },
      uAO: { value: 0.6 }, uVignette: { value: 0.3 }, uFadeStart: { value: 1.2 }, uFadeRate: { value: 0.2 },
      tShafts: { value: null }, uWarm: { value: 0 },
    });
    this.shaftMat = mk(SHAFT_FRAG, {
      tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
      uTime: { value: 0 }, uRes: { value: new THREE.Vector2() }, ...shaftUniforms(),
      uSteps: { value: 36 }, tShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uShadowBias: { value: 0 },
    });
    const insetU = (i: number) => ({
      [`tInset${i}`]: { value: null }, [`uI${i}On`]: { value: new THREE.Vector4() }, [`uI${i}O`]: { value: new THREE.Vector3() },
      [`uI${i}U`]: { value: new THREE.Vector3() }, [`uI${i}V`]: { value: new THREE.Vector3() }, [`uI${i}G`]: { value: new THREE.Vector2(1, 1) },
    });
    this.blitMat = mk(BLIT_FRAG, {
      tFinal: { value: null }, tDepth: { value: null }, uLow: { value: new THREE.Vector2() }, uScale: { value: 1 },
      uCanvas: { value: new THREE.Vector2() }, uInvViewProj: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
      uCamFwd: { value: new THREE.Vector3() }, uNear: { value: 0.03 }, uFar: { value: 40 }, ...insetU(0), ...insetU(1),
    });
    this.fsQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compMat);
    this.fsQuad.frustumCulled = false;
    this.fsScene.add(this.fsQuad);
    this.allocate();
  }

  /** Choose an internal resolution near targetHeight that divides the screen by an integer. */
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const physW = Math.max(1, Math.round(window.innerWidth * dpr));
    const physH = Math.max(1, Math.round(window.innerHeight * dpr));
    const targetPixels = this.targetHeight * this.targetHeight * (16 / 9);
    this.scale = Math.max(1, Math.round(Math.sqrt((physW * physH) / targetPixels)));
    this.lowW = Math.ceil(physW / this.scale);
    this.lowH = Math.ceil(physH / this.scale);
    const cw = this.lowW * this.scale, ch = this.lowH * this.scale;
    this.renderer.setSize(cw, ch, false);
    const canvas = this.renderer.domElement;
    canvas.style.width = `${cw / dpr}px`;
    canvas.style.height = `${ch / dpr}px`;
    this.allocate();
  }

  private allocate() {
    const W = this.lowW, H = this.lowH;
    for (const t of [this.rtShafts, this.rtScene, this.rtNormal, this.rtAO, this.rtBrightA, this.rtBlurA, this.rtBrightB, this.rtBlurB, this.rtFinal]) t?.dispose();
    const depthTexture = new THREE.DepthTexture(W, H);
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter; depthTexture.magFilter = THREE.NearestFilter;
    this.rtScene = rt(W, H, { type: THREE.HalfFloatType, depthBuffer: true, depthTexture, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtNormal = rt(W, H, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtAO = rt(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1), qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
    this.rtBrightA = rt(hw, hh, { type: THREE.HalfFloatType }); this.rtBlurA = rt(hw, hh, { type: THREE.HalfFloatType });
    this.rtBrightB = rt(qw, qh, { type: THREE.HalfFloatType }); this.rtBlurB = rt(qw, qh, { type: THREE.HalfFloatType });
    this.rtFinal = rt(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtShafts = rt(hw, hh, { type: THREE.HalfFloatType });
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.fsQuad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  private blur(src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget) {
    this.blurMat.uniforms.tSrc.value = src.texture;
    this.blurMat.uniforms.uDir.value.set(1 / src.width, 0);
    this.pass(this.blurMat, tmp);
    this.blurMat.uniforms.tSrc.value = tmp.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / src.height);
    this.pass(this.blurMat, src);
  }

  render(cabin: THREE.Scene, cam: THREE.PerspectiveCamera, ext: THREE.Scene, extCam: THREE.PerspectiveCamera) {
    const r = this.renderer;
    const g = this.grade;
    // 1-2: exterior then cabin into the HDR target
    r.setRenderTarget(this.rtScene);
    r.setClearColor(0x000000, 1);
    r.clear(true, true, false);
    r.render(ext, extCam);
    r.clearDepth();
    if (this.shadowsDirty) { r.shadowMap.needsUpdate = true; this.shadowsDirty = false; }
    cam.layers.enable(1);
    r.render(cabin, cam);
    // 3: normals (opaque layer only)
    cam.layers.disable(1);
    const bg = cabin.background;
    cabin.overrideMaterial = this.normalMat;
    r.setRenderTarget(this.rtNormal);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, false);
    r.render(cabin, cam);
    cabin.overrideMaterial = null;
    cabin.background = bg;
    cam.layers.enable(1);
    // 4: SSAO
    const su = this.ssaoMat.uniforms;
    su.tDepth.value = this.rtScene.depthTexture; su.tNormal.value = this.rtNormal.texture;
    su.uProj.value.copy(cam.projectionMatrix); su.uInvProj.value.copy(cam.projectionMatrixInverse);
    su.uRes.value.set(this.lowW, this.lowH);
    this.pass(this.ssaoMat, this.rtAO);
    // 5: bloom
    this.brightMat.uniforms.tColor.value = this.rtScene.texture;
    this.brightMat.uniforms.uThreshold.value = g.bloomThreshold;
    this.brightMat.uniforms.uExposure.value = g.exposure;
    this.pass(this.brightMat, this.rtBrightA);
    this.blur(this.rtBrightA, this.rtBlurA);
    this.brightMat.uniforms.tColor.value = this.rtBrightA.texture;
    this.brightMat.uniforms.uThreshold.value = 0.0;
    this.brightMat.uniforms.uExposure.value = 1.0;
    this.pass(this.brightMat, this.rtBrightB);
    this.blur(this.rtBrightB, this.rtBlurB);
    this.blur(this.rtBrightB, this.rtBlurB);
    // 5b: sunbeams
    const sh = this.shafts;
    const shU = this.shaftMat.uniforms;
    const shadowTex = sh?.light?.shadow.map?.depthTexture ?? null;
    if (sh && sh.light && shadowTex && sh.strength > 0.001) {
      applyShaftUniforms(shU, sh);
      shU.tShadow.value = shadowTex; shU.uShadowM.value.copy(sh.light.shadow.matrix); shU.uShadowBias.value = sh.light.shadow.bias; shU.uSteps.value = this.shaftSteps;
      shU.tDepth.value = this.rtScene.depthTexture; shU.uInvProj.value.copy(cam.projectionMatrixInverse);
      shU.uCamWorld.value.copy(cam.matrixWorld); shU.uTime.value = sh.time; shU.uRes.value.set(this.rtShafts.width, this.rtShafts.height);
      this.pass(this.shaftMat, this.rtShafts);
    } else {
      r.setRenderTarget(this.rtShafts); r.setClearColor(0x000000, 0); r.clear(true, false, false);
    }
    // 6: composite
    const cu = this.compMat.uniforms;
    cu.tColor.value = this.rtScene.texture; cu.tDepth.value = this.rtScene.depthTexture; cu.tNormal.value = this.rtNormal.texture;
    cu.tAO.value = this.rtAO.texture; cu.tBloomA.value = this.rtBrightA.texture; cu.tBloomB.value = this.rtBrightB.texture;
    cu.uRes.value.set(this.lowW, this.lowH); cu.uNear.value = cam.near; cu.uFar.value = cam.far;
    cu.uExposure.value = g.exposure; cu.uBloom.value = g.bloom; cu.uLevels.value = g.levels; cu.uDither.value = g.dither;
    cu.uOutline.value = g.outline; cu.uHighlight.value = g.highlight; cu.uAO.value = g.ao; cu.uVignette.value = g.vignette;
    cu.uFadeStart.value = g.fadeStart; cu.uFadeRate.value = g.fadeRate;
    cu.tShafts.value = this.rtShafts.texture; cu.uWarm.value = g.warm;
    this.pass(this.compMat, this.rtFinal);
    // 7: blit with screen insets
    const bu = this.blitMat.uniforms;
    bu.tFinal.value = this.rtFinal.texture; bu.tDepth.value = this.rtScene.depthTexture;
    bu.uLow.value.set(this.lowW, this.lowH); bu.uScale.value = this.scale;
    bu.uCanvas.value.set(this.lowW * this.scale, this.lowH * this.scale);
    this.tmpM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    bu.uInvViewProj.value.copy(this.tmpM);
    cam.getWorldPosition(bu.uCamPos.value);
    cam.getWorldDirection(bu.uCamFwd.value);
    bu.uNear.value = cam.near; bu.uFar.value = cam.far;
    for (let i = 0; i < 2; i++) {
      const ins = this.insets[i];
      const on = bu[`uI${i}On`].value as THREE.Vector4;
      if (!ins || !ins.enabled) { on.set(0, 0, 0, 0); bu[`tInset${i}`].value = this.rtFinal.texture; continue; }
      on.set(1, ins.brightness, ins.mix, 0);
      bu[`tInset${i}`].value = ins.texture;
      bu[`uI${i}O`].value.copy(ins.origin); bu[`uI${i}U`].value.copy(ins.u); bu[`uI${i}V`].value.copy(ins.v);
      bu[`uI${i}G`].value.copy(ins.grid);
    }
    this.pass(this.blitMat, null);
  }

  /** Read back the low-res frame as a data URL (debugging/screenshots). */
  get internalSize() { return { w: this.lowW, h: this.lowH, scale: this.scale }; }
}
