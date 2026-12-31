import * as THREE from 'three';
import { V, lerp, clamp, curve, grid, box, merge, mesh, node, instances, mat4, rod, tube, canvas, texture, rng } from './util.js';
import { M } from './materials.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

export const LEN = 73.08, FLOOR = -0.55, GROUND = -5.5;
// x, top, bottom, half width. Nose and tail measured from hakai315's 777-300ER model (CC-BY-4.0).
const prof = curve([
  [0, -.59, -.59, 0], [.06, -.36, -.82, .24], [.15, -.22, -.96, .37], [.28, -.07, -1.1, .51], [.45, .08, -1.24, .66], [.7, .25, -1.38, .81], [1, .46, -1.54, .98], [1.3, .7, -1.68, 1.18], [1.6, .97, -1.81, 1.38],
  [1.9, 1.21, -1.92, 1.57], [2.2, 1.42, -2.04, 1.73], [2.8, 1.72, -2.24, 1.98], [3.4, 1.94, -2.4, 2.18], [4.3, 2.21, -2.62, 2.41], [5.5, 2.51, -2.84, 2.64], [7, 2.81, -3.01, 2.91], [8.5, 3, -3.09, 3.04], [10.5, 3.1, -3.1, 3.1],
  [50, 3.1, -3.1, 3.1], [54, 3.09, -3.08, 3.1], [57, 3.06, -2.77, 2.92], [60, 3.03, -2.31, 2.67], [62, 2.86, -1.88, 2.42], [65, 2.6, -1.23, 1.82], [68, 2.34, -.56, 1.27], [70, 2.13, -.08, .84], [72, 1.92, .41, .3], [73.08, 1.8, .7, .08]]);
export function section(x) { const [t, b, w] = prof(x); return { c: (t + b) / 2, h: (t - b) / 2, w }; }
// Surface point. th = 0 at the crown, increasing towards the left side.
export function skin(x, th, off = 0) {
  const s = section(x); return V(x, s.c + (s.h + off) * Math.cos(th), (s.w + off) * Math.sin(th));
}
// Angle on the skin at height y (side = 1 left, -1 right)
export function thetaAt(x, y, side = 1) {
  const s = section(x), a = Math.acos(clamp((y - s.c) / s.h, -1, 1)); return side > 0 ? a : Math.PI * 2 - a;
}
const TAU = Math.PI * 2;

export const SECTIONS = [
  { id: 's41', a: 0, b: 9.5, ex: -13 }, { id: 's43', a: 9.5, b: 23, ex: -7 }, { id: 's44', a: 23, b: 33, ex: 0 },
  { id: 's45', a: 33, b: 41.5, ex: 3.5 }, { id: 's46', a: 41.5, b: 53.5, ex: 9 }, { id: 's47', a: 53.5, b: 63, ex: 15 }, { id: 's48', a: 63, b: LEN, ex: 21 }];
export const DOORS = [6.7, 18.1, 33.6, 45.4, 58.6];
const WIN_Y = .52, PITCH = .533;

// ---------- cockpit windows, defined flat and projected onto the nose ----------
function frontX(y, z) { // where the skin reaches this height and width, seen from ahead
  let a = 0, b = 9; for (let i = 0; i < 30; i++) { const m = (a + b) / 2, s = section(m); ((y - s.c) / s.h) ** 2 + (z / s.w) ** 2 > 1 ? a = m : b = m; } return b;
}
export const PANES = [ // corners as [x-or-null, y, z-or-null], running round the pane
  { front: 1, c: [[.045, .5], [1, .42], [.98, 1.08], [.045, 1.2]] },                     // z, y
  { c: [[1.63, .415], [2.55, .36], [2.72, 1.08], [2.24, 1.08]] },                         // x, y
  { c: [[2.69, .36], [3.36, .4], [3.3, .98], [2.86, 1.08]] }];
const paneAt = (p, side, u, v, off) => {
  const [a, b, c, d] = p.c, q0 = lerp(lerp(a[0], b[0], u), lerp(d[0], c[0], u), v), q1 = lerp(lerp(a[1], b[1], u), lerp(d[1], c[1], u), v);
  const x = p.front ? frontX(q1, q0) : q0;
  return skin(x, thetaAt(x, q1, side), off);
};
export const paneRing = (p, side, grow, off) => { // outline, optionally grown outward from the middle
  const o = [], n = 10, g = t => .5 + (t - .5) * (1 + grow);
  for (let i = 0; i < n; i++) o.push([g(i / n), g(0)]); for (let i = 0; i < n; i++) o.push([g(1), g(i / n)]);
  for (let i = 0; i < n; i++) o.push([g(1 - i / n), g(1)]); for (let i = 0; i < n; i++) o.push([g(0), g(1 - i / n)]);
  return o.map(([u, v]) => paneAt(p, side, u, v, off));
};

