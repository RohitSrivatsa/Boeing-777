// Geometry helpers. Axes: +x aft (nose tip = 0), +y up, +z = the plane's LEFT side. Metres.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from './vendor/BufferGeometryUtils.js';
export { mergeGeometries };

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = t => { t = clamp(t); return t * t * (3 - 2 * t); };

// Repeatable random, so the aircraft looks the same on every visit.
export function rng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

// Monotone cubic interpolation through [x, ...values] rows: smooth, never overshoots.
export function curve(rows) {
  const n = rows.length, k = rows[0].length - 1, x = rows.map(r => r[0]);
  const m = [];
  for (let j = 1; j <= k; j++) {
    const d = [], s = new Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) d.push((rows[i + 1][j] - rows[i][j]) / (x[i + 1] - x[i]));
    s[0] = d[0]; s[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) s[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
    m.push(s);
  }
  return q => {
    q = clamp(q, x[0], x[n - 1]);
    let i = 0; while (i < n - 2 && q > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (q - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return m.map((s, j) => (2 * t3 - 3 * t2 + 1) * rows[i][j + 1] + (t3 - 2 * t2 + t) * h * s[i]
      + (3 * t2 - 2 * t3) * rows[i + 1][j + 1] + (t3 - t2) * h * s[i + 1]);
  };
}

// Skin a grid of points. pts[i][j] are Vector3, uv(i, j) optional.
export function grid(pts, { closed = false, caps = false, flip = false, uv, crease = 0 } = {}) {
  const ni = pts.length, nj = pts[0].length, pos = [], uvs = [], idx = [];
  const tri = (a, b, c) => flip ? idx.push(a, c, b) : idx.push(a, b, c);
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
    const p = pts[i][j]; pos.push(p.x, p.y, p.z);
    const t = uv ? uv(i, j) : [i / (ni - 1), j / (nj - 1)]; uvs.push(t[0], t[1]);
  }
  const at = (i, j) => i * nj + (j % nj);
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < (closed ? nj : nj - 1); j++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
    tri(a, b, c); tri(a, c, d);
  }
  if (caps) for (const i of [0, ni - 1]) {
    const c = V(0, 0, 0); pts[i].forEach(p => c.add(p)); c.divideScalar(nj);
    const k = pos.length / 3; pos.push(c.x, c.y, c.z); uvs.push(uvs[at(i, 0) * 2], uvs[at(i, 0) * 2 + 1]);
    for (let j = 0; j < nj; j++) i ? tri(k, at(i, j + 1), at(i, j)) : tri(k, at(i, j), at(i, j + 1));
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  if (crease) return toCreasedNormals(g, crease);
  g.computeVertexNormals();
  return g;
}

// Body of revolution about the x axis from [x, r] rows.
export function lathe(rows, seg = 48, a0 = 0, a1 = Math.PI * 2, crease = 0.5) {
  const pts = rows.map(([x, r]) => Array.from({ length: seg + 1 }, (_, j) => {
    const a = lerp(a0, a1, j / seg); return V(x, r * Math.cos(a), r * Math.sin(a));
  }));
  return grid(pts, { crease, flip: true }); // rows running aft face outwards
}

export function tube(points, r = 0.05, seg = 0, radial = 8, tension = 0.1) {
  const c = new THREE.CatmullRomCurve3(points.map(p => Array.isArray(p) ? V(...p) : p), false, 'catmullrom', tension);
  return new THREE.TubeGeometry(c, seg || points.length * 10, r, radial, false);
}

// A straight rod between two points.
export function rod(a, b, r, r2 = r, seg = 12) {
  const A = Array.isArray(a) ? V(...a) : a, B = Array.isArray(b) ? V(...b) : b;
  const d = B.clone().sub(A), g = new THREE.CylinderGeometry(r2, r, d.length(), seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()));
  return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
}

export function box(w, h, d, x = 0, y = 0, z = 0) { return new THREE.BoxGeometry(w, h, d).translate(x, y, z); }

// Merge mixed geometries, dropping what they do not share.
export function merge(list) {
  return mergeGeometries(list.map(g => {
    const q = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
    return q;
  }));
}

export function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h); return c;
}
export function texture(c, { srgb = true, repeat } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  t.anisotropy = 8; return t;
}

export function instances(geo, mat, matrices) {
  const m = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); return m;
}
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = V(1, 1, 1);
export const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, s = _s) =>
  new THREE.Matrix4().compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)).clone(), typeof s === 'number' ? V(s, s, s) : s);

// ---------- Part registry: every clickable thing is a node with an explode vector ----------
export const nodes = new Map();
// level 1 = major assembly, level 2 = component inside it
export function node(id, parent, ex = [0, 0, 0]) {
  const g = new THREE.Group(); g.name = id;
  g.userData = { id, ex: V(...ex), level: parent.userData.id ? parent.userData.level + 1 : 1, base: V(0, 0, 0) };
  parent.add(g); if (!nodes.has(id)) nodes.set(id, []); nodes.get(id).push(g);
  return g;
}
export function mesh(geo, mat, parent, { shadow = true, tag } = {}) {
  const m = geo.isObject3D ? geo : new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = shadow; if (tag) m.userData.tag = tag;
  parent.add(m); return m;
}
