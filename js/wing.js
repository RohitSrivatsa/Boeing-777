import * as THREE from 'three';
import { V, lerp, curve, grid, box, merge, mesh, node, rod } from './util.js';
import { M } from './materials.js';

// span station: leading edge x, trailing edge x, height, thickness/chord, twist (rad)
const wing = curve([[2.2, 25.32, 39.5, -1.98, .138, .035], [6, 27.95, 39.85, -1.6, .12, .03], [10.2, 30.85, 40.45, -1.12, .108, .02], [16, 34.84, 42.3, -.4, .1, .005], [22, 38.95, 44.28, .42, .098, -.012], [29.2, 43.9, 46.65, 1.5, .095, -.03], [30.5, 45.05, 47.12, 1.71, .09, -.03], [31.6, 46.55, 47.75, 1.88, .085, -.03], [32.4, 48.15, 48.5, 2, .08, -.03]]);
const hstab = curve([[.5, 63.0, 70.3, .9, .1, 0], [9.9, 70.05, 73.3, 1.95, .09, 0], [10.76, 71.3, 73.86, 2.05, .08, 0]]);
const fin = curve([[1.9, 58.1, 69.2, 0, .1, 0], [2.8, 59.6, 69.55, 0, .1, 0], [6, 62.55, 70.75, 0, .1, 0], [9.2, 65.5, 71.95, 0, .095, 0], [12.5, 68.54, 73.19, 0, .09, 0], [12.85, 69, 73.3, 0, .08, 0], [13, 69.6, 73.32, 0, .06, 0]]);

function foil(def, z, c, up, camber = .018) {
  const [le, te, y, t, tw] = def(z), ch = te - le, k = Math.max(c, 0);
  const yt = 5 * t * (.2969 * Math.sqrt(k) - .126 * k - .3516 * k * k + .2843 * k ** 3 - .1036 * k ** 4);
  const yc = camber * Math.sin(Math.PI * k ** 1.5), x = le + c * ch;
  return [x, y + ch * (yc + (up ? yt : -yt)) - (x - le - .3 * ch) * tw];
}
// Solids are defined for one side and mapped into place
export const wingAt = s => (z, c, up, dy = 0) => { const [x, y] = foil(wing, z, c, up); return V(x, y + dy, s * z); };
export const hsAt = s => (z, c, up, dy = 0) => { const [x, y] = foil(hstab, z, c, up, -.006); return V(x, y + dy, s * z); };
export const finAt = (z, c, up, dy = 0) => { const [x, y] = foil(fin, z, c, up, 0); return V(x, z, y + (up ? dy : -dy)); };

// Closed solid between two span stations and two chord fractions
export function solid(at, z0, z1, c0, c1, { nz = 8, nc = 14, flip = false, skinOnly, thick = 0 } = {}) {
  const f = c => typeof c === 'function' ? c : () => c, a = f(c0), b = f(c1), pts = [];
  for (let i = 0; i <= nz; i++) {
    const z = lerp(z0, z1, i / nz), r = [], A = a(z), B = b(z);
    const sp = t => A < .03 ? A + (B - A) * t * t : A + (B - A) * t; // cluster points at a rounded nose
    if (skinOnly) { // a panel: one surface with some thickness
      const u = skinOnly === 'up'; for (let j = nc; j >= 0; j--) r.push(at(z, sp(j / nc), u, u ? .012 : -.004)); for (let j = 0; j <= nc; j++) r.push(at(z, sp(j / nc), u, u ? .012 - thick : thick));
    } else { for (let j = nc; j >= 0; j--) r.push(at(z, sp(j / nc), true)); for (let j = A < .001 ? 1 : 0; j <= nc; j++) r.push(at(z, sp(j / nc), false)); }
    pts.push(r);
  }
  return grid(pts, { closed: true, caps: true, flip, crease: .55 });
}
// Put a geometry on a hinge line so it can rotate
function hinged(geo, mat, parent, a, b) {
  const p = a.clone().lerp(b, .5), h = new THREE.Group(); h.position.copy(p); h.userData.axis = b.clone().sub(a).normalize(); h.userData.home = p.clone();
  geo.translate(-p.x, -p.y, -p.z); mesh(geo, mat, h); parent.add(h); return h;
}
const spoilerFront = .56, flapFront = z => z < 10.2 ? lerp(.735, .72, (z - 2.8) / 7.4) : .715;
export const move = { flap: [], slat: [], aileron: [], flaperon: [], spoiler: [], elevator: [], rudder: [], stab: [] };