const PX = 8192, PY = 2048;
export const px = x => x / LEN * PX, py = th => th / TAU * PY;
export const windowXs = (() => {
  const o = []; for (let x = 8.05; x < 57.9; x += PITCH) if (!DOORS.some(d => Math.abs(d - x) < .82)) o.push(x); return o;
})();

// ---------- paint ----------
export const LIVERIES = {
  house: { name: 'Blue sweep', base: '#f4f5f5', belly: '#c5cacd', sweep: ['#0d4f7c', '#1583b5', '#8fd0e6'], tail: '#0d4f7c', nacelle: '#f1f2f2', wing: '#b9bfc3', text: '#0d3d60', rough: .3, metal: 0 },
  primer: { name: 'Factory primer', base: '#93a05c', belly: '#8a9753', patches: true, tail: '#8f9c5a', nacelle: '#b8bda6', wing: '#a3aa7e', text: '#3d4626', rough: .72, metal: .1 },
  metal: { name: 'Polished metal', base: '#d4d7d9', belly: '#c6cacc', stripe: ['#a8231f', '#f1f1ef', '#1d3c70'], tail: '#cfd3d5', nacelle: '#d4d7d9', wing: '#b9bec1', text: '#a8231f', rough: .16, metal: .92 },
  night: { name: 'Midnight', base: '#152238', belly: '#0e1828', stripe: ['#d9b36a'], tail: '#152238', nacelle: '#152238', wing: '#9fa5aa', text: '#e3c587', rough: .25, metal: .1 },
  coral: { name: 'Coral tail', base: '#f6f3ee', belly: '#f6f3ee', sweep: ['#d9422f', '#f07a4d', '#f7bd74'], tail: '#d9422f', nacelle: '#d9422f', wing: '#bcc1c4', text: '#c23a28', rough: .3, metal: 0 }
};
let maps;
// thin skin is never quite flat: it bulges a little between the frames, and reflections show it
function ripple(W = 1024, H = 512) {
  const r = rng(21), nx = 28 * 4, ny = 32, A = Float32Array.from({ length: nx * ny }, () => .35 + r() * .65), h = (x, y) => { const u = (x + W) % W / W * nx, v = (y + H) % H / H * ny; return A[(v | 0) * nx + (u | 0)] * Math.sin((u % 1) * Math.PI) ** 2 * Math.sin((v % 1) * Math.PI) ** 2; };
  const t = texture(canvas(W, H, c => { const d = c.createImageData(W, H); for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { d.data[i] = 128 - (h(x + 1, y) - h(x - 1, y)) * 60; d.data[i + 1] = 128 + (h(x, y + 1) - h(x, y - 1)) * 60; d.data[i + 2] = 255; d.data[i + 3] = 255; } c.putImageData(d, 0, 0); }), { srgb: false });
  t.wrapT = THREE.RepeatWrapping; M.fuselage.normalScale.set(.05, .05); M.fuselage.clearcoatNormalScale.set(.05, .05); return t;
}
export function paint(key) {
  const L = LIVERIES[key], r = rng(7);
  const cut = c => { // see-through holes for the windows
    c.save(); c.globalCompositeOperation = 'destination-out';
    for (const x of windowXs) for (const s of [1, -1]) { const th = thetaAt(x, WIN_Y, s); c.beginPath(); c.roundRect(px(x) - 13, py(th) - 20, 26, 40, 12); c.fill(); }
    for (const p of PANES) for (const s of [1, -1]) {
      const ring = paneRing(p, s, 0, 0).map(v => { const q = section(v.x); let th = Math.atan2(v.z / q.w, (v.y - q.c) / q.h); if (s < 0) th += TAU; return [px(v.x), py(th)]; });
      c.beginPath(); ring.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.fill();
    }
    c.restore();
  };
  const lines = (c, col, w) => { // skin joints: lap joints along the body, butt joints around it
    c.strokeStyle = col; c.lineWidth = w; c.beginPath();
    for (const s of SECTIONS) if (s.a) { c.moveTo(px(s.a), 0); c.lineTo(px(s.a), PY); }
    for (let x = 4.6; x < 70; x += 2.665) { c.moveTo(px(x), 0); c.lineTo(px(x), PY); }
    for (const t of [.42, 1.02, 1.9, 2.5]) for (const q of [t, TAU - t]) { c.moveTo(px(3), py(q)); c.lineTo(px(69), py(q)); }
    c.stroke();
  };
  const col = canvas(PX, PY, c => {
    c.fillStyle = L.base; c.fillRect(0, 0, PX, PY);
    if (L.patches) for (let x = 0; x < LEN; x += 2.665) for (let k = 0; k < 9; k++) {
      c.fillStyle = `hsla(${68 + r() * 14},${24 + r() * 12}%,${43 + r() * 12}%,.75)`; c.fillRect(px(x), k * PY / 9, px(2.665), PY / 9);
    }
    const band = (y0, y1, color) => { // fill between two height curves on both sides
      for (const s of [1, -1]) {
        c.fillStyle = color; c.beginPath();
        for (let x = 0; x <= LEN; x += .25) c.lineTo(px(x), py(thetaAt(x, y0(x), s)));
        for (let x = LEN; x >= 0; x -= .25) c.lineTo(px(x), py(thetaAt(x, y1(x), s)));
        c.fill();
      }
    };
    if (!L.patches) band(() => -9, x => -1.75 + Math.max(0, x - 50) * .08, L.belly);
    if (L.sweep) L.sweep.slice().reverse().forEach((s, i, a) => {
      const st = 44 + i * 3.2; // widest colour first, darkest last
      band(() => -9, x => x < st ? -9 : -3.2 + 8 * ((x - st) / (LEN - st)) ** 1.55, s);
    });
    if (L.stripe) L.stripe.forEach((s, i) => band(() => -.42 - i * .24, () => -.62 - i * .24, s));
    lines(c, L.metal > .5 ? 'rgba(60,66,70,.42)' : 'rgba(40,46,52,.2)', 2);
    // rivet rows
    c.fillStyle = L.patches ? 'rgba(45,52,25,.34)' : 'rgba(40,46,52,.13)';
    for (let x = 4.6; x < 70; x += 2.665) for (const o of [-6, 6]) for (let y = 0; y < PY; y += 7) c.fillRect(px(x) + o, y, 2, 2);
    // stains: a little life on the belly
    for (let i = 0; i < 220; i++) { const x = px(16 + r() * 48), y = PY / 2 + (r() - .5) * 420; const g = c.createLinearGradient(x, 0, x + 260, 0); g.addColorStop(0, 'rgba(50,45,38,.07)'); g.addColorStop(1, 'rgba(50,45,38,0)'); c.fillStyle = g; c.fillRect(x, y, 260, 2 + r() * 5); }
    const word = (t, x, y, size, font = '600') => { for (const s of [1, -1]) {
      c.save(); c.translate(px(x), py(thetaAt(x, y, s))); if (s < 0) c.rotate(Math.PI);
      c.scale(PX / LEN / (PY / 19.48), 1); c.fillStyle = L.text; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `${font} ${size}px Jost, "Futura", "Century Gothic", sans-serif`; c.fillText(t, 0, 0); c.restore(); } };
    word('777-300ER', 13.2, 1.66, 138);
    c.fillStyle = '#555'; for (const s of [1, -1]) c.fillRect(px(2.3), py(thetaAt(2.3, -.3, s)) - 3, 26, 5); // pitot area marks
    cut(c);
  });
  maps?.forEach(t => t.dispose());
  const t = texture(col); t.wrapT = THREE.RepeatWrapping; maps = [t];
  M.fuselage.normalMap ||= M.fuselage.clearcoatNormalMap = ripple();
  Object.assign(M.fuselage, { map: t, roughness: L.rough, metalness: L.metal, clearcoat: L.rough > .6 ? 0 : 1 });
  
  if (!M.inner.userData.done) { // same holes, on the inside face
    const a = canvas(PX / 2, PY / 2, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, PX / 2, PY / 2); c.scale(.5, .5); cut(c); });
    M.inner.userData.map = texture(a); M.inner.userData.map.wrapT = THREE.RepeatWrapping; M.inner.userData.done = true;
  }
  M.inner.map = M.liner.map = M.sidewall.map = M.inner.userData.map;
  // tail: diagonal bands in the same colours
  const fin = canvas(2048, 1024, (c, W, h) => { const w = W / 2; for (const right of [0, 1]) { c.save(); if (right) { c.translate(W, 0); c.scale(-1, 1); } c.beginPath(); c.rect(0, 0, w, h); c.clip();
    c.fillStyle = L.tail; c.fillRect(0, 0, w, h);
    if (L.sweep) { c.fillStyle = L.sweep[1]; c.beginPath(); c.moveTo(w * .3, h); c.quadraticCurveTo(w * .75, h * .6, w * .72, 0); c.lineTo(w, 0); c.lineTo(w, h); c.fill(); c.fillStyle = L.sweep[2]; c.beginPath(); c.moveTo(w * .62, h); c.quadraticCurveTo(w * .92, h * .6, w * .86, 0); c.lineTo(w, 0); c.lineTo(w, h); c.fill(); }
    if (L.stripe) L.stripe.forEach((s, i) => { c.fillStyle = s; c.save(); c.translate(w * .5, h * (.46 + i * .075)); c.rotate(-.35); c.fillRect(-w, 0, w * 2, h * .05); c.restore(); });
    c.strokeStyle = 'rgba(20,25,30,.18)'; c.lineWidth = 2; for (const y of [.2, .45, .7]) { c.beginPath(); c.moveTo(0, h * y); c.lineTo(w, h * y); c.stroke(); }
    // numerals read the right way round on both sides
    c.translate(w * .575, h * .47); if (right) c.scale(-1, 1); c.transform(1, 0, right ? .3 : -.3, 1, 0, 0); c.fillStyle = L.sweep ? '#fff' : L.text; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '600 190px Jost, Futura, "Century Gothic", sans-serif'; c.scale(.72, 1); c.fillText('777', 0, 0); c.restore(); }
  });
  M.fin.map?.dispose(); Object.assign(M.fin, { map: texture(fin), roughness: L.rough, metalness: L.metal });
  M.nacelle.color.set(L.nacelle); M.nacelle.roughness = L.rough; M.nacelle.metalness = L.metal;
  M.wing.color.set(L.wing); M.surface.color.set(L.wing).offsetHSL(0, 0, .03); M.fairing.color.set(L.sweep ? (L.belly === L.base ? L.base : L.belly) : L.belly); M.fairing.metalness = L.metal * .8;
  for (const k of ['fuselage', 'fin', 'inner', 'liner', 'sidewall']) M[k].needsUpdate = true;
}

