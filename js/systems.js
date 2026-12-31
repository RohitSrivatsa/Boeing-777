import * as THREE from 'three';
import { V, lerp, tube, mesh, box } from './util.js';
import { wingAt, solid } from './wing.js';
import { ENG, BYPASS, CORE } from './engine.js';
import { skin, thetaAt } from './fuselage.js';

const EY = -2.65, L = 1, R = -1, both = f => [f(1), f(-1)].flat();
const w = (z, c, s) => { const p = wingAt(s)(z, c, true).lerp(wingAt(s)(z, c, false), .5); return [p.x, p.y, p.z]; };
// Main cable and pipe runs. ch: which channel feeds it.
const eng = (s, dx = 3.9, dy = .9) => [ENG.x + dx, EY + dy, s * 9.6];
const strut = s => [31, -1.15, s * 9.6];

export const SYSTEMS = {
  fuel: { name: 'Fuel', cam: [4, 34, 52, 35, -1, 0], color: '#f0a531', ch: { F: '#f0a531' },
    runs: [...both(s => [{ c: 'F', p: [w(20, .5, s), w(14, .5, s), w(9.6, .3, s), strut(s), eng(s)], r: .07 }, { c: 'F', p: [[33, -2.2, s * .8], w(5, .35, s), w(9.4, .22, s), strut(s)], r: .07 }, { c: 'F', p: [w(14, .56, s), w(20, .6, s), w(22.2, .66, s), w(22.38, 1, s)], r: .04 }]), { c: 'F', p: [w(9.6, .3, 1), [32, -2.1, 0], w(9.6, .3, -1)], r: .05 }, { c: 'F', p: [w(4, .6, 1), [44, -1.6, 1.6], [56, -.9, 1.1], [68.9, 1.3, .2]], r: .035 }],
    tanks: true,
    nodes: [['fuel-main', 'Main tank', w(18, .4, 1)], ['fuel-centre', 'Centre tank', [32, -1.9, 0]], ['fuel-pumps', 'Boost pumps', w(11.5, .5, 1)], ['fuel-crossfeed', 'Crossfeed valves', [32, -2.1, -2.6]], ['fuel-jettison', 'Jettison nozzle', w(22.38, .98, 1)], ['fuel-surge', 'Surge and vent tank', w(29, .4, -1)]] },
  hydraulics: { name: 'Hydraulics', cam: [2, 30, 58, 40, 0, 0], ch: { L: '#e5484d', C: '#3f8cff', R: '#35b56a' }, labels: { L: 'Left', C: 'Centre', R: 'Right' }, sources: true,
    runs: [
      { c: 'L', p: [eng(1, 3.9, -.8), eng(1, 5, .4), strut(1), w(6, .62, 1), [40, -2, 1.2]] }, { c: 'R', p: [eng(-1, 3.9, -.8), eng(-1, 5, .4), strut(-1), w(6, .62, -1), [40, -2, -1.2]] },
      { c: 'C', p: [[40, -2.4, 0], [40, -2, 0]], r: .08 }, { c: 'C', p: [[42.6, -2.35, -2.3], [41, -2.3, -1], [40, -2.2, 0]] },
      ...both(s => ['L', 'C', 'R'].map((c, i) => ({ c, p: [[40, -2, [1.2, 0, -1.2][i]], w(3.6, .69 + i * .012, s), w(9.7, .685 + i * .013, s), w(16, .68 + i * .014, s), w([25, 25.5, 21][i], .68 + i * .014, s)] }))),
      ...['L', 'C', 'R'].map((c, i) => ({ c, p: [[40, -2, [1.2, 0, -1.2][i]], [48, -1.5, [.9, 0, -.9][i]], [58, .2, [.7, 0, -.7][i]], [66, 1.5, [.4, 0, -.4][i]], [69.2, 3.4, [.1, 0, -.1][i]], [70.8, 7 + i, [.05, 0, -.05][i]]] })),
      ...both(s => [{ c: s > 0 ? 'L' : 'R', p: [[66, 1.5, s * .4], [67.8, 1.1, s * 1.4], [70.4, 1.5, s * 5]] }, { c: 'C', p: [[66, 1.5, 0], [67.4, 1.1, s * 1.4], [70.1, 1.5, s * 5.4]] }]),
      { c: 'C', p: [[40, -2, 0], [30, -2.9, .3], [18, -2.75, .3], [9, -2.7, .3], [5.9, -2.3, 0]] }, ...both(s => ({ c: 'C', p: [[40, -2, 0], [37.4, -2.1, s * 3], [37, -2.1, s * 5.2], [37, -4.4, s * 5.5]] }))],
    nodes: [['hyd-edp', 'Engine-driven pump', eng(1, 3.9, -.9)], ['hyd-centre', 'Centre system pumps', [40, -2.4, 0]], ['rat', 'Ram air turbine', [42.5, -2.9, -2.5]], ['hyd-pcu', 'Actuators', w(25, .7, 1)], ['hyd-gear', 'Landing gear supply', [37, -2.1, 5.2]], ['hyd-tail', 'Tail supply', [66, 1.5, 0]]] },
  electrics: { name: 'Electrics', cam: [-6, 26, 52, 33, 0, 0], ch: { L: '#ffd23c', R: '#58c7f3', A: '#c58cff', D: '#ff8a5c' }, labels: { L: 'Left main', R: 'Right main', A: 'APU', D: 'Flight control DC' }, sources: true,
    runs: [{ c: 'L', p: [eng(1, 4.2, -.9), eng(1, 5, .5), strut(1), w(5, .16, 1), [24, -2.4, 1.6], [14, -2.2, 1.6], [7.8, -1.8, 1.1]], r: .06 }, { c: 'R', p: [eng(-1, 4.2, -.9), eng(-1, 5, .5), strut(-1), w(5, .16, -1), [24, -2.4, -1.6], [14, -2.2, -1.6], [7.8, -1.8, -1.1]], r: .06 },
      { c: 'A', p: [[69.3, 1.3, -.2], [62, .2, .5], [52, -1.2, .5], [40, -1, .4], [24, -.95, .4], [12, -.95, .4], [7.8, -1.6, .2]], r: .06 }, { c: 'D', p: [[7.2, -1.5, .5], [5.6, -.2, .5], [4, .3, .2]] }, { c: 'D', p: [[7.4, -1.4, -.4], [20, -.8, -.6], [45, -.8, -.6], [60, .3, -.4], [68, 2.4, 0]] },
      { c: 'L', p: [[7.8, -1.6, 1.1], [9, 2.2, 1.5], [30, 2.3, 1.6], [57, 2.2, 1.4]], r: .035 }, { c: 'R', p: [[7.8, -1.6, -1.1], [9, 2.2, -1.5], [30, 2.3, -1.6], [57, 2.2, -1.4]], r: .035 }],
    nodes: [['elec-idg', 'Main and backup generators', eng(1, 4.2, -.9)], ['elec-bay', 'Main equipment centre', [7.4, -1.8, 1]], ['apu', 'APU generator', [69.3, 1.3, 0]], ['rat', 'Ram air turbine', [42.5, -2.9, -2.5]], ['elec-dc', 'Flight control power', [7, -1.4, .3]], ['elec-battery', 'Main battery', [6.3, -1.9, -1]]] },
  air: { name: 'Cabin air', cam: [2, 14, 56, 34, 0, 0], ch: { H: '#ff6a3d', K: '#53c9f5', X: '#c9d3d8' }, labels: { H: 'Hot bleed', K: 'Conditioned', X: 'Exhaust' },
    runs: [...both(s => [{ c: 'H', p: [eng(s, 4.3, .5), strut(s), w(8, .13, s), w(4, .14, s), [27, -2.8, s * 1.6], [26.2, -3, s * 1.2]], r: .11 }, { c: 'K', p: [[26, -2.9, s * 1.1], [24.4, -2, s * .6], [23.4, -1.1, s * 1.6], [23.2, .6, s * 2.85], [23.2, 2.1, s * 2.1], [23.2, 2.55, s * .7]], r: .1 }, { c: 'K', p: [[23.2, 2.5, s * .7], [16, 2.5, s * .7], [6.6, 2.3, s * .6]], r: .1 }, { c: 'K', p: [[23.2, 2.5, s * .7], [36, 2.5, s * .7], [57, 2.45, s * .6]], r: .1 },
      ...[11, 15, 28, 33, 38, 43, 48, 53].map(x => ({ c: 'K', p: [[x, 2.45, s * .7], [x, 1.9, s * 1.5], [x, .9, s * 1.9], [x, -.2, s * 2.5], [x, -.75, s * 2.7]], r: .035 }))]), { c: 'H', p: [[69.1, 1.8, .1], [62, 1.4, .8], [52, -1.4, .9], [40, -2.4, .9], [28, -2.9, .5]], r: .07 },
      { c: 'X', p: [[34, -1, 2.4], [48, -1.3, 2.3], [57, -1.2, 1.7], [59.6, -1.5, 1.4]], r: .08 }, { c: 'X', p: [[22, -1, 2.4], [14, -1.4, 2.4], [10.5, -2.2, 1.8]], r: .07 }],
    nodes: [['air-bleed', 'Engine bleed', eng(1, 4.3, .5)], ['air-packs', 'Air conditioning packs', [26.2, -3, 1.2]], ['air-mix', 'Risers and mixing', [23.3, 1, 2.8]], ['air-cabin', 'Cabin distribution', [40, 2.5, 0]], ['air-outflow', 'Aft outflow valve', [59.6, -1.5, 1.4]], ['apu', 'APU bleed', [69.1, 1.8, 0]]] },
  fbw: { name: 'Fly-by-wire', cam: [0, 32, 52, 38, 0, 0], ch: { P: '#ff5be0', A: '#58e08b' }, labels: { P: 'Pilot commands', A: 'Actuator signals' },
    runs: [...both(s => [{ c: 'P', p: [[3.4, .7, s * .86], [3.6, 0, s * .8], [5.4, -.8, s * .8], [7, -1.5, s * .9]] }, { c: 'A', p: [[7.4, -1.6, s * .9], [16, -.95, s * 1.4], [26, -1, s * 1.5], w(3.4, .64, s), w(10, .69, s), w(18, .69, s), w(25.4, .7, s)] }, { c: 'A', p: [w(18, .69, s), w(17, .6, s)] }, { c: 'A', p: [[7.4, -1.6, s * .7], [30, -.95, s * .4], [54, -.8, s * .4], [64, 1, s * .5], [67.8, 1.1, s * 1.5], [70.6, 1.5, s * 5.2]] }]), { c: 'A', p: [[64, 1, 0], [68.4, 2.8, 0], [70.3, 6, 0], [71.2, 9, 0]] }],
    nodes: [['yoke', 'Pilot controls', [3.4, .75, .86]], ['fbw-pfc', 'Primary flight computers', [7.1, -1.5, .9]], ['fbw-ace', 'Actuator control electronics', [7.5, -1.7, -.9]], ['fbw-bus', 'Data buses', [30, -.95, .4]], ['hyd-pcu', 'Power control units', w(25.4, .7, 1)], ['fbw-modes', 'Backup modes', [5.4, -.8, .8]]] },
  ice: { name: 'Ice and fire', cam: [-12, 18, 48, 30, -1, 0], ch: { H: '#ff6a3d', X: '#e5484d' }, labels: { H: 'Hot anti-ice air', X: 'Fire extinguishing' },
    runs: [...both(s => [{ c: 'H', p: [eng(s, 4.3, .5), strut(s), w(12, .06, s), w(16, .05, s), w(19.7, .05, s), w(22.8, .05, s)], r: .08 }, { c: 'H', p: [eng(s, 4.3, 1), eng(s, 2, 1.8), eng(s, .15, 1.68), ...[...Array(13)].map((_, i) => { const a = (i + 1) / 13 * Math.PI * 2; return [ENG.x + .12, EY + 1.68 * Math.cos(a), s * 9.7 + 1.68 * Math.sin(a)]; })], r: .05, t: .5 }, { c: 'X', p: [[22, -2.2, s * 2.3], w(4, .1, s), strut(s), eng(s, 3.4, .8)], r: .035 }]), { c: 'X', p: [[22, -2, 2.4], [16, -1, 1.2], [10, -1, 1.2]], r: .035 }, { c: 'X', p: [[22, -2, 2.4], [32, -1, 1.6], [44, -1, 1.2], [54, -1, 1.1]], r: .035 }],
    nodes: [['ice-wing', 'Heated slats', w(16.5, .03, 1)], ['ice-inlet', 'Heated inlet lip', [ENG.x, EY + 1.7, 9.7]], ['ice-bottles', 'Fire bottles', [22, -2.1, 2.3]], ['ice-cargo', 'Cargo fire protection', [47, -1, 1.2]], ['ice-engine', 'Engine fire handling', eng(1, 3.4, .8)], ['pitot', 'Heated probes', [2.6, -.4, 2]]] }
};