export function buildWings(plane) {
  // the wing box carries straight through the belly
  const cb = node('centre-box', plane, [0, -5.2, 0]);
  const c0 = [.12, .66].map(c => foil(wing, 2.6, c, true)[0]);
  mesh(merge([box(c0[1] - c0[0], .06, 5.4, (c0[0] + c0[1]) / 2, -1.18, 0), box(c0[1] - c0[0], .06, 5.4, (c0[0] + c0[1]) / 2, -2.78, 0), box(.07, 1.6, 5.4, c0[0], -1.98, 0), box(.07, 1.6, 5.4, c0[1], -1.98, 0),
    ...[.33, .66].map(t => box(.05, 1.55, 5.3, lerp(c0[0], c0[1], t), -1.98, 0))]), M.primer, cb);

  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', at = wingAt(s), F = s > 0; // flip keeps faces pointing outwards on both sides
    const w = node('wing-' + S, plane, [0, 0, s * 9]);
    const up = node('upper-skin', w, [0, 3.4, 0]), lo = node('lower-skin', w, [0, -2.6, 0]);
    const ea = .105, eb = z => z > 29.2 ? 1 : flapFront(z) - .004;
    const o = { nz: 54, nc: 22, flip: F, thick: .03 };
    mesh(solid(at, 2.4, 29.2, ea, eb, { ...o, skinOnly: 'up' }), M.wing, up); mesh(solid(at, 2.4, 29.2, ea, eb, { ...o, skinOnly: 'lo', flip: !F }), M.wing, lo);
    // fixed nose behind the slats, plus the pylon gap
    mesh(solid(at, 2.4, 29.2, .035, .112, { nz: 30, nc: 5, flip: F }), M.surface, lo); mesh(solid(at, 2.4, 3.27, 0, .112, { nz: 2, nc: 10, flip: F }), M.wing, lo);
    const tip = node('raked-tip', w, [2.2, 0, s * 4]); mesh(solid(at, 29.22, 32.4, 0, 1, { nz: 22, nc: 22, flip: F }), M.wing, tip);

    // spars, ribs, stringers
    const spar = c => { const l = []; for (let i = 0; i <= 30; i++) { const z = lerp(2.4, 29.1, i / 30); l.push([at(z, c, true, -.085), at(z, c, false, .085)]); } return grid(l); };
    const sp = node('spars', w, [0, 0, 0]); const s2 = c => { const l = []; for (let i = 0; i <= 30; i++) { const z = lerp(2.4, 29.1, i / 30); for (const u of [true, false]) { (l[u ? 0 : 1] ??= []).push([at(z, c - .012, u, u ? -.08 : .08), at(z, c + .012, u, u ? -.08 : .08)]); } } return merge(l.map(q => grid(q))); };
    mesh(merge([spar(.125), spar(.655), s2(.125), s2(.655)]), M.primer, sp);
    const rb = []; for (let z = 3.1; z < 29; z += .78) { const p = []; for (let i = 0; i <= 12; i++) { const c = lerp(.125, .655, i / 12); p.push([at(z, c, true, -.085), at(z, c, false, .085)]); } rb.push(grid(p)); }
    mesh(merge(rb), M.primerDark, node('ribs', w, [0, 0, 0]));
    const str = []; for (let i = 1; i < 12; i++) { const c = lerp(.125, .655, i / 12), zmax = lerp(29, 22, (i % 3) / 2); for (const u of [true, false]) { const p = []; for (let k = 0; k <= 16; k++) { const z = lerp(2.6, zmax, k / 16); p.push([at(z, c, u, u ? -.055 : .055), at(z, c, u, u ? -.13 : .13)]); } (u ? up : lo).add(Object.assign(new THREE.Mesh(grid(p), M.primerDark), {})); } }

    // slats: one inboard of the engine, six outboard; Krueger flap fills the pylon gap
    const proud = (z, c, up) => { const p = at(z, c, up); p.y += up ? .022 : -.022; p.x -= .02; return p; }; // sits just outside the fixed nose
    const sl = node('slats', w, [-2.6, -.3, 0]), stops = [[3.3, 8.75], [10.55, 13.6], [13.65, 16.7], [16.75, 19.8], [19.85, 22.9], [22.95, 26], [26.05, 29.1]];
    for (const [a, b] of stops) { const h = hinged(solid(proud, a, b, 0, .1, { nz: 6, nc: 10, flip: F }), M.slat, sl, at(a, .12, false), at(b, .12, false)); h.userData.s = s; h.userData.ch = .1 * (wing((a + b) / 2)[1] - wing((a + b) / 2)[0]); move.slat.push(h); }
    mesh(solid(at, 8.8, 10.5, 0, .1, { nz: 3, nc: 8, flip: F }), M.surface, node('krueger', w, [-2.6, -.8, 0]));

    // trailing edge
    const te = (id, arr, a, b, front, ex, mat = M.surface, back = 1) => { const n = node(id, w, ex); const h = hinged(solid(at, a, b, typeof front === 'function' ? front : () => front, back, { nz: 8, nc: 9, flip: F }), mat, n, at(a, typeof front === 'function' ? front(a) : front, false), at(b, typeof front === 'function' ? front(b) : front, false)); h.userData.s = s; h.userData.ch = wing((a + b) / 2)[1] - wing((a + b) / 2)[0]; arr.push(h); return h; };
    te('flap-in', move.flap, 3.2, 8.55, flapFront, [2.8, -.6, 0]); te('flaperon', move.flaperon, 8.62, 10.75, flapFront, [3.6, -.3, 0]);
    te('flap-out', move.flap, 10.82, 22.35, flapFront, [2.8, -.6, 0]); te('aileron', move.aileron, 22.42, 28.4, flapFront, [2.8, 0, 0]);
    mesh(merge([solid(at, 2.4, 3.14, flapFront, 1, { nz: 2, nc: 8, flip: F }), solid(at, 28.45, 29.2, flapFront, 1, { nz: 2, nc: 8, flip: F })]), M.wing, lo);

    // spoilers: two inboard, five outboard. Outboard to inboard they are numbered 1-7 (left) and 14-8 (right)
    const sz = [[4.1, 6.3], [6.35, 8.5], [10.9, 13.15], [13.2, 15.45], [15.5, 17.75], [17.8, 20.05], [20.1, 22.3]], sg = node('spoilers', w, [1.6, 2, 0]);
    sz.forEach(([a, b], i) => { const h = hinged(solid(at, a, b, spoilerFront, z => flapFront(z) + .035, { nz: 4, nc: 6, flip: F, skinOnly: 'up', thick: .045 }).translate(0, .012, 0), M.surface, sg, at(a, spoilerFront, true), at(b, spoilerFront, true)); h.userData.s = s; h.userData.n = s > 0 ? 7 - i : 8 + i; move.spoiler.push(h); });

    // flap track fairings
    const tf = node('track-fairings', w, [.6, -2.4, 0]), fg = [];
    for (const [z, L] of [[6, 4.3], [12.9, 4], [17, 3.5], [21.2, 3]]) { const p = at(z, .56, false), g = new THREE.SphereGeometry(1, 20, 14); const q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), k = x > 0 ? 1 - .35 * x : 1; q.setXYZ(i, x * L / 2, q.getY(i) * .3 * k, q.getZ(i) * .2 * k); } g.computeVertexNormals(); fg.push(g.rotateZ(-.05).translate(p.x + L * .42, p.y - .14, p.z)); }
    mesh(merge(fg), M.surface, tf);
    // static wicks
    const wk = []; for (let z = 23; z < 32; z += 1.1) { const p = at(z, 1, true); wk.push(rod(p, [p.x + .22, p.y - .02, p.z], .006, .003, 4)); } mesh(merge(wk), M.black, tip, { shadow: false });

    // pylon
    const py = node('pylon-' + S, plane, [-2.2, -2.7, s * 9]), pr = curve([[26.7, -.72, -.9, .06], [27.5, -.62, -1, .2], [29.6, -.58, -1.3, .28], [31.2, -.75, -1.85, .32], [34, -1.02, -1.95, .3], [37, -1.05, -1.5, .16], [38.6, -1.1, -1.2, .02]]), rings = [];
    for (let i = 0; i <= 36; i++) { const x = lerp(26.7, 38.6, i / 36), [t, b, d] = pr(x); rings.push(Array.from({ length: 21 }, (_, j) => { const a = j / 20 * Math.PI * 2, c = Math.cos(a), q = Math.sin(a); return V(x, (t + b) / 2 + (t - b) / 2 * Math.sign(c) * Math.abs(c) ** .6, s * 9.7 + d * Math.sign(q) * Math.abs(q) ** .7); })); }
    mesh(grid(rings, { caps: true, crease: .7 }), M.nacelle, py);

    // tailplane
    const h = node('stabiliser-' + S, plane, [21, 0, s * 5]), ha = hsAt(s), piv = new THREE.Group(); piv.position.set(66.6, 1, 0); h.add(piv); move.stab.push(piv);
    const fixed = merge([solid(ha, .5, 10.76, 0, z => z > 9.3 ? 1 : .7, { nz: 40, nc: 18, flip: F }), solid(ha, .5, 1.3, .7, 1, { nz: 2, nc: 6, flip: F })]).translate(-66.6, -1, 0); mesh(fixed, M.wing, piv);
    const en = node('elevator', h, [2.4, 0, 0]), eh = hinged(solid(ha, 1.35, 9.25, .705, 1, { nz: 10, nc: 8, flip: F }), M.surface, piv, ha(1.35, .705, false), ha(9.25, .705, false)); eh.position.sub(piv.position); eh.userData.home.copy(eh.position); eh.userData.s = s; en.userData.follow = eh; eh.userData.id = 'elevator'; eh.userData.exNode = en; move.elevator.push(eh);
  }

  // fin
  const f = node('fin', plane, [21, 7.4, 0]);
  const fg = merge([solid(finAt, 1.9, 13, 0, z => z > 12.3 ? 1 : .69, { nz: 40, nc: 18, flip: false }), solid(finAt, 1.9, 2.75, .69, 1, { nz: 2, nc: 6, flip: false })]);
  const planar = q => { const g = q.index ? q.toNonIndexed() : q, p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const k = i - i % 3, left = p.getZ(k) + p.getZ(k + 1) + p.getZ(k + 2) > 0, x = (p.getX(i) - 58) / 32; u.setXY(i, left ? x : 1 - x, (p.getY(i) - 1.9) / 11.2); } return g; };
  mesh(planar(fg), M.fin, f);
  const rn = node('rudder', f, [2.6, 0, 0]);
  move.rudder.push(hinged(planar(solid(finAt, 2.8, 12.25, .695, 1, { nz: 12, nc: 8, flip: false })), M.fin, rn, finAt(2.8, .7, true).setZ(0), finAt(12.25, .7, true).setZ(0)));
}