// Surface patch between two x stations and two angles
function shell(a, b, t0, t1, off, nx, nt, flip) {
  const pts = []; for (let i = 0; i <= nx; i++) { let x = lerp(a, b, i / nx); if (a === 0) x = b * (i / nx) ** 2; pts.push(Array.from({ length: nt + 1 }, (_, j) => skin(x, lerp(t0, t1, j / nt), off))); }
  return grid(pts, { flip: !flip, uv: (i, j) => [pts[i][0].x / LEN, 1 - lerp(t0, t1, j / nt) / TAU] });
}
const SPLIT = 1.78; // the floor line: crown above, belly below

// A flat outline traced on the skin: used for doors and hatches
function outline(x0, x1, y0, y1, side, r = .14, w = .022) {
  const path = [], q = [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]];
  for (const [cx, cy, k] of q) for (let i = 0; i <= 6; i++) { const a = (k + i / 6) * Math.PI / 2; path.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  const fine = []; path.forEach((p, i) => { const n = path[(i + 1) % path.length]; for (let k = 0; k < 4; k++) fine.push([lerp(p[0], n[0], k / 4), lerp(p[1], n[1], k / 4)]); });
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, ring = g => fine.map(([x, y]) => { const X = x + Math.sign(x - cx) * g, Y = y + Math.sign(y - cy) * g; return skin(X, thetaAt(X, Y, side), .012); });
  const A = ring(-w), B = ring(w); A.push(A[0]); B.push(B[0]); return grid([A, B]);
}
const panel = (x0, x1, y0, y1, side, off = .03) => grid(Array.from({ length: 13 }, (_, i) => Array.from({ length: 17 }, (_, j) => { const x = lerp(x0, x1, i / 12), y = lerp(y0, y1, j / 16); return skin(x, thetaAt(x, y, side), off); })), { flip: side < 0 });