const flowMat = (color, len) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { c: { value: new THREE.Color(color) }, t: { value: 0 }, on: { value: 1 }, len: { value: len } },
  vertexShader: 'varying float u;varying vec3 n,v;void main(){u=uv.x;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
  fragmentShader: `varying float u;varying vec3 n,v;uniform vec3 c;uniform float t,on,len;void main(){float d=fract(u*len*.55-t*.9);float p=smoothstep(.0,.12,d)*smoothstep(.62,.4,d);float l=.55+.45*max(dot(n,v),0.);
  vec3 k=mix(vec3(.32),c,on);gl_FragColor=vec4(mix(k*.5*l,mix(k,vec3(1.),.35)*l*1.15,p*on),mix(.35,.95,on));
  #include <colorspace_fragment>
  }` });

export function buildSystems(plane) {
  const all = {}, g0 = new THREE.Group(); plane.add(g0);
  for (const id in SYSTEMS) {
    const S = SYSTEMS[id], g = new THREE.Group(); g.visible = false; g0.add(g); const mats = [];
    for (const r of S.runs) { const geo = tube(r.p, (r.r || .05) * 1.9, r.p.length * 14, 10, r.t || .25), m = flowMat(S.ch[r.c], geo.parameters.path.getLength()); m.userData.c = r.c; mats.push(m); const q = mesh(geo, m, g, { shadow: false }); q.renderOrder = 5; q.raycast = () => {}; }
    if (S.tanks) { // translucent volumes that empty in the real order
      const tm = o => new THREE.MeshStandardMaterial({ color: 0xf0a531, transparent: true, opacity: o, depthWrite: false, roughness: .3, emissive: 0x8a4a00, emissiveIntensity: .5, side: 2 });
      const T = S.meshes = { main: [], centre: [] }; for (const s of [1, -1]) { T.main.push(mesh(solid(wingAt(s), 9.2, 28.2, .14, .64, { nz: 20, nc: 8, flip: s > 0 }), tm(.5), g, { shadow: false })); T.centre.push(mesh(solid(wingAt(s), 2.7, 9.1, .14, .64, { nz: 8, nc: 8, flip: s > 0 }), tm(.5), g, { shadow: false })); } T.centre.push(mesh(box(6.9, 1.5, 5.3, 31.2, -1.98, 0), tm(.5), g, { shadow: false }));
      for (const k of ['main', 'centre']) for (const m of T[k]) { m.renderOrder = 4; m.raycast = () => {}; }
    }
    all[id] = { g, mats };
  }
  return { all, show(id) { for (const k in all) all[k].g.visible = k === id; },
    power(id, on) { for (const m of all[id].mats) m.uniforms.on.value = on[m.userData.c] === false ? 0 : 1; },
    fuel(f) { // 0-1 of full: the centre tank empties first
      const cap = [103, 78], tot = f * 181, main = Math.min(1, tot / cap[1]), cen = Math.max(0, (tot - cap[1]) / cap[0]); const T = SYSTEMS.fuel.meshes; T.main.forEach(m => m.material.opacity = .08 + .62 * main); T.centre.forEach(m => m.material.opacity = .05 + .65 * cen); return { main, cen }; },
    tick(t) { for (const k in all) if (all[k].g.visible) for (const m of all[k].mats) m.uniforms.t.value = t; } };
}

