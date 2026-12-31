import * as THREE from 'three';
import { V, canvas, texture, rng, merge } from './util.js';
import { GROUND } from './fuselage.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { buildLand, noiseTexture } from './land.js';

// ground: 1 airport, 0 in flight, 2 studio. E: sunlight above the air. key: which cloud pictures suit this sun
export const SCENES = {
  day: { name: 'Day', sun: [-.62, .56, .6], E: 5.2, key: 'day', ground: 1, exp: .92 },
  dusk: { name: 'Golden hour', sun: [-.74, .078, .66], E: 10, key: 'dusk', ground: 1, exp: 1 },
  night: { name: 'Night', sun: [-.4, .55, .5], E: .14, key: 'day', ground: 1, exp: 1.15, night: 1 },
  studio: { name: 'Studio', sun: [-.4, .8, .5], E: 4, key: 'day', ground: 2, exp: .8 },
  cruise: { name: 'Day', sun: [-.42, .56, .7], E: 5, key: 'day', ground: 0, exp: .9 },
  skydusk: { name: 'Golden hour', sun: [-.74, .07, .66], E: 9.5, key: 'dusk', ground: 0, exp: 1 },
  skynight: { name: 'Night', sun: [-.4, .55, .5], E: .55, key: 'day', ground: 0, exp: 1.6, night: 1 }
};
// the same time of day on the other side of the Ground / Sky switch
export const TWIN = { day: 'cruise', dusk: 'skydusk', night: 'skynight', studio: 'cruise', cruise: 'day', skydusk: 'dusk', skynight: 'night' };