export function buildFuselage(plane) {
  const out = {};
  const seatGeo = (w, tall, pitch) => merge([new RoundedBoxGeometry(.48, .14, w, 2, .05).translate(0, .42, 0), new RoundedBoxGeometry(.13, tall, w, 2, .05).rotateZ(-.16).translate(.29, .42 + tall / 2, 0),
    new RoundedBoxGeometry(.1, .2, w * .7, 2, .04).rotateZ(-.16).translate(.39, .5 + tall, 0), box(.4, .05, .05, 0, .62, w / 2), box(.4, .05, .05, 0, .62, -w / 2), box(.36, .34, .05, 0, .18, w * .3), box(.36, .34, .05, 0, .18, -w * .3)]);
  const seatJ = merge([new RoundedBoxGeometry(1.15, .16, .58, 2, .05).translate(.05, .42, 0), new RoundedBoxGeometry(.16, .72, .58, 2, .06).rotateZ(-.2).translate(.68, .8, 0),
    new RoundedBoxGeometry(1.75, 1.05, .06, 2, .025).translate(.15, .52, .37), new RoundedBoxGeometry(1.75, 1.05, .06, 2, .025).translate(.15, .52, -.37), new RoundedBoxGeometry(.5, .5, .7, 2, .05).translate(-.95, .4, 0), box(.03, .34, .5, -.72, .95, 0)]);
  const seatYg = seatGeo(.42, .62), seatWg = seatGeo(.5, .68);
  const ld3 = (() => { const s = new THREE.Shape([[-.78, 0], [.78, 0], [1.2, .42], [1.2, 1.6], [-.78, 1.6]].map(p => new THREE.Vector2(...p))); // the clipped corner follows the hull
    return new THREE.ExtrudeGeometry(s, { depth: 1.44, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1 }).translate(0, 0, -.72); })();

  for (const S of SECTIONS) {
    const g = node(S.id, plane, [S.ex, 0, 0]), n = Math.ceil((S.b - S.a) * 3) + (S.a ? 0 : 60);
    const crown = node('crown', g, [0, 6.2, 0]), belly = node('belly', g, [0, -6.4, 0]);
    mesh(shell(S.a, S.b, -SPLIT, SPLIT, 0, n, 72, false), M.fuselage, crown);
    mesh(shell(S.a, S.b, SPLIT, TAU - SPLIT, 0, n, 56, false), M.fuselage, belly);
    if (!S.a) mesh(shell(.9, 5.5, -SPLIT, SPLIT, -.07, 60, 60, false), M.liner, crown, { shadow: false });
    mesh(shell(S.a || 5.5, S.b === LEN ? 72.8 : S.b, -SPLIT, SPLIT, -.05, n >> 1, 48, false), M.inner, crown, { shadow: false });
    mesh(shell(S.a || .9, S.b === LEN ? 72.8 : S.b, SPLIT, TAU - SPLIT, -.05, n >> 1, 40, false), M.inner, belly, { shadow: false });

    // frames and stringers: the skeleton on the inside of the skin
    const ribs = (t0, t1) => { const l = []; for (let x = Math.max(S.a + .2, 5.4); x < Math.min(S.b, 71); x += PITCH) {
      const R = [], Q = []; for (let j = 0; j <= 40; j++) { const t = lerp(t0, t1, j / 40); R.push(skin(x, t, -.06)); Q.push(skin(x, t, -.19)); } l.push(grid([R, Q])); } return l.length ? merge(l) : null; };
    const strings = (t0, t1, k) => { const l = [], a = Math.max(S.a, 5.4), b = Math.min(S.b, 70); for (let i = 0; i <= k; i++) { const t = lerp(t0, t1, i / k), A = [], B = []; for (let j = 0; j <= 12; j++) { const x = lerp(a, b, j / 12); A.push(skin(x, t, -.055)); B.push(skin(x, t, -.1)); } l.push(grid([A, B])); } return merge(l); };
    const f1 = node('frames', g, [0, 4.1, 0]); const rr = ribs(-SPLIT, SPLIT); if (rr) mesh(rr, M.rib, f1); mesh(strings(-SPLIT, SPLIT, 26), M.stringer, f1, { shadow: false });
    const f2 = ribs(SPLIT, TAU - SPLIT); if (f2) mesh(f2, M.rib, belly);

    // window glass and its frames
    const glass = new THREE.ShapeGeometry(new THREE.Shape().absellipse(0, 0, .12, .19, 0, TAU), 20), rim = new THREE.TorusGeometry(1, .09, 6, 28).scale(.128, .2, .1);
    const reveal = new THREE.CylinderGeometry(1, 1.16, .23, 24, 1, true).rotateX(Math.PI / 2).scale(.108, .172, 1).translate(0, 0, -.12);
    const at = []; for (const x of windowXs) if (x >= S.a && x < S.b) for (const s of [1, -1]) {
      const th = thetaAt(x, WIN_Y, s), p = skin(x, th, .004), q = section(x), nrm = V(0, Math.cos(th) / q.h, Math.sin(th) / q.w).normalize();
      at.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), nrm), V(1, 1, 1))); }
    if (at.length) { const w = node('windows', crown); mesh(instances(glass, M.cabinGlass, at), 0, w, { shadow: false, tag: 'cabinGlass' }); mesh(instances(rim, M.frame, at), 0, w, { shadow: false }); mesh(instances(reveal, M.reveal, at), 0, w, { shadow: false }); }

    // doors
    for (const d of DOORS) if (d >= S.a && d < S.b) for (const s of [1, -1]) {
      const k = node('door', g, [0, 0, s * 3.2]);
      mesh(outline(d - .53, d + .53, FLOOR, FLOOR + 1.88, s), M.line, k, { shadow: false });
      mesh(outline(d - .1, d + .1, .42, .7, s, .09, .02), M.glass, k, { shadow: false });
      mesh(panel(d - .22, d + .22, -.06, .02, s, .02), M.steel, k, { shadow: false });
      mesh(panel(d - .5, d + .5, FLOOR + .04, FLOOR + 1.84, s, -.03), M.bins, k, { shadow: false });
    }
    const hatch = (x0, x1, y0, y1) => mesh(outline(x0, x1, y0, y1, -1, .12, .025), M.line, node('cargo-door', g, [0, -1.5, -3.6]), { shadow: false });
    if (S.id === 's43') hatch(12, 14.7, -2.55, -.85); if (S.id === 's46') hatch(48.1, 50.8, -2.55, -.85); if (S.id === 's47') hatch(54.4, 55.5, -2.1, -1);

    // passenger floor
    const fa = Math.max(S.a, 5.3), fb = Math.min(S.b, 61.2);
    if (fb > fa) {
      const fl = node('floor', g, [0, 0, 0]), L = [], R = [], L2 = [], R2 = [];
      for (let i = 0; i <= 20; i++) { const x = lerp(fa, fb, i / 20), s = section(x), w = s.w * Math.sqrt(Math.max(0, 1 - ((FLOOR - s.c) / s.h) ** 2)) - .16; L.push(V(x, FLOOR, w)); R.push(V(x, FLOOR, -w)); L2.push(V(x, FLOOR - .06, w)); R2.push(V(x, FLOOR - .06, -w)); }
      mesh(grid([L, R], { flip: true }), M.carpet, fl); mesh(grid([L2, R2]), M.floor, fl);
      const beams = []; for (let x = fa + .2; x < fb; x += PITCH) { const s = section(x), w = 2 * (s.w * Math.sqrt(Math.max(0, 1 - ((FLOOR - .3 - s.c) / s.h) ** 2)) - .2); beams.push(box(.05, .22, w, x, FLOOR - .17, 0)); if (x < 60 && (x < 24 || (x > 41 && x < 52))) for (const z of [1.75, -1.75]) if (w / 2 > 1.9) beams.push(rod([x, FLOOR - .28, z], [x, -2.35, z], .025, .025, 6)); }
      mesh(merge(beams), M.primer, fl);

      // seats by class
      const put = { J: [], W: [], Y: [] };
      const free = (x, m) => !DOORS.some(d => Math.abs(d - x) < m);
      if (S.a < 24) for (let x = 8.9; x < 17; x += 2.05) if (x >= S.a && x < S.b) for (const z of [2.12, .43, -.43, -2.12]) put.J.push(mat4(x, FLOOR, z * (x < 9 ? .97 : 1), 0, 0, 0));
      for (let x = 20.1; x < 23.2; x += .97) if (x >= S.a && x < S.b) for (const z of [2.35, 1.8, .85, .29, -.29, -.85, -1.8, -2.35]) put.W.push(mat4(x, FLOOR, z));
      for (let x = 24.3; x < 57; x += .813) if (x >= S.a && x < S.b && free(x, 1.35)) { const nar = section(x).w < 2.99; // two-four-two-ish where the tail narrows
        for (const z of nar ? [2.1, 1.62, .69, .23, -.23, -.69, -1.62, -2.1] : [2.52, 2.05, 1.58, .7, .235, -.235, -.7, -1.58, -2.05, -2.52]) put.Y.push(mat4(x, FLOOR, z)); }
      const la = Math.max(S.a, 5.62), lb = Math.min(S.b, 60.8); mesh(shell(la, lb, -SPLIT, SPLIT, -.215, 24, 48, false), M.sidewall, node('lining', g, [0, 3.2, 0]), { shadow: false });
      const st = node('seats', g, [0, 1.3, 0]);
      if (put.J.length) mesh(instances(seatJ, M.seatJ, put.J), 0, st); if (put.W.length) mesh(instances(seatWg, M.seatW, put.W), 0, st); if (put.Y.length) mesh(instances(seatYg, M.seatY, put.Y), 0, st);

      // overhead bins
      const ba = Math.max(S.a, 8.2), bb = Math.min(S.b, 57.4);
      if (bb > ba) { const bn = node('bins', g, [0, 2.7, 0]), prof2 = (pts, s) => { const G = []; for (let i = 0; i <= 6; i++) { const x = lerp(ba, bb, i / 6), k = section(x).w / 3.1; G.push(pts.map(([y, z]) => V(x, y, z * k * s))); } return grid(G, { closed: true, caps: true, flip: s > 0, crease: .5 }); };
        const l = []; for (const s of [1, -1]) l.push(prof2([[1.12, 2.68], [1.02, 2.1], [1.18, 1.86], [1.52, 1.84], [1.68, 2.3]], s)); l.push(prof2([[1.12, .62], [1.02, 0], [1.12, -.62], [1.5, -.72], [1.62, 0], [1.5, .72]], 1)); mesh(merge(l), M.bins, bn); }
      // galleys and lavatories cluster at the doors
      const gl = [], lv = []; for (const d of DOORS) if (d >= S.a && d < S.b) { if (d > 7) { gl.push(box(.7, 2, 1.7, d - 1.1, FLOOR + 1, 0)); lv.push(box(.95, 2, 1, d + 1.05, FLOOR + 1, .8), box(.95, 2, 1, d + 1.05, FLOOR + 1, -.8)); } else gl.push(box(.7, 1.95, 1.3, d + .95, FLOOR + 1, 0)); }
      if (S.id === 's47') gl.push(box(.8, 1.9, 3.2, 60.4, FLOOR + .96, 0));
      if (gl.length) mesh(merge(gl), M.galley, node('galley', g, [0, 1.3, 0])); if (lv.length) mesh(merge(lv), M.lav, node('lavatory', g, [0, 1.3, 0]));
    }
    if (S.id === 's41') mesh(new RoundedBoxGeometry(2.3, .8, 2.7, 3, .15).translate(8.2, 2.06, 0), M.lining, node('crew-rest', g, [0, 3.4, 0]));
    if (S.id === 's47') mesh(new RoundedBoxGeometry(5.6, .95, 2.9, 3, .15).translate(56.4, 2.14, 0), M.lining, node('crew-rest', g, [0, 3.4, 0]));

    // cargo: LD3 containers in pairs
    const ld = []; const hold = (a, b) => { for (let x = a; x < b; x += 1.56) if (x >= S.a && x < S.b) { ld.push(mat4(x, -2.42, .1, 0, -Math.PI / 2, 0).multiply(new THREE.Matrix4().makeTranslation(.78, 0, 0))); ld.push(mat4(x, -2.42, -.1, 0, Math.PI / 2, 0).multiply(new THREE.Matrix4().makeTranslation(.78, 0, 0))); } };
    hold(8.6, 26.4); hold(41.9, 52.6);
    if (ld.length) mesh(instances(ld3, M.cargo, ld), 0, node('cargo', g, [0, -3, 0]));
    if (S.id === 's41') { // electronics bay under the floor
      const l = []; for (const z of [1.1, -1.1]) for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) l.push(new RoundedBoxGeometry(.32, .3, .5, 1, .02).translate(6.75 + i * .38, -2.05 + k * .4, z)); l.push(box(1.6, .03, .6, 7.3, -2.23, 1.1), box(1.6, .03, .6, 7.3, -2.23, -1.1));
      mesh(merge(l), M.black, node('mec', g, [0, -3, 0]));
      // weather radar and front pressure bulkhead
      const rd = node('radar', g, [-3.4, 0, 0]); mesh(new THREE.CylinderGeometry(.38, .38, .06, 36).rotateZ(Math.PI / 2).translate(.62, -.57, 0), M.bins, rd); mesh(rod([.62, -.57, 0], [1.15, -.57, 0], .07), M.steel, rd);
      mesh(new THREE.SphereGeometry(1.25, 32, 16, 0, TAU, 0, .95).rotateZ(-Math.PI / 2).scale(.5, .8, .85).translate(.85, -.5, 0), M.primer, node('front-bulkhead', g, [-1.4, 0, 0]));
      const pt = []; for (const s of [1, -1]) for (const y of [-.35, -.62]) { const p = skin(2.75, thetaAt(2.75, y, s)); pt.push(rod([p.x, p.y, p.z], [p.x, p.y, p.z + s * .11], .02), rod([p.x + .02, p.y, p.z + s * .11], [p.x - .26, p.y, p.z + s * .11], .018, .012)); }
      mesh(merge(pt), M.chrome, node('pitot', g, [-.5, 0, 0]));
    }
    if (S.id === 's48') {
      const e = section(LEN); mesh(new THREE.SphereGeometry(1, 20, 14).scale(.05, e.h, e.w).translate(LEN - .01, e.c, 0), M.titanium, belly);
      mesh(new THREE.SphereGeometry(1, 40, 16, 0, TAU, 0, 1.15).rotateZ(-Math.PI / 2).scale(1, 2.1, 1.95).translate(62.5, .45, 0), M.primer, node('aft-bulkhead', g, [-2.4, 0, 0]));
      const ap = node('apu', g, [2.5, -2.2, 0]), dy = -.6; mesh(merge([rod([69.1, 1.62, 0], [69.7, 1.62, 0], .3, .38, 24), rod([69.7, 1.62, 0], [70.5, 1.66, 0], .4, .34, 24), rod([68.75, 1.55, 0], [69.1, 1.6, 0], .22, .3, 20)]), M.titanium, ap).position.y = dy;
      mesh(rod([70.5, 1.66, 0], [72.7, 1.86, .12], .2, .15, 20), M.hot, ap).position.y = dy; mesh(merge([box(.45, .3, .3, 69.1, 1.2, .18), rod([69.4, 1.3, -.25], [69.9, 1.3, -.25], .12)]), M.steel, ap).position.y = dy;
      mesh(rod([72.45, 1.85, .16], [72.62, 1.86, .33], .17, .17, 24), M.hot, ap).position.y = dy;
    }
    out[S.id] = { g, crown, belly };
  }

  // cockpit glazing
  const g = out.s41.g, cw = node('cockpit-windows', out.s41.crown, [-1.4, 1.2, 0]);
  for (const p of PANES) for (const s of [1, -1]) {
    mesh(grid(Array.from({ length: 13 }, (_, i) => Array.from({ length: 13 }, (_, j) => paneAt(p, s, i / 12, j / 12, -.012))), { flip: s > 0 }), M.glass, cw, { shadow: false, tag: 'cockpitGlass' });
    const A = paneRing(p, s, -.02, .012), B = paneRing(p, s, .1, .012), C = paneRing(p, s, .1, -.03), D = paneRing(p, s, -.02, -.05); mesh(grid([D, A, B, C].map(r => [...r, r[0]]), { crease: .6 }), M.black, cw, { shadow: false });
  }

  // wing-to-body fairing
  const fr = curve([[21.6, 2.2, -2.7], [23.5, 2.75, -3.25], [27, 3.25, -3.72], [32, 3.42, -3.86], [38, 3.42, -3.86], [42, 3.05, -3.55], [45.6, 2.1, -2.75]]);
  const fg = []; for (let i = 0; i <= 60; i++) { const x = lerp(21.6, 45.6, i / 60), [w, b] = fr(x), e = 2 / 2.7; fg.push(Array.from({ length: 61 }, (_, j) => { const a = lerp(-1.62, 1.62, j / 60), c = Math.cos(a), s = Math.sin(a); return V(x, -1.35 - (-1.35 - b) * Math.sign(c) * Math.abs(c) ** e, w * Math.sign(s) * Math.abs(s) ** e); })); }
  mesh(grid(fg), M.fairing, node('fairing', plane, [0, -8.5, 0]));

  // antennas and beacons
  const an = []; const blade = (x, y, d) => an.push(new THREE.ConeGeometry(.16, .42, 4).scale(1, 1, .12).rotateZ(d > 0 ? -.35 : Math.PI + .35).translate(x, y + d * .18, 0)); blade(15, 3.1, 1); blade(24, 3.1, 1); blade(20, -3.1, -1); blade(47.5, -3.1, -1);
  mesh(merge([merge(an), new THREE.SphereGeometry(1, 24, 12).scale(1.35, .28, .55).translate(48.5, 3.12, 0)]), M.bins, node('antennas', plane, [0, 9.4, 0]));
  return out;
}
