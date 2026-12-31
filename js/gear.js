import * as THREE from 'three';
import { V, box, merge, mesh, node, rod } from './util.js';
import { HEAD, DATA } from './gear-model.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { M } from './materials.js';
import { GROUND } from './fuselage.js';

export const legs = [], wheels = [], gearDoors = [];
// The uploaded model's gear, unpacked once: group name -> [material, geometry] pairs
const model = (() => {
  const raw = Uint8Array.from(atob(DATA), c => c.charCodeAt(0)).buffer, G = {};
  for (const [grp, mat, s, nv, ni, p, n, i, big] of HEAD) {
    const q = new Int16Array(raw, p, nv * 3), pos = new Float32Array(nv * 3), g = new THREE.BufferGeometry(); for (let k = 0; k < pos.length; k++) pos[k] = q[k] * s;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(raw, n, nv * 3), 3, true)); g.setIndex(new THREE.BufferAttribute(new (big ? Uint32Array : Uint16Array)(raw, i, ni), 1)); (G[grp] ||= []).push([mat, g]);
  }
  return G;
})();
const flip = g => { // mirror for the right-hand leg: z changes sign, so the winding does too
  const c = g.clone().scale(1, 1, -1), i = c.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } return c; };
const mirrored = {}; // geometry for one side, shared between wheels
const put = (name, parent, s = 1) => { const L = s > 0 ? model[name] : mirrored[name] ||= model[name].map(([m, g]) => [m, flip(g)]); for (const [m, g] of L) mesh(g, m === 'gear' ? M.gear : M[m], parent); };
const wheel = (parent, name, x, y, z, s) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); put(name, g, s); wheels.push(g); return g; };

export function buildGear(plane) {
  // nose gear: folds forward
  const n = node('nose-gear', plane, [-13, -6.8, 0]), np = new THREE.Group(); np.position.set(5.89, -2.35, 0); n.add(np);
  const ny = GROUND + .54 + 2.35;
  const st = node('nose-strut', np, [0, 0, 0]), sg = new THREE.Group(); sg.position.y = ny; st.add(sg); put('nleg', sg);
  const tl = node('taxi-light', np), tg = new THREE.Group(); tg.position.y = ny; tl.add(tg); put('lights', tg);
  mesh(merge([.22, -.18].map(z => new THREE.CylinderGeometry(.09, .09, .02, 24).rotateZ(Math.PI / 2).translate(-.475, ny + 1, z))), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: .8 }), tl, { shadow: false });
  const nw = node('nose-wheels', np, [0, -1.4, 0]); for (const s of [1, -1]) wheel(nw, 'nwheel', 0, ny, s * .39, s);
  legs.push({ g: np, axis: V(0, 0, 1), up: -1.72 });
  const door = (x0, x1, s, y0, parent, id, w) => { const h = new THREE.Group(), z = s * w; h.position.set((x0 + x1) / 2, y0, z); mesh(new RoundedBoxGeometry(x1 - x0, .04, w, 2, .02).translate(0, 0, -s * w / 2), M.fairing, h); parent.add(h); gearDoors.push({ g: h, s, id }); return h; };
  const nd = node('gear-doors', n, [0, 0, 0]); for (const s of [1, -1]) { door(5.45, 6.35, s, -2.93, nd, 'open', .5); door(3.4, 5.4, s, -2.84, nd, 'wide', .5); }

  // main gear: six wheels each, folds inwards
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R', m = node('main-gear-' + S, plane, [0, -7.4, s * 4.5]), p = new THREE.Group(); p.position.set(36.95, -1.95, s * 5.3); m.add(p);
    const y = GROUND + .66 + 1.95, a = node('main-strut', p), lg = new THREE.Group(); lg.position.y = y; a.add(lg); put('leg', lg, s);
    const t = node('truck', p, [0, -1.3, 0]), tr = new THREE.Group(); tr.position.y = y; t.add(tr); put('truck', tr, s);
    const aft = new THREE.Group(); aft.position.x = 1.6; tr.add(aft);
    const wn = node('main-wheels', tr, [0, 0, 0]); for (const x of [-1.6, 0, 1.6]) { const h = x > 1 ? aft : wn, X = x > 1 ? 0 : x; wheel(h, 'wheel', X, 0, s * .65, s); wheel(h, 'wheelin', X, 0, s * -.65, s); }
    aft.userData.id = 'aft-axle';
    const dg = node('gear-doors', p), dd = new THREE.Group(); dd.position.y = y; dg.add(dd); put('door', dd, s);
    legs.push({ g: p, axis: V(1, 0, 0), up: s * 1.52, truck: tr, aft, s });
    const h = new THREE.Group(); h.position.set(37, -3.78, s * .12); mesh(new RoundedBoxGeometry(4.2, .05, 2.25, 2, .02).translate(0, 0, s * 1.2), M.fairing, h); m.add(h); h.userData.id = 'gear-doors'; gearDoors.push({ g: h, s, id: 'keel' });
  }
  // ram air turbine: drops from the body behind the right wing
  const r = node('rat', plane, [2, -8.2, -3.4]), rp = new THREE.Group(); rp.position.set(42.6, -2.35, -2.35); r.add(rp); mesh(rod([0, 0, 0], [0, -1.35, -.35], .06), M.gear, rp);
  const hub = new THREE.Group(); hub.position.set(-.1, -1.4, -.36); rp.add(hub); mesh(merge([new THREE.SphereGeometry(.13, 16, 12).scale(1.7, 1, 1), box(.03, 1.0, .12).rotateY(.5)]), M.orange, hub);
  rat.g = rp; rat.hub = hub;
}
export const rat = {};
export function driveGear(k, steer = 0) { // k: 1 down, 0 up
  const e = k * k * (3 - 2 * k);
  for (const l of legs) { l.g.quaternion.setFromAxisAngle(l.axis, l.up * (1 - e)); l.g.visible = k > .02; if (l.truck) { l.truck.rotation.z = -.16 * Math.sin(Math.PI * Math.min(1, (1 - k) * 2)); l.aft.rotation.y = steer * -.14; } else l.g.rotateY(steer * -1.05 * e); }
  const mid = Math.sin(Math.PI * k);
  for (const d of gearDoors) d.g.rotation.x = d.id === 'keel' ? -d.s * -1.35 * mid : -d.s * -1 * (d.id === 'open' ? Math.min(1, k * 5) : mid) * 1.45;
}
