import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type V2 = THREE.Vector2;
export const v2 = (x: number, y: number) => new THREE.Vector2(x, y);
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Replace polyline corners with smooth quadratic fillets. r may be per-vertex. */
export function roundPolyline(pts: V2[], r: number | number[], seg = 5, closed = false): V2[] {
  const out: V2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p1 = pts[i];
    const isEnd = !closed && (i === 0 || i === n - 1);
    const rad = Array.isArray(r) ? r[i] : r;
    if (isEnd || rad <= 0) { out.push(p1.clone()); continue; }
    const p0 = pts[(i - 1 + n) % n], p2 = pts[(i + 1) % n];
    const d1 = p0.clone().sub(p1), d2 = p2.clone().sub(p1);
    const l1 = d1.length(), l2 = d2.length();
    d1.normalize(); d2.normalize();
    const ang = Math.acos(THREE.MathUtils.clamp(d1.dot(d2), -1, 1));
    if (ang > Math.PI - 1e-3) { out.push(p1.clone()); continue; }
    const t = Math.min(rad / Math.tan(ang / 2), l1 * 0.49, l2 * 0.49);
    const a = p1.clone().addScaledVector(d1, t), b = p1.clone().addScaledVector(d2, t);
    for (let s = 0; s <= seg; s++) {
      const u = s / seg;
      const q = a.clone().multiplyScalar((1 - u) * (1 - u))
        .addScaledVector(p1, 2 * u * (1 - u)).addScaledVector(b, u * u);
      out.push(q);
    }
  }
  return out;
}

/**
 * Sweep a 2D cross-section (x, y) along Z from z0 to z1.
 * Duplicate consecutive points create a hard crease.
 * `flip` reverses the face/normal orientation.
 */
export function sweepZ(profile: V2[], z0: number, z1: number, flip = false, segZ = 1): THREE.BufferGeometry {
  const n = profile.length;
  // per-vertex 2D normals
  const segN: V2[] = [];
  for (let i = 0; i < n - 1; i++) {
    const d = profile[i + 1].clone().sub(profile[i]);
    const len = d.length();
    segN.push(len < 1e-7 ? v2(0, 0) : v2(d.y / len, -d.x / len));
  }
  const vn: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? segN[i - 1] : null;
    const b = i < n - 1 ? segN[i] : null;
    let nn: V2;
    const aZero = !a || a.lengthSq() === 0, bZero = !b || b.lengthSq() === 0;
    if (aZero && bZero) nn = v2(0, 1);
    else if (aZero) nn = b!.clone();
    else if (bZero) nn = a!.clone();
    else nn = a!.clone().add(b!).normalize();
    if (flip) nn.multiplyScalar(-1);
    vn.push(nn);
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let arc = 0;
  const arcs: number[] = [0];
  for (let i = 1; i < n; i++) { arc += profile[i].distanceTo(profile[i - 1]); arcs.push(arc); }
  for (let s = 0; s <= segZ; s++) {
    const z = z0 + (z1 - z0) * (s / segZ);
    for (let i = 0; i < n; i++) {
      pos.push(profile[i].x, profile[i].y, z);
      nor.push(vn[i].x, vn[i].y, 0);
      uv.push(arcs[i], z);
    }
  }
  for (let s = 0; s < segZ; s++) {
    for (let i = 0; i < n - 1; i++) {
      const a = s * n + i, b = s * n + i + 1, c = (s + 1) * n + i, d = (s + 1) * n + i + 1;
      if (!flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Loft between rings of equal point count. Rings repeated twice create creases. */
export function loft(rings: THREE.Vector3[][], closed = true, flip = false): THREE.BufferGeometry {
  const m = rings[0].length;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rings.forEach((ring, r) => ring.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv.push(i / m, r / (rings.length - 1)); }));
  const cols = closed ? m : m - 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < cols; i++) {
      const a = r * m + i, b = r * m + ((i + 1) % m), c = (r + 1) * m + i, d = (r + 1) * m + ((i + 1) % m);
      if (!flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Triangle-fan cap for a planar-ish ring. */
export function capRing(ring: THREE.Vector3[], flip = false): THREE.BufferGeometry {
  const c = new THREE.Vector3();
  ring.forEach((p) => c.add(p));
  c.multiplyScalar(1 / ring.length);
  const pos: number[] = [c.x, c.y, c.z], idx: number[] = [], uv: number[] = [0.5, 0.5];
  ring.forEach((p, i) => { pos.push(p.x, p.y, p.z); uv.push(i / ring.length, 1); });
  for (let i = 0; i < ring.length; i++) {
    const a = 1 + i, b = 1 + ((i + 1) % ring.length);
    if (!flip) idx.push(0, a, b); else idx.push(0, b, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Superellipse point (|x/a|^n + |y/b|^n = 1). */
export function superellipse(a: number, b: number, nExp: number, t: number): V2 {
  const c = Math.cos(t), s = Math.sin(t);
  const x = a * Math.sign(c) * Math.pow(Math.abs(c), 2 / nExp);
  const y = b * Math.sign(s) * Math.pow(Math.abs(s), 2 / nExp);
  return v2(x, y);
}

/**
 * Extrude a side-profile shape (shape.x = world z, shape.y = world y) across X.
 * Result is centred on x = 0, spanning `width` including bevels.
 */
export function extrudeSide(shape: THREE.Shape, width: number, bevel = 0.012, bevelSeg = 3, curveSeg = 16): THREE.BufferGeometry {
  const depth = Math.max(0.001, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: bevelSeg, curveSegments: curveSeg, steps: 1,
  });
  // shape.x -> world z ; extrusion (+z) -> world -x
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);
  return g;
}

/** Extrude a plan shape (shape.x = world x, shape.y = world -z) upward by height. */
export function extrudePlan(shape: THREE.Shape, height: number, bevel = 0.004, bevelSeg = 2, curveSeg = 10): THREE.BufferGeometry {
  const depth = Math.max(0.0005, height - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9,
    bevelSegments: bevelSeg, curveSegments: curveSeg, steps: 1,
  });
  // shape in XY, extruded along +Z -> rotate so extrusion goes +Y, shape.y -> -z
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

export function roundedRectShape(w: number, h: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape();
  const x = cx - w / 2, y = cy - h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function rbox(w: number, h: number, d: number, r: number, seg = 3): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
}

/** Cylinder between two points. */
export function tube(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 10): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

/** Apply a per-vertex deformation then recompute normals. */
export function deform(g: THREE.BufferGeometry, fn: (p: THREE.Vector3) => void, recompute = true): THREE.BufferGeometry {
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const t = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { t.fromBufferAttribute(p, i); fn(t); p.setXYZ(i, t.x, t.y, t.z); }
  p.needsUpdate = true;
  if (recompute) g.computeVertexNormals();
  return g;
}

/** Normalise a geometry for merging: non-indexed, only position/normal/uv. */
export function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  if (!out.getAttribute('uv')) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute('position').count * 2), 2));
  }
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  out.morphAttributes = {};
  out.clearGroups();
  return out;
}