const Q = new THREE.Quaternion(), T = V(0, 0, 0);
// c: {flap 0-30, roll -1..1, pitch -1..1, yaw -1..1, brake 0..1, stab deg}
export function driveSurfaces(c) {
  const f = c.flap, rad = Math.PI / 180, fast = f < 1; // flaps up: outboard ailerons lock out in cruise
  const turn = (h, deg, dx = 0, dy = 0) => { h.quaternion.setFromAxisAngle(h.userData.axis, deg * rad); h.position.copy(h.userData.home).add(T.set(dx, dy, 0)); };
  const down = h => h.userData.s > 0 ? -1 : 1; // axis runs root to tip, so the sign swaps with side
  for (const h of move.flap) { const e = Math.min(1, f / 20); turn(h, down(h) * f * 1.05, h.userData.ch * .1 * e, -h.userData.ch * .035 * e - f * .004); }
  for (const h of move.slat) { const e = f >= 25 ? 1 : f >= 1 ? .6 : 0; turn(h, -down(h) * 26 * e, -h.userData.ch * 1.0 * e, -h.userData.ch * .62 * e); }
  const droop = Math.min(10, f * .5);
  for (const h of move.aileron) turn(h, down(h) * (droop + (fast && !c.demo ? 0 : c.roll * h.userData.s * 20)));
  for (const h of move.flaperon) turn(h, down(h) * (Math.min(20, f) + c.roll * h.userData.s * 15));
  for (const h of move.spoiler) { const n = h.userData.n, up = Math.max(0, -c.roll * h.userData.s) * 34 * ((n === 5 || n === 10) && fast ? 0 : 1); turn(h, -down(h) * Math.min(60, up + c.brake * 55)); }
  for (const h of move.elevator) { const ex = h.userData.exNode?.position; turn(h, -down(h) * (c.pitch > 0 ? c.pitch * 30 : c.pitch * 25)); if (ex) h.position.add(ex); }
  for (const h of move.stab) h.rotation.z = (c.stab || 0) * rad;
  for (const h of move.rudder) turn(h, c.yaw * 27);
}