// Failure logic, simplified: which channels stay alive for a given set of sources
export function availability({ engL, engR, apu, rat }) {
  const ac = engL || engR || apu, bleed = engL || engR || apu;
  return { hydraulics: { L: engL || ac, R: engR || ac, C: ac || bleed || rat }, electrics: { L: ac, R: ac, A: apu, D: true }, ac };
}

// Air through one engine: blue bypass stream, core stream heating up
export function buildAirflow(engineOrigin) {
  const N = 3200, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), P = [];
  for (let i = 0; i < N; i++) P.push({ core: i % 3 === 0, x: lerp(-3, 12, Math.random()), k: Math.random(), a: Math.random() * 6.283 });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size: .075, vertexColors: true, transparent: true, opacity: .85, depthWrite: false, depthTest: false, blending: THREE.NormalBlending, toneMapped: false })); m.frustumCulled = false; m.visible = false; m.raycast = () => {}; engineOrigin.add(m);
  const a = new THREE.Color('#2f9bff'), b = new THREE.Color('#ff5a1f'), h = new THREE.Color('#fff1a8'), q = new THREE.Color();
  return { points: m, tick(dt, thr) {
    for (let i = 0; i < N; i++) { const p = P[i]; let [r0, r1, T] = (p.core ? CORE : BYPASS)(p.x); p.x += dt * (1.2 + thr * 5) * (p.x > 5.7 ? 1.8 : 1) * (p.core && p.x > 6.4 ? 1.4 : 1); if (p.x > 12) p.x = -3; if (p.x > 2 && p.x < 3) p.a += dt * thr * 2; const r = lerp(r0, r1, Math.sqrt(p.k)); pos[i * 3] = p.x; pos[i * 3 + 1] = r * Math.cos(p.a); pos[i * 3 + 2] = r * Math.sin(p.a);
      T < .5 ? q.lerpColors(a, b, T * 2) : q.lerpColors(b, h, T * 2 - 1); col[i * 3] = q.r; col[i * 3 + 1] = q.g; col[i * 3 + 2] = q.b; }
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; } };
}