/**
 * Collects static geometry by material key and merges it into a handful of
 * meshes, keeping draw calls low (the normal pre-pass doubles them).
 */
export class Batcher {
  private buckets = new Map<string, THREE.BufferGeometry[]>();
  add(key: string, g: THREE.BufferGeometry, m?: THREE.Matrix4) {
    const gg = normalizeForMerge(g.clone());
    if (m) {
      gg.applyMatrix4(m);
      if (m.determinant() < 0) flipWinding(gg);
    }
    if (!this.buckets.has(key)) this.buckets.set(key, []);
    this.buckets.get(key)!.push(gg);
  }
  build(materials: Record<string, THREE.Material>, opts: { cast?: boolean; receive?: boolean } = {}): THREE.Group {
    const group = new THREE.Group();
    for (const [key, list] of this.buckets) {
      const mat = materials[key];
      if (!mat) { console.warn('missing material', key); continue; }
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'batch:' + key;
      mesh.castShadow = opts.cast ?? true;
      mesh.receiveShadow = opts.receive ?? true;
      mesh.userData.matKey = key;
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}

export const M = {
  t(x: number, y: number, z: number) { return new THREE.Matrix4().makeTranslation(x, y, z); },
  trs(pos: THREE.Vector3, rot: THREE.Euler, scale = new THREE.Vector3(1, 1, 1)) {
    return new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(rot), scale);
  },
};

/** Reverse triangle winding of a non-indexed geometry (after a mirroring transform). */
export function flipWinding(g: THREE.BufferGeometry) {
  for (const name of ['position', 'normal', 'uv']) {
    const a = g.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const s = a.itemSize, arr = a.array as Float32Array;
    for (let t = 0; t < a.count; t += 3) {
      for (let k = 0; k < s; k++) {
        const i1 = (t + 1) * s + k, i2 = (t + 2) * s + k;
        const tmp = arr[i1]; arr[i1] = arr[i2]; arr[i2] = tmp;
      }
    }
    a.needsUpdate = true;
  }
}

export const MIRROR_X = new THREE.Matrix4().makeScale(-1, 1, 1);
