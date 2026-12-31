import * as THREE from 'three';
import { V, lerp, curve, grid, lathe, box, merge, mesh, node, rod, tube, instances } from './util.js';
import { M } from './materials.js';

const TAU = Math.PI * 2;
export const ENG = { x: 24.3, y: -2.65, z: 9.7 };

// One blade: hub r0 to tip r1, twisting from angle a0 to a1 (radians from the engine axis)
function blade(r0, r1, c0, c1, a0, a1, { bow = 0, thick = .09, nr = 6, nc = 6, sweep = 0 } = {}) {
  const P = []; for (let i = 0; i <= nr; i++) {
    const t = i / nr, r = lerp(r0, r1, t), c = lerp(c0, c1, t) * (1 + bow * Math.sin(Math.PI * Math.min(1, t * 1.15))), a = lerp(a0, a1, t), sw = sweep * Math.sin(Math.PI * t) - sweep * .6 * t * t, ring = [];
    const pt = (u, s) => { const h = thick * c * (1 - t * .65) * Math.sin(Math.PI * Math.min(1, u ** .7)) * s + c * .07 * Math.sin(Math.PI * u), x = (u - .5) * c; const X = x * Math.cos(a) - h * Math.sin(a) + sw, Zz = x * Math.sin(a) + h * Math.cos(a), th = Zz / r; return V(X, r * Math.cos(th), r * Math.sin(th)); };
    for (let j = 0; j <= nc; j++) ring.push(pt(j / nc, .5)); for (let j = nc - 1; j > 0; j--) ring.push(pt(j / nc, -.5)); P.push(ring);
  }
  return grid(P, { closed: true, caps: true });
}
const wheel = (geo, mat, n, x, parent) => { const l = []; for (let i = 0; i < n; i++) l.push(new THREE.Matrix4().makeRotationX(i / n * TAU).setPosition(x, 0, 0)); return mesh(instances(geo, mat, l), 0, parent); };

export const spin = { fan: [], core: [] };
export const internals = []; // hidden while the cowls are shut, to keep things fast