export async function buildEnv(scene, renderer) {
  const noise = noiseTexture(), land = await buildLand(renderer, noise), r = rng(11);
  // break up a repeating surface with slow, world-sized variation
  const macro = (m, a = 1, wet = 0) => { m.onBeforeCompile = s => { s.uniforms.mN = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 mW;').replace('#include <fog_vertex>', 'mW=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <fog_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 mW;uniform sampler2D mN;').replace('#include <map_fragment>', `#include <map_fragment>
    float mA=texture2D(mN,mW.xz/210.).b,mB=texture2D(mN,mW.xz/37.).b,mC=texture2D(mN,mW.xz/3.1).a;diffuseColor.rgb*=1.+${a.toFixed(2)}*((mA-.5)*.75+(mB-.5)*.6+(mC-.5)*.35);`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor-(mB-.42)*${wet.toFixed(2)}+(mC-.5)*.25,.2,1.);`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(viewMatrix*vec4(texture2D(mN,mW.xz/1.7).r-.502,0.,texture2D(mN,mW.xz/1.7).g-.502,0.)).xyz*.35*smoothstep(90.,10.,length(vViewPosition)));'); }; return m; };

  // concrete apron: slabs with sealed joints, spalls and oil, 40 m to a repeat
  const slab = canvas(2048, 2048, (c, w) => {
    const n = 5, q = w / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const g = 168 + r() * 6; c.fillStyle = `rgb(${g},${g - 2},${g - 8})`; c.fillRect(x * q, y * q, q, q); for (let k = 0; k < 90; k++) { c.fillStyle = `rgba(60,56,48,${.015 + r() * .02})`; const yy = y * q + r() * q; c.fillRect(x * q, yy, q, 1 + r() * 2); } }
    for (let i = 0; i < 60000; i++) { c.fillStyle = r() > .5 ? 'rgba(255,255,255,.09)' : 'rgba(30,28,24,.12)'; const s = .6 + r() * 2.2; c.fillRect(r() * w, r() * w, s, s); }
    for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * w, R = 6 + r() ** 3 * 90, g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(40,37,32,${.12 + r() * .16})`); g.addColorStop(.6, 'rgba(45,42,36,.07)'); g.addColorStop(1, 'rgba(50,46,40,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
    c.strokeStyle = 'rgba(38,36,33,.85)'; c.lineWidth = 2.2; for (let i = 0; i <= n; i++) { c.beginPath(); c.moveTo(i * q, 0); c.lineTo(i * q, w); c.moveTo(0, i * q); c.lineTo(w, i * q); c.stroke(); }
    c.strokeStyle = 'rgba(30,28,25,.35)'; c.lineWidth = 1; for (let i = 0; i < 9; i++) { let x = r() * w, y = r() * w; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 14; k++) c.lineTo(x += (r() - .5) * 60, y += (r() - .3) * 40); c.stroke(); }
  });
  const base = new THREE.Group(); scene.add(base);
  const tarmac = (x0, x1, z0, z1, m, y = 0, rep = 40) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, GROUND + y, (z0 + z1) / 2), p = g.attributes.position, t = g.attributes.uv; for (let i = 0; i < 4; i++) t.setXY(i, p.getX(i) / rep, p.getZ(i) / rep); const q = new THREE.Mesh(g, m); q.receiveShadow = true; base.add(q); return q; };
  const st = texture(slab, { repeat: [1, 1] }), gm = macro(new THREE.MeshStandardMaterial({ map: st, roughness: .86, color: 0xd4d5d6 }), .65, .3);
  const tar = texture(canvas(1024, 1024, (c, w) => { c.fillStyle = '#86868a'; c.fillRect(0, 0, w, w); for (let i = 0; i < 90000; i++) { const g = 90 + r() * 110; c.fillStyle = `rgba(${g},${g},${g},.35)`; c.fillRect(r() * w, r() * w, 1.6, 1.6); } }), { repeat: [1, 1] }), am = macro(new THREE.MeshStandardMaterial({ map: tar, roughness: .92, color: 0x6e6f72 }), 1.1, .25);
  tarmac(-440, 500, -290, 118, gm); tarmac(-1500, 1500, 176, 206, am, -.02, 9); tarmac(-1650, 1650, 330, 390, am, .0, 9); for (const x of [-330, 36, 400]) tarmac(x - 13, x + 13, 100, 345, am, -.04, 9);
  const plain = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshStandardMaterial({ color: 0xaab2b6, roughness: .55 })); plain.rotation.x = -Math.PI / 2; plain.position.set(36, GROUND, 0); plain.receiveShadow = true; scene.add(plain);
  const pm0 = (color, o) => new THREE.MeshStandardMaterial({ color, roughness: .75, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...o }), ym = macro(pm0(0xd9a31f), .9), wm = macro(pm0(0xa92c23), .9), white2 = macro(pm0(0xe4e4df), .9), blackp = pm0(0x1c1c1c);
  const strip = (w, d, x, z, m, ry = 0) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); q.rotation.set(-Math.PI / 2, 0, ry); q.position.set(x, GROUND + .012, z); q.receiveShadow = true; base.add(q); };
  strip(430, .3, 178, 0, ym); strip(430.4, .62, 178, 0, blackp); base.children.at(-1).position.y -= .004; strip(2.4, .3, 5.9, 0, ym, Math.PI / 2);
  for (const s of [1, -1]) { strip(98, .18, 36, s * 38, wm); strip(98, .1, 36, s * 38.3, white2); strip(.18, 76, s > 0 ? 85 : -13, 0, wm); }
  strip(3000, .3, 0, 191, ym); strip(3300, .9, 0, 334, white2); strip(3300, .9, 0, 386, white2); for (let x = -1500; x < 1500; x += 60) strip(30, .9, x, 360, white2); for (const s of [1, -1]) for (let i = -6; i <= 6; i++) if (i) strip(30, 1.8, s * 1600, 360 + i * 3.6, white2);
  for (const x of [-330, 36, 400]) strip(.3, 240, x, 220, ym);
  const rub = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: .32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: texture(canvas(512, 64, (c, w, h) => { for (let i = 0; i < 260; i++) { const y = h / 2 + (r() + r() + r() - 1.5) * 34, x = r() * w * .6, g = c.createLinearGradient(x, 0, x + 160, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.3, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x, y, 160, 1.5); } })) });
  for (const s of [1, -1]) strip(700, 16, s * 1050, 360, rub);

  const far = new THREE.Group(), gse = new THREE.Group(), std = (color, roughness = .7, metalness = 0, o) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const add = (geo, m, g, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(geo, m); b.position.set(x, GROUND + y, z); b.castShadow = g === gse; b.receiveShadow = true; g.add(b); return b; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), white = std(0xe9ecee, .5), dark = std(0x23282c, .6), roof = std(0xd5dade, .45, .3), concrete = std(0x9ba1a4, .9);
  // curtain wall: four floors of tinted glass. By night you see the rooms behind it
  const facade = lit => texture(canvas(4096, 512, (c, w, h) => { const n = 110, f = h / 4; for (let y = 0; y < 4; y++) { if (lit) { c.fillStyle = y % 2 ? '#8d7350' : '#a98a5e'; c.fillRect(0, y * f, w, f); c.fillStyle = '#fff3d8'; for (let x = 0; x < 64; x++) c.fillRect(x * 64 + 8, y * f + 12, 44, 5); c.fillStyle = '#2a2118'; for (let x = 0; x < w; x += 20 + r() * 90) c.fillRect(x, (y + 1) * f - 22 - r() * 30, 8 + r() * 40, 60); for (let x = 0; x < n; x++) if (r() > .72) { c.fillStyle = 'rgba(12,12,16,.75)'; c.fillRect(x * w / n, y * f, w / n * (1 + (r() * 4 | 0)), f); } } else for (let x = 0; x < n; x++) { const g = 26 + r() * 9; c.fillStyle = `rgb(${g},${g + 9},${g + 16})`; c.fillRect(x * w / n, y * f, w / n, f); } }
    c.fillStyle = lit ? '#050505' : '#aeb6bb'; for (let x = 0; x < n; x++) c.fillRect(x * w / n, 0, 3, h); for (let y = 0; y < 4; y++) { c.fillRect(0, y * f, w, 9); c.fillRect(0, (y + .72) * f, w, 3); } }), { repeat: [1, 1] });
  const glass = std(0xffffff, .06, .55, { map: facade(false), emissive: 0xffffff, emissiveMap: facade(true), emissiveIntensity: 0 });
  add(B(330, 15, 34), [concrete, concrete, roof, concrete, glass, concrete], far, 40, 11.5, -165); add(B(330, 4, 33), concrete, far, 40, 2, -165);
  add(B(342, 1.2, 46), roof, far, 40, 19.8, -162).rotation.x = .07; add(B(90, 9, 26), [concrete, concrete, roof, concrete, glass, concrete], far, 40, 24, -172); add(B(98, 1, 36), roof, far, 40, 29.2, -170).rotation.x = .07;
  for (const x of [-95, -35, 100, 160]) { add(B(4, 4, 38), white, far, x, 6.4, -130); add(B(5.5, 5, 6), roof, far, x, 6.6, -110); add(new THREE.CylinderGeometry(.6, .6, 4.4, 12), concrete, far, x, 2.2, -112); add(B(4.6, .9, 1.4), dark, far, x, .5, -112); }
  add(new THREE.CylinderGeometry(3.2, 5, 58, 24), white, far, 190, 29, -260); add(new THREE.CylinderGeometry(9, 5.5, 5, 24), white, far, 190, 59, -260); add(new THREE.CylinderGeometry(9.6, 8.4, 5, 24), glass, far, 190, 64, -260); add(new THREE.CylinderGeometry(9.9, 9.9, .8, 24), roof, far, 190, 67, -260);
  for (const [x, z, w, d] of [[-330, -210, 150, 90], [390, -190, 130, 90]]) { add(B(w, 24, d), white, far, x, 12, z); add(B(w * .8, 18, .6), std(0x7d8f9c, .5, .3), far, x, 9, z + d / 2 + .2); add(new THREE.CylinderGeometry(w * .72, w * .72, d, 48, 1, false, -.77, 1.54).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), roof, far, x, 24 - w * .52, z).rotation.z = 0; }
  // conifers in stands around the field
  const cone = [[0, 1, .42], [.24, .8, .33], [.48, .6, .24]].map(([y, h, R]) => { const g = new THREE.ConeGeometry(R, h * .72, 9, 2, true).translate(0, y + h * .36 + .06, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (.78 + r() * .5), p.getY(i) + (r() - .5) * .07, p.getZ(i) * (.78 + r() * .5)); g.computeVertexNormals(); return g; });
  const stands = Array.from({ length: 46 }, () => { const a = r() * Math.PI, R = 640 + r() * 900; return [36 + Math.cos(a) * R * 1.25, -Math.sin(a) * R - 60 + (Math.abs(Math.cos(a)) > .8 ? 60 : 0), 30 + r() * 95]; }), NT = 3400;
  const tm = new THREE.InstancedMesh(merge(cone), new THREE.MeshStandardMaterial({ color: 0x2f4526, roughness: 1, side: THREE.DoubleSide }), NT), tq = new THREE.Matrix4(), e = new THREE.Euler(), qq = new THREE.Quaternion();
  for (let i = 0; i < NT; i++) { const [x, z, R] = stands[i % stands.length], a = r() * 6.283, d = Math.sqrt(r()) * R, h = 8 + r() * 11; tq.compose(V(x + Math.cos(a) * d * 1.7, GROUND - .6, z + Math.sin(a) * d), qq.setFromEuler(e.set(0, r() * 6, 0)), V(h * .72, h * .8, h * .72)); tm.setMatrixAt(i, tq); tm.setColorAt(i, new THREE.Color().setHSL(.2 + r() * .09, .25 + r() * .2, .55 + r() * .35)); } tm.computeBoundingSphere(); far.add(tm);
  for (const [x, z] of [[-60, -96], [10, -96], [66, -96], [130, -96]]) { add(new THREE.CylinderGeometry(.22, .4, 26, 12), concrete, far, x, 13, z); add(B(5, .8, .8), dark, far, x, 26, z); }
  // ground vehicles on the right-hand side, cones around the edges
  const R = (w, h, d, q = .08) => new RoundedBoxGeometry(w, h, d, 3, Math.min(q, w / 2.1, h / 2.1, d / 2.1)), coat = (color, o) => new THREE.MeshPhysicalMaterial({ color, roughness: .35, clearcoat: .8, clearcoatRoughness: .15, ...o });
  const yellow = coat(0xe0a012), blue = coat(0x174f82), van = coat(0xe8eaec), tyre = std(0x141516, .92), silver = std(0xb9bfc4, .38, .75), pane = std(0x0b1014, .05, .3), rail = std(0x9fa5a9, .4, .7), amber = std(0xffa21a, .3, 0, { emissive: 0xff8a00, emissiveIntensity: .8 }), white0 = std(0xffffff, .3, 0, { emissive: 0xffffff, emissiveIntensity: .25 });
  const wheels = (x, z, l, w, q = .45) => { for (const a of [-1, 1]) for (const b of [-1, 1]) { const X = x + a * l / 2, Z = z + b * w / 2; add(new THREE.TorusGeometry(q * .7, q * .3, 12, 28).scale(1, 1, 1.15), tyre, gse, X, q, Z); add(new THREE.CylinderGeometry(q * .55, q * .5, q * .55, 20).rotateX(Math.PI / 2), silver, gse, X, q, Z); } };
  const rails = (x, y, z, l, w) => { for (const s of [-1, 1]) { for (const k of [.5, 1]) add(B(l, .04, .04), rail, gse, x, y + k, z + s * w / 2); for (let i = 0; i <= 4; i++) add(B(.04, 1, .04), rail, gse, x - l / 2 + l * i / 4, y + .5, z + s * w / 2); } };
  // towbarless-size tug with its towbar
  add(R(6.6, .75, 2.7, .2), yellow, gse, -5.5, .95, 0); add(R(6.5, .32, 2.75, .1), dark, gse, -5.5, .5, 0); add(R(2.6, .34, 2.4, .12), yellow, gse, -7.2, 1.45, 0); add(R(1.75, 1.15, 2.2, .18), pane, gse, -4.3, 1.9, 0); add(R(1.85, .14, 2.3, .06), yellow, gse, -4.3, 2.52, 0); for (const a of [-1, 1]) for (const b of [-1, 1]) add(B(.08, 1.1, .08), yellow, gse, -4.3 + a * .84, 1.9, b * 1.06); add(new THREE.CylinderGeometry(.1, .12, .18, 16), amber, gse, -4.3, 2.7, 0); for (const b of [-1, 1]) { add(R(.08, .2, .34, .04), white0, gse, -8.82, 1.05, b * .95); add(R(.08, .2, .3, .04), white0, gse, -2.2, 1.05, b * .95); } for (let i = 0; i < 5; i++) add(B(.05, .3, 1.5), dark, gse, -8.4 + i * .12, 1.5, 0); wheels(-5.5, 0, 4.2, 2.45, .62);
  add(new THREE.CylinderGeometry(.075, .075, 6.4, 16).rotateZ(Math.PI / 2), yellow, gse, 1.2, .5, 0); add(R(.5, .22, .7, .06), dark, gse, 4.5, .5, 0); add(R(.4, .18, .3, .05), dark, gse, -1.9, .55, 0); for (const b of [-1, 1]) add(new THREE.TorusGeometry(.16, .07, 10, 20), tyre, gse, 1.6, .24, b * .28);
  // two container loaders on scissor lifts
  for (const x of [15.6, 51.6]) { add(R(5, .34, 3.1, .06), van, gse, x, 2.72, -7.4); add(B(4.8, .05, 2.6), silver, gse, x, 2.91, -7.4); for (let i = 0; i < 16; i++) add(new THREE.CylinderGeometry(.06, .06, 2.5, 8).rotateX(Math.PI / 2), rail, gse, x - 2.2 + i * .29, 2.95, -7.4); add(R(5.2, .5, 2.8, .08), blue, gse, x, .85, -7.4);
    for (const q of [-1, 1]) for (const z of [-1.15, 1.15]) add(B(4.3, .16, .1), silver, gse, x, 1.8, -7.4 + z + q * .06).rotation.z = q * .4; wheels(x, -7.4, 3.9, 2.5, .36); add(R(1.3, 1.55, 1.3, .12), blue, gse, x - 3.2, 3.55, -8.2); add(R(1.32, .72, 1.1, .08), pane, gse, x - 3.24, 3.75, -8.2); rails(x, 2.9, -7.4, 4.9, 3.1); }
  // a tractor pulling container dollies
  for (let i = 0; i < 4; i++) { const x = 19 + i * 3.6; add(R(3.1, .16, 1.9, .04), dark, gse, x, .52, -14); add(B(.9, .08, .08), dark, gse, x + 1.9, .5, -14); add(R(2.05, 1.6, 1.5, .05), silver, gse, x, 1.42, -14); for (const s of [-1, 1]) { add(B(.03, 1.45, .03), rail, gse, x, 1.42, -14 + s * .77); add(B(1.95, .05, .03), rail, gse, x, 1.42, -14 + s * .77); } wheels(x, -14, 2.1, 1.6, .24); }
  add(R(2.7, .62, 1.5, .14), blue, gse, 33.8, .85, -14); add(R(1, .85, 1.3, .12), pane, gse, 33.5, 1.55, -14); add(R(1.1, .1, 1.4, .04), van, gse, 33.5, 2.02, -14); add(new THREE.CylinderGeometry(.07, .08, .14, 12), amber, gse, 33.5, 2.14, -14); wheels(33.8, -14, 1.7, 1.35, .34);
  // catering truck
  add(R(6.2, 2.5, 2.5, .08), van, gse, 60.6, 2.75, -9.5); add(R(8.6, .3, 2.3, .05), dark, gse, 59.2, 1, -9.5); add(R(1.9, 1.75, 2.35, .25), blue, gse, 55.6, 1.95, -9.5); add(R(1.2, .75, 2.4, .12), pane, gse, 55.2, 2.35, -9.5); for (const s of [-1, 1]) add(R(.06, .2, .34, .03), white0, gse, 54.63, 1.4, -9.5 + s * .8); add(B(.02, 2.1, 2.2), rail, gse, 63.72, 2.75, -9.5); for (let i = 0; i < 9; i++) add(B(.04, 2.3, .03), silver, gse, 57.9 + i * .68, 2.75, -8.24); wheels(58.9, -9.5, 5.6, 2.2, .5);
  const pylon = new THREE.ConeGeometry(.2, .75, 16), co = std(0xf0601e, .6); for (const [x, z] of [[-1.5, 2.6], [-1.5, -2.6], [21, 9.7], [21, -9.7], [48, 33.6], [48, -33.6], [76, 1.5], [76, -1.5]]) { add(pylon, co, gse, x, .4, z); add(B(.5, .05, .5), dark, gse, x, .03, z); }
  scene.add(far, gse);

  const sun = new THREE.DirectionalLight(0xffffff, 1), probe = new THREE.DirectionalLight(0xffffff, 1), ph = matchMedia('(max-width:800px)').matches;
  for (const [l, q] of [[sun, ph ? 2048 : 4096], [probe, ph ? 1024 : 2048]]) { l.castShadow = true; l.shadow.mapSize.set(q, q); Object.assign(l.shadow.camera, { left: -62, right: 62, top: 50, bottom: -50, near: 10, far: 330 }); l.target.position.set(38, 0, 0); scene.add(l, l.target); }
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .06; sun.shadow.radius = 1.6; probe.shadow.bias = -.0006; probe.shadow.normalBias = .1; probe.shadow.autoUpdate = false; probe.position.set(38, 150, 0); probe.color.setRGB(1, 0, 0);
  const flood = [[-14, 24, 34], [84, 24, 34], [36, 26, -44]].map(p => { const l = new THREE.SpotLight(0xffe3bd, 0, 170, .75, .7, 1.1); l.position.set(...p); l.target.position.set(36, 0, 0); scene.add(l, l.target); return l; });

  // what the paint reflects: sky, coast and apron, captured from the aircraft
  const pm = new THREE.PMREMGenerator(renderer), pad = new THREE.Mesh(new THREE.CircleGeometry(420, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()); pad.position.set(36, GROUND + .1, 0); let rt;
  const api = { sun, probe, gse, far: land.far, key: 'day', land, set(k) {
    const s = SCENES[k]; api.key = k; const L = land.set(s, s.E, s.night ? .035 : 1);
    sun.position.copy(land.u.sun.value).multiplyScalar(160).add(sun.target.position); const I = Math.max(L.sun.x, L.sun.y, L.sun.z); sun.color.setRGB(L.sun.x / I, L.sun.y / I, L.sun.z / I); sun.intensity = s.ground === 2 ? 3 : I;
    const g1 = s.ground === 1; base.visible = far.visible = gse.visible = g1; glass.emissiveIntensity = s.night ? 1.1 : s.key === 'dusk' ? .35 : 0; plain.visible = s.ground === 2; flood.forEach(l => l.intensity = s.night && g1 ? 420 : 0);
    const dn = Math.max(0, land.u.sun.value.y); pad.material.color.setRGB(...['x', 'y', 'z'].map((a, i) => [.36, .35, .33][i] * (L.sun[a] * dn + L.amb[a]) / Math.PI)); if (s.night && g1) pad.material.color.setRGB(.16, .12, .08); if (s.ground === 2) pad.material.color.setRGB(.5, .52, .53); pad.visible = !!s.ground;
    land.u.disc.value = 0; land.far.add(pad); land.tick(0, 0); const cam = V(36, 2, 0); land.sort(cam); rt?.dispose(); rt = pm.fromScene(land.far, 0, 5, 200000, { position: cam, size: 256 }); pad.removeFromParent(); land.u.disc.value = 1; scene.environment = rt.texture; scene.environmentIntensity = s.ground === 2 ? .8 : 1;
    api.exp = s.exp; api.changed?.(); const pic = land.pictures(s.key, !s.ground); if (api.pic !== s.key + !s.ground) pic.then(show => { if (api.key !== k) return; show(); api.pic = s.key + !s.ground; api.set(k); }).catch(() => {});
  }, tick(t, dt) { land.tick(t, dt); }, sort: land.sort };
  return api;
}