export function buildEngine(plane, s) {
  const S = s > 0 ? 'L' : 'R', e = node('engine-' + S, plane, [-4.5, -7.6, s * 12]);
  const o = new THREE.Group(); o.position.set(ENG.x, ENG.y, s * ENG.z); e.add(o); o.userData = { id: 'engine-' + S, level: 1, ex: V(0, 0, 0), base: o.position.clone(), fixed: true };
  const part = (id, ex, inside) => { const n = node(id, o, ex); if (inside) internals.push(n); return n; };
  const rows = (f, a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const x = lerp(a, b, i / n); return [x, f(x)[0]]; });
  const outer = curve([[0, 1.72], [.12, 1.8], [.4, 1.88], [1, 1.955], [1.9, 1.985], [2.8, 1.97], [3.8, 1.88], [4.8, 1.73], [5.75, 1.55]]);
  const inner = curve([[0, 1.72], [.08, 1.64], [.25, 1.585], [.5, 1.565], [1, 1.59], [1.55, 1.635], [2.4, 1.655], [3.4, 1.65], [4.4, 1.6], [5.75, 1.5]]);

  // --- nacelle ---
  const inlet = part('inlet', [-5.2, 0, 0]);
  mesh(lathe([...rows(inner, .34, 0, 14).slice(0, -1), ...rows(outer, 0, .3, 12)], 96, 0, TAU, 0), M.polished, inlet, { tag: 'lip' });
  mesh(lathe(rows(outer, .3, 1.62, 12), 96, 0, TAU, 0), M.nacelle, inlet);
  mesh(lathe(rows(inner, 1.62, .34, 12), 96, 0, TAU, 0), M.duct, inlet);
  for (const k of [1, -1]) { // cowl halves hinge at the pylon and open sideways
    const a0 = k > 0 ? .1 : Math.PI + .03, a1 = k > 0 ? Math.PI - .03 : TAU - .1;
    const fc = part('fan-cowl', [0, .6, k * 4.4]); mesh(lathe(rows(outer, 1.64, 3.7, 14), 48, a0, a1, 0), M.nacelle, fc); mesh(lathe(rows(x => [outer(x)[0] - .05], 3.7, 1.64, 14), 48, a0, a1, 0), M.cowlIn, fc).castShadow = false;
    if (k === -s) { const a = k * .82, q = (x, h) => { const r = outer(x)[0] + h; return V(x, r * Math.cos(a), r * Math.sin(a)); }; mesh(grid([[q(1.75, -.02), q(1.75, 0)], [q(2.3, -.02), q(2.3, .2)], [q(2.85, -.02), q(2.85, .34)], [q(3.05, -.02), q(3.02, .34)]]), M.nacelle, fc); } // strake: steers a vortex over the wing at high angles
    const tr = part('reverser', [1.4, .6, k * 4.4]); const sl = new THREE.Group(); sl.userData.sleeve = true; tr.add(sl);
    mesh(lathe([...rows(outer, 3.73, 5.75, 14), ...rows(inner, 5.75, 3.73, 14)], 48, a0, a1, .6), M.nacelle, sl);
    const cas = []; for (let i = 0; i < 26; i++) for (let j = 0; j < 7; j++) { const a = lerp(a0 + .08, a1 - .08, i / 25), x = 3.86 + j * .115, r = (outer(x)[0] + inner(x)[0]) / 2; cas.push(box(.02, .1, .15, x, r, 0).rotateX(a)); } mesh(merge(cas), M.cascade, tr);
    (e.userData.sleeves ??= []).push(sl);
  }
  const plugTop = part('core-cowl', [6.4, 0, 0]), cc = curve([[3.35, .98], [4, 1.12], [4.9, 1.17], [5.9, 1.08], [6.75, .93]]);
  mesh(lathe(rows(cc, 3.35, 6.75, 20), 72, 0, TAU, 0), M.coreCowl, plugTop); mesh(lathe(rows(x => [cc(x)[0] - .04], 3.35, 6.75, 12), 72, 0, TAU, 0), M.coreCowlIn, plugTop);
  const pl = curve([[6.5, .56], [6.9, .52], [7.3, .32], [7.65, .06]]); mesh(lathe(rows(pl, 6.5, 7.65, 16), 48, 0, TAU, 0), M.hot, part('exhaust-plug', [9.6, 0, 0]));

  // --- rotating fan ---
  const fan = part('fan', [-3.3, 0, 0]), fr = new THREE.Group(); fan.add(fr); spin.fan.push(fr);
  const fb = blade(.47, 1.625, .5, .56, -.35, -1.08, { bow: .42, thick: .075, nr: 16, nc: 12, sweep: -.13 });
  wheel(fb, M.blade, 22, 1.98, fr);
  // titanium leading edge guard
  { const p = fb.attributes.position, nr = 17, m = 24, L = []; for (let i = 0; i < nr; i++) { const g = k => V().fromBufferAttribute(p, i * m + k); const a = g(1), b = g(0), c = g(m - 1); const out = (q, d) => q.clone().lerp(b, d); const n = V(0, 0, 0).subVectors(a, c).normalize().multiplyScalar(.004); L.push([a.clone().add(n), out(b, 0).add(V(-.006, 0, 0)), c.clone().sub(n)]); } wheel(grid(L), M.polished, 22, 1.98, fr); }
  mesh(lathe([[1.1, .005], [1.14, .09], [1.25, .2], [1.45, .34], [1.7, .45], [1.8, .475], [2.28, .56]], 48, 0, TAU, 0), M.black, fr);
  { // the white swirl that warns ground crew the fan is turning
    const l = []; for (let i = 0; i <= 40; i++) { const t = i / 40, x = lerp(1.16, 1.6, t), r = curve([[1.1, .005], [1.14, .09], [1.25, .2], [1.45, .34], [1.7, .45]])(x)[0] + .006, a = t * 4.6, w = .16 * Math.sin(Math.PI * Math.min(1, t * 1.05 + .02)) + .02; l.push([V(x, r * Math.cos(a), r * Math.sin(a)), V(x, r * Math.cos(a + w), r * Math.sin(a + w))]); }
    const m = mesh(grid(l), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4, side: 2 }), fr, { shadow: false }); m.name = 'swirl'; }

  // --- fan frame ---
  const fcase = part('fan-case', [-1.3, 3.9, 0], true); mesh(lathe([[1.63, 1.66], [1.63, 1.74], [1.75, 1.74], [1.78, 1.7], [2.7, 1.7], [2.74, 1.76], [2.84, 1.76], [2.84, 1.66], [1.63, 1.66]], 72), M.fanCase, fcase);
  const ogv = part('ogv', [-1.7, 0, 0], false); wheel(blade(.98, 1.65, .34, .4, .3, .12, { nr: 4 }), M.vane, 44, 3.02, ogv); mesh(lathe([[2.55, .98], [2.8, .985], [3.35, .98]], 72, 0, TAU, 0), M.vane, ogv);

  // --- compressor, combustor, turbine ---
  const stages = (id, ex, list, mat, statorMat, x0r, spool) => {
    const p = part(id, ex, true), r = new THREE.Group(); p.add(r); spin[spool].push(r);
    list.forEach(([x, h, t, c, n]) => { wheel(blade(h, t, c, c * .9, -.45, -.95, { nr: 2, nc: 4 }), mat, n, x, r); wheel(blade(h + .005, t + .01, c * .8, c * .8, .5, .3, { nr: 1, nc: 4 }), statorMat, n + 8, x + c * .95, p); });
    mesh(lathe(x0r, 48), M.steel, r); return p;
  };
  stages('booster', [-.55, 0, 0], [[2.42, .62, .93, .1, 60], [2.62, .64, .92, .095, 62], [2.81, .66, .9, .09, 64], [2.99, .67, .87, .085, 66]], M.titanium, M.metal, [[2.3, .58], [2.36, .61], [3.05, .665], [3.1, .6], [3.1, .3], [2.3, .3], [2.3, .58]], 'fan');
  const hpc = []; for (let i = 0; i < 9; i++) { const t = i / 8; hpc.push([lerp(3.55, 4.66, t ** .85), lerp(.33, .4, Math.sqrt(t)), lerp(.63, .447, t ** .7), lerp(.085, .04, t), Math.round(lerp(38, 84, t))]); }
  const hp = stages('hpc', [.75, 0, 0], hpc, M.titanium, M.metal, [[3.45, .3], [3.55, .325], [4, .37], [4.7, .398], [4.74, .3], [3.45, .22], [3.45, .3]], 'core');
  mesh(lathe([[3.4, .68], [3.6, .665], [4, .56], [4.35, .5], [4.72, .475]], 40, Math.PI * .5, Math.PI * 1.98, 0), M.steel, hp);
  const cb = part('combustor', [2.1, 0, 0], true);
  mesh(lathe([[4.74, .4], [4.8, .52], [4.95, .555], [5.08, .53]], 40, Math.PI * .4, TAU, 0), M.hot, cb); mesh(lathe([[4.74, .4], [4.8, .33], [4.95, .32], [5.08, .4]], 48, 0, TAU, 0), M.hot, cb);
  const nz = []; for (let i = 0; i < 30; i++) nz.push(rod([4.72, .68, 0], [4.72, .43, 0], .012).rotateX(i / 30 * TAU), new THREE.SphereGeometry(.026, 8, 6).translate(4.74, .43, 0).rotateX(i / 30 * TAU)); mesh(merge(nz), M.gold, cb);
  const fire = mesh(lathe([[4.8, .37], [4.9, .47], [5.04, .47], [5.06, .4], [4.95, .37], [4.8, .37]], 40, 0, TAU, 0), new THREE.MeshBasicMaterial({ color: 0xff8b33, transparent: true, opacity: .85 }), cb, { shadow: false }); (e.userData.fire ??= []).push(fire);
  stages('hpt', [3.4, 0, 0], [[5.14, .42, .54, .075, 80], [5.32, .41, .555, .08, 78]], M.hot, M.gold, [[5.1, .3], [5.1, .415], [5.38, .41], [5.38, .3], [5.1, .3]], 'core');
  const lpt = []; for (let i = 0; i < 6; i++) lpt.push([5.55 + i * .165, lerp(.5, .53, i / 5), lerp(.68, .9, i / 5), .08, 100 + i * 4]);
  const lp = stages('lpt', [5.1, 0, 0], lpt, M.hot, M.gold, [[5.5, .3], [5.5, .49], [6.45, .53], [6.45, .3], [5.5, .3]], 'fan');
  mesh(lathe([[5.42, .6], [5.55, .72], [6.45, .945], [6.6, .93]], 40, Math.PI * .5, Math.PI * 1.98, 0), M.hot, lp);
  const sh = part('shafts', [0, -2.5, 0], true); mesh(lathe([[1.9, .01], [1.9, .14], [6.4, .14], [6.4, .01]], 24), M.chrome, sh); mesh(lathe([[3.4, .17], [3.4, .235], [5.35, .235], [5.35, .17]], 24), M.steel, sh);
  const gb = part('gearbox', [0, -3.1, 0], true); mesh(merge([box(.34, .34, 1.5, 3.95, -.97, 0), rod([4.1, -1, .45], [4.55, -1, .45], .15), rod([4.1, -1, -.45], [4.6, -1, -.45], .17), rod([3.4, -.98, .3], [3.8, -.98, .3], .12), rod([3.4, -.98, -.3], [3.8, -.98, -.3], .12), rod([3.95, -.3, 0], [3.95, -.8, 0], .04)]), M.steel, gb);
  const pp = []; for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + .3; const p = [3.4, 3.8, 4.4, 5, 5.7].map((x, k) => { const r = [.75, .8, .74, .72, .9][k], b = a + Math.sin(k * 2 + i) * .16; return [x, r * Math.cos(b), r * Math.sin(b)]; }); pp.push(tube(p, .022 + (i % 3) * .01, 24, 6, .5)); }
  mesh(merge(pp), M.polished, part('plumbing', [0, 2.6, 0], true));
  e.userData.origin = o; return e;
}

// Paths the air takes: [x, inner radius, outer radius, temperature 0-1]
export const BYPASS = curve([[-3, .9, 1.9, 0], [0, .7, 1.5, 0], [2, 1, 1.55, .03], [3, 1.05, 1.6, .06], [5.7, 1.25, 1.42, .08], [12, 1.25, 1.75, .04]]);
export const CORE = curve([[-3, .05, .7, 0], [1, .3, .6, 0], [2, .6, .85, .03], [3, .68, .85, .1], [3.6, .4, .58, .15], [4.7, .41, .44, .45], [4.95, .37, .5, 1], [5.4, .43, .53, .85], [6.4, .55, .85, .5], [7.4, .4, .75, .42], [12, .05, .8, .22]]);
