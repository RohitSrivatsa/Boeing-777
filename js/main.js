import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { V, lerp, clamp, ease, nodes, mesh } from './util.js';
import { M, SKIN, CUT, ENGCUT } from './materials.js';
import { buildFuselage, paint, LIVERIES } from './fuselage.js';
import { buildWings, driveSurfaces } from './wing.js';
import { buildEngine, spin, internals, ENG } from './engine.js';
import { buildGear, driveGear, rat, wheels } from './gear.js';
import { buildCockpit } from './cockpit.js';
import { buildSystems, buildAirflow, availability, SYSTEMS } from './systems.js';
import { buildEnv, SCENES, TWIN } from './env.js';
import { buildRender } from './render.js';
import { info, PARTS, GROUPS, OVERVIEW, TOUR } from './content.js';

const $ = s => document.querySelector(s), stage = $('#stage'), panel = $('#panel'), dock = $('#dock');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, small = matchMedia('(max-width:820px)').matches;
const step = (n, t) => { $('#bar').value = n; $('#load p').textContent = t; return new Promise(r => setTimeout(r, 20)); };

// ---------- state ----------
const REST = { e: 0, fx: 0, focus: null, view: 'solid', labels: false, flap: 0, roll: 0, pitch: 0, yaw: 0, brake: 0, gear: 1, thr: 0, rev: 0, engine: false, sys: null, deck: false, rat: false, demo: false };
const st = { mode: 'explore', scene: 'day', paint: 'house', lights: false, tour: 0, fuel: 1, src: { engL: true, engR: true, apu: false }, sel: null, isolate: false, ...REST };
const now = { e: 0, fx: 0, flap: 0, roll: 0, pitch: 0, yaw: 0, brake: 0, gear: 1, thr: 0, rev: 0, rat: 0, eng: 0 }; // eased copies

// ---------- renderer ----------
const canvas = $('#view');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch { $('#load p').textContent = 'This browser cannot show 3D graphics. Turn on hardware acceleration in its settings, or try another browser.'; $('#bar').remove(); throw new Error('No WebGL'); }
let dpr = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.localClippingEnabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, .25, 9000), plane = new THREE.Group(); scene.add(plane);
camera.position.set(-31, -.3, 46);
const orbit = new OrbitControls(camera, canvas); orbit.enableDamping = true; orbit.dampingFactor = .08; orbit.target.set(26.5, .4, 0); orbit.minDistance = 1; orbit.maxDistance = 330; orbit.zoomToCursor = true;

await step(10, 'Loading the coast');
const env = await buildEnv(scene, renderer), film = buildRender(renderer, scene, camera, env); env.changed = () => { film.exposure(env.exp); film.reset(); };
await step(24, 'Painting the fuselage');
await Promise.race([Promise.all(['600 100px Jost', '20px B612'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]).catch(() => {});
paint(st.paint);
await step(35, 'Joining the body sections'); const F = buildFuselage(plane);
await step(55, 'Fitting the wings'); buildWings(plane);
await step(68, 'Hanging the engines'); const engines = [buildEngine(plane, 1), buildEngine(plane, -1)]; buildGear(plane);
await step(82, 'Wiring the flight deck'); const deck = buildCockpit(F.s41.g); const sys = buildSystems(plane), flow = buildAirflow(engines[0].userData.origin);
await step(92, 'Setting the lights');

// exterior lights
const glow = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.18, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const lamps = [];
const lamp = (host, x, y, z, color, size, kind) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.position.set(x, y, z); s.scale.setScalar(size); s.raycast = () => {}; s.visible = false; nodes.get(host)[0].add(s); lamps.push({ s, kind }); };
lamp('wing-L', 46.4, 1.9, 31.6, 0xff2a1a, 2.2, 'on'); lamp('wing-R', 46.4, 1.9, -31.6, 0x22ff55, 2.2, 'on'); lamp('s48', 73.3, 1.9, 0, 0xffffff, 1.8, 'on');
lamp('wing-L', 48.6, 2.05, 32.2, 0xffffff, 5, 'strobe'); lamp('wing-R', 48.6, 2.05, -32.2, 0xffffff, 5, 'strobe'); lamp('s44', 30, 3.22, 0, 0xff3322, 3, 'beacon'); lamp('fairing', 34, -4, 0, 0xff3322, 3, 'beacon');
lamp('nose-gear', 5.6, -3, .11, 0xfff3d6, 1.3, 'gear'); lamp('nose-gear', 5.6, -3, -.11, 0xfff3d6, 1.3, 'gear'); lamp('wing-L', 25.8, -1.9, 3, 0xfff3d6, 1.5, 'on'); lamp('wing-R', 25.8, -1.9, -3, 0xfff3d6, 1.5, 'on');

// ---------- part lookup ----------
const level1 = o => { while (o && o.userData.level !== 1) o = o.parent; return o; };
const shown = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
function resolve(obj) { // mesh -> nearest named part
  let o = obj; while (o && !o.userData.id) o = o.parent; if (!o) return null;
  if (['crown', 'belly', 'frames', 'lining'].includes(o.userData.id) && now.e < .55 && !(st.focus && level1(o).userData.id === st.focus && now.fx > .3)) o = level1(o);
  if (!info(o.userData.id)) o = level1(o); return o;
}
const pickList = () => { const l = []; plane.traverseVisible(o => { if (o.isMesh && !o.userData.hl) l.push(o); }); return l; };
const ray = new THREE.Raycaster();
const planeCut = new THREE.Plane(V(0, 0, -1), 0), planeEng = new THREE.Plane(V(0, 0, -1), ENG.z);
function pick(x, y) {
  const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), camera);
  const hits = ray.intersectObjects(pickList(), false).filter(h => !(h.object.material.clippingPlanes || []).some(p => p.distanceToPoint(h.point) < 0));
  const skinNames = st.view === 'xray' || st.sys ? SKIN : [];
  const h = hits.find(h => !skinNames.includes(h.object.material.name)) || hits[0]; return h ? resolve(h.object) : null;
}

// Every object for a part, including ones inside another part (screens, elevators, the steering axle)
function find(id) {
  const l = []; const walk = o => { if ((o.userData.id === id || o.userData.id === id + '-L') && hasMesh(o)) l.push(o); else o.children.forEach(walk); }; walk(plane); return l;
}
const hasMesh = o => { let y = false; o.traverse(m => { y ||= m.isMesh; }); return y; };
// Put every piece where a given explode setting says it should be
function place(e, fxv) {
  const e1 = ease(e / .55), e2 = ease((e - .45) / .55), fx = ease(fxv);
  for (const o of allNodes) { const u = o.userData, f = u.level === 1 ? e1 : Math.max(e2, st.focus === level1(o).userData.id ? fx : 0); o.position.copy(u.base).addScaledVector(u.ex, u.level === 1 ? f : f * (e > .45 ? .8 : 1)); }
  plane.position.y = 13 * e1 + (/^s4/.test(st.focus || '') ? 6 * fx : 0);
}
const allNodes = [...nodes.values()].flat();

// ---------- highlight ----------
const hlMat = new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
let hl = [];
function highlight(objs) {
  hl.forEach(m => m.removeFromParent()); hl = [];
  for (const o of objs) o.traverse(m => { if (!m.isMesh || m.userData.hl) return; const c = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, hlMat, m.count) : new THREE.Mesh(m.geometry, hlMat); if (m.isInstancedMesh) c.instanceMatrix = m.instanceMatrix; c.userData.hl = true; c.raycast = () => {}; c.renderOrder = 6; hl.push(c); c.userData.host = m; });
  hl.forEach(c => c.userData.host.add(c)); hlAt = performance.now();
}
let hlAt = 0;

// ---------- camera ----------
let fly = null;
function flyTo(pos, target, ms = 1500, fov = 32) {
  pos = Array.isArray(pos) ? V(...pos) : pos; target = Array.isArray(target) ? V(...target) : target;
  if (camera.aspect < 1.25 && !st.deck) pos = target.clone().add(pos.clone().sub(target).multiplyScalar(clamp(1.25 / camera.aspect, 1, 2.1)));
  fly = { p0: camera.position.clone(), t0: orbit.target.clone(), f0: camera.fov, pos, target, fov, at: performance.now(), ms: calm ? 1 : ms };
}
const box3 = new THREE.Box3(), tmp = V(0, 0, 0);
function boundsOf(objs) { const b = new THREE.Box3(); plane.updateMatrixWorld(true); for (const o of objs) o.traverse(m => { if (m.isMesh && !m.userData.hl) { const bb = m.isInstancedMesh ? (m.boundingBox || (m.computeBoundingBox(), m.boundingBox)) : (m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox)); b.union(box3.copy(bb).applyMatrix4(m.matrixWorld)); } }); return b; }
function frame(objs, ms) { // measure where the part will be once it has finished moving
  place(st.e, st.fx); const b = boundsOf(objs); place(now.e, now.fx); plane.updateMatrixWorld(true); if (b.isEmpty()) return; const c = b.getCenter(V(0, 0, 0)), r = Math.max(b.getSize(tmp).length() / 2, .35);
  const dir = camera.position.clone().sub(orbit.target).normalize(); if (dir.y < .12) dir.y = .18; const side = c.z < -4 ? -1 : c.z > 4 ? 1 : 0; if (side && Math.sign(dir.z) !== side) dir.z *= -1; dir.normalize();
  flyTo(c.clone().add(dir.multiplyScalar(r / Math.sin(16 * Math.PI / 180) * 1.12)), c, ms);
}
// Pull back far enough to fit the whole separated aircraft
function wide() { const w = 74 + 46 * ease(st.e / .55), d = w / 2 / Math.tan(16 * Math.PI / 180) / Math.min(camera.aspect, 1.9) * 1.04, t = V(36, 5 + 9 * st.e, 0), p = t.clone().add(V(-.34, .42, .84).normalize().multiplyScalar(d)); fly = { p0: camera.position.clone(), t0: orbit.target.clone(), f0: camera.fov, pos: p, target: t, fov: 32, at: performance.now(), ms: calm ? 1 : 1300 }; }
const CAMS = { 'Front quarter': [[-31, -.3, 46], [26.5, .4, 0]], Side: [[37, 2, 150], [37, 2, 0]], Top: [[36, 150, 1], [36, 0, 0]], Front: [[-85, 1, 0], [30, 0, 0]], Tail: [[104, 11, 46], [54, 2, 0]], 'Under the wing': [[13, -4, 26], [31, -1.6, 7]], Wingtip: [[60, 4, 48], [45, 1.4, 25]], Cabin: [[42.6, .85, 1.14], [34, .3, .7]], 'Window seat': [[41.6, .62, 2.1], [41.1, .5, 4]] };

// ---------- selection ----------
function select(id, objs, { move = true, keep } = {}) {
  const list = objs || (id ? find(id) : []); if (id === 'rat') st.rat = true; else if (st.mode !== 'systems') st.rat = false;
  st.sel = id ? { id, objs: list } : null; if (!keep) st.isolate = false;
  highlight(id ? list : []); applyIsolate();
  if (id && move && list.length && !st.sys) { ensureVisible(list); setTimeout(() => frame(list[0].userData.level === 1 && list.length > 1 ? [list[0]] : list), st.focus || st.e ? 30 : 0); }
  render();
}
// Interior parts need the skin out of the way before you can see them
const INSIDE = /^(seats|floor|bins|galley|lavatory|cargo|mec|crew-rest|frames|lining|front-bulkhead|aft-bulkhead|apu|radar|centre-box|spars|ribs)$/, ENGIN = /^(booster|hpc|combustor|hpt|lpt|shafts|gearbox|plumbing|ogv|fan-case|core-cowl)$/;
function ensureVisible(list) {
  const id = list[0].userData.id, p = level1(list[0])?.userData.id;
  if (st.mode === 'tour') return;
  if (ENGIN.test(id) && st.mode === 'explore' && now.e < .6) { st.focus = p; st.fx = 1; }
  else if (/^(spars|ribs)$/.test(id) && now.e < .6) { st.focus = p; st.fx = Math.max(st.fx, .8); }
  else if (INSIDE.test(id) && st.view === 'solid' && now.e < .6 && st.focus !== p) st.view = 'cut';
  buildDock();
}
function applyIsolate() { plane.children.forEach(o => { if (o.userData.id) o.visible = true; }); plane.traverse(o => { if (o.userData.wasHidden) { o.visible = true; o.userData.wasHidden = false; } });
  if (!st.isolate || !st.sel) return; const keep = new Set(); st.sel.objs.forEach(o => { for (let p = o; p; p = p.parent) keep.add(p); o.traverse(c => keep.add(c)); });
  const walk = o => { for (const c of o.children) { if (keep.has(c)) { if (!st.sel.objs.includes(c)) walk(c); } else if (c.visible && !c.isLight) { c.visible = false; c.userData.wasHidden = true; } } }; walk(plane); dirty(); }

// ---------- views: solid, cutaway, X-ray ----------
let viewKey = '';
const CLUTTER = ['seats', 'bins', 'galley', 'lavatory', 'crew-rest', 'lining', 'cargo', 'floor', 'ribs', 'spars', 'centre-box']; // hidden while tracing a system
function applyView() {
  const x = st.view === 'xray' || !!st.sys, cut = st.view === 'cut' && !st.sys, eng = st.engine, k = [x, cut, eng, st.sys].join(); if (k === viewKey) return; viewKey = k;
  for (const n of SKIN) { const m = M[n]; m.transparent = x || m.userData.transparent; m.opacity = x ? (n === 'rib' || n === 'stringer' ? .05 : ['inner', 'liner', 'sidewall', 'reveal'].includes(n) ? 0 : st.sys ? .2 : .13) : m.userData.opacity; m.depthWrite = !x; m.alphaTest = x ? 0 : ['fuselage', 'inner', 'liner', 'sidewall'].includes(n) ? .5 : 0; m.visible = !(x && ['inner', 'liner', 'sidewall', 'reveal'].includes(n)); m.needsUpdate = true; }
  for (const n of new Set([...CUT, ...ENGCUT])) { M[n].clippingPlanes = cut && CUT.includes(n) ? [planeCut] : eng && ENGCUT.includes(n) ? [planeEng] : null; M[n].clipShadows = true; M[n].needsUpdate = true; }
  for (const id of ['door', 'windows']) for (const o of nodes.get(id)) if (id === 'door') o.visible = !(cut && o.userData.ex.z > 0) && !x;
  for (const o of nodes.get('frames')) o.visible = !x; for (const id of CLUTTER) for (const o of nodes.get(id)) o.visible = !st.sys; dirty();
}
let shadowDirty = true, frameKey = '', stillSince = 0; const dirty = () => { shadowDirty = true; film.reset(); };

// ---------- set many things at once (tour, tabs) ----------
function apply(set = {}) { Object.assign(st, REST, set); if (set.scene) setScene(set.scene); sys.show(st.sys); st.isolate = false; applyIsolate(); applyView(); }
function setScene(k) { if (env.key === k && env.ready) return; env.ready = true; st.scene = k; env.set(k); deck.glow(!!SCENES[k].night); st.lights = !!SCENES[k].night || SCENES[k].key === 'dusk'; M.cabinGlass.emissive.set(SCENES[k].night ? 0xffd9a0 : SCENES[k].key === 'dusk' ? 0x6b4a22 : 0); M.cabinGlass.emissiveIntensity = SCENES[k].night ? 1.1 : .5; if (!SCENES[k].ground && st.mode !== 'controls') st.gear = 0; else if (SCENES[k].ground && st.mode !== 'controls') st.gear = 1; dirty(); renderLook(); }
function setMode(m, quiet) {
  st.mode = m; document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-current', b.dataset.mode === m)); try { if (!quiet) history.replaceState(null, '', '#' + m); } catch {}
  highlight([]); st.sel = null; orbit.enableZoom = true; orbit.enablePan = true; orbit.rotateSpeed = 1; orbit.minDistance = 1; orbit.zoomToCursor = true;
  if (m === 'explore') { apply(); if (!SCENES[env.key].ground) st.gear = 0; flyTo(...CAMS['Front quarter']); }
  if (m === 'controls') { apply({ gear: SCENES[env.key].ground ? 1 : 0, demo: true }); flyTo([92, 17, 50], [45, 0, 4]); }
  if (m === 'engine') { apply({ engine: true, thr: .35 }); flyTo([22.5, -1.1, 23], [28, -2.65, 9.7]); }
  if (m === 'systems') { apply({ sys: 'hydraulics' }); systemCam(); }
  if (m === 'deck') { apply({ deck: true }); deckCam(); }
  if (m === 'tour') { tour(st.tour); return; }
  buildDock(); render();
}
function systemCam() { const c = SYSTEMS[st.sys].cam; flyTo(c.slice(0, 3), c.slice(3)); }
const EYE = V(3.95, .86, .1);
const DECKCAMS = { 'Centre view': [[3.86, .93, 0], [2.6, .5, 0], 80], Captain: [[3.36, .9, .54], [2.4, .5, .5], 70], 'Main screens': [[2.95, .52, .53], [2.29, .43, .53], 48], 'Engine display': [[2.95, .5, 0], [2.29, .44, 0], 44], 'Autopilot panel': [[3.05, .74, 0], [2.55, .66, 0], 56], Pedestal: [[3.72, .84, .02], [3.12, .1, 0], 66], Overhead: [[3.7, .66, 0], [3.12, 1.33, 0], 72], 'Flight bag': [[3.24, .8, .72], [2.78, .42, 1.25], 52] };
function deckCam(n = 'Centre view') { const [p, t, f] = DECKCAMS[n]; const P = V(...p), T = V(...t); orbit.enablePan = false; orbit.zoomToCursor = false; orbit.enableZoom = false; orbit.minDistance = .01; orbit.rotateSpeed = -.35; flyTo(P, P.clone().add(T.sub(P).normalize().multiplyScalar(.06)), 1400, camera.aspect < 1 ? f + 16 : f); }

// ---------- panel ----------
let openGroup = null, query = '';
const isSys = id => PARTS[id]?.g === 'Systems';
function render() {
  if (st.mode === 'tour') return renderTour();
  if (st.sel) return renderPart(st.sel.id);
  if (st.mode === 'systems') return renderSystem();
  const intro = { explore: ['Take a 777 apart', 'Click any part of the aircraft to learn what it does. Drag the slider below to separate the pieces.'], controls: ['Fly the control surfaces', 'Move the controls below and watch the wings and tail respond. The flight computers mix several surfaces for each command.'], engine: ['Inside a GE90-115B', 'The near side is cut away. Blue is cool air, orange is hot gas. Click any stage to learn about it.'], deck: ['In the pilots\' seats', 'Drag to look around, scroll to zoom, and click an instrument. The screens follow the settings from the other tabs.'] }[st.mode];
  let h = `<h2>${intro[0]}</h2><p class="lead">${intro[1]}</p>`;
  if (st.mode === 'controls') h += controlsText(); if (st.mode === 'engine') h += engineText();
  h += `<input id="q" type="search" placeholder="Search ${Object.keys(PARTS).length} parts" aria-label="Search parts" value="${esc(query)}"><div id="res"></div>`;
  if (st.mode === 'explore') h += `<h3>Key figures</h3><dl>${OVERVIEW.numbers.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><h3>How to spot one</h3><ul class="spot">${OVERVIEW.spot.map(s => `<li>${s}</li>`).join('')}</ul><h3>Short history</h3><ul class="time">${OVERVIEW.history.map(([y, t]) => `<li><b>${y}</b><span>${t}</span></li>`).join('')}</ul><p class="note">Overall size and layout follow published figures. Internal parts, tank limits and system routes are simplified. For learning only, not for flying or maintenance. Not affiliated with Boeing or GE.</p><p class="note">The nose and tail shape and the landing gear are adapted from "<a href="https://sketchfab.com/3d-models/boeing-777-300er-model-322e7961d2024bba834887878d2d49a2">Boeing 777-300ER Model</a>" by <a href="https://sketchfab.com/hakai315">hakai315</a>, licensed under <a href="http://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. The gear was rescaled, split into parts and recoloured.</p>`;
  panel.innerHTML = h; list();
}
function list() {
  const r = $('#res'); if (!r) return; const q = query.trim().toLowerCase(), item = p => `<li><button data-part="${p.id}">${p.n}</button></li>`;
  if (q) { const m = Object.values(PARTS).filter(p => (p.n + ' ' + p.g + ' ' + p.p).toLowerCase().includes(q)).sort((a, b) => b.n.toLowerCase().includes(q) - a.n.toLowerCase().includes(q)); r.innerHTML = m.length ? `<ul class="list">${m.map(item).join('')}</ul>` : `<p class="note">No part matches that. Try "flap", "fuel" or "door".</p>`; return; }
  const pref = { deck: 'Flight deck', engine: 'Engines', controls: 'Wings' }[st.mode];
  r.innerHTML = GROUPS.map(g => `<details ${g === (openGroup ?? pref) ? 'open' : ''} data-g="${g}"><summary>${g}</summary><ul class="list">${Object.values(PARTS).filter(p => p.g === g).map(item).join('')}</ul></details>`).join('');
}
function renderPart(id) {
  const p = info(id); if (!p) return; const objs = st.sel.objs, o = objs[0], l1 = o && level1(o)?.userData.id, kids = o && o.userData.level === 1 && !st.sys && st.mode === 'explore';
  panel.innerHTML = `<button class="back" data-act="back">All parts</button><h2>${p.n}</h2><p class="lead">${p.p}</p>
  ${o && !st.sys ? `<div class="acts"><button data-act="zoom">Zoom to it</button>${st.deck ? '' : `<button data-act="iso" aria-pressed="${st.isolate}">Show on its own</button>`}</div>` : ''}
  ${kids ? `<label class="field" style="margin-top:16px"><span>Take this section apart<output>${Math.round((st.focus === l1 ? st.fx : 0) * 100)}%</output></span><input id="fx" type="range" min="0" max="1" step=".01" value="${st.focus === l1 ? st.fx : 0}"></label>` : ''}
  <details open><summary>How it works</summary><p>${p.d}</p></details><details open><summary>Why it is built this way</summary><p>${p.w}</p></details>
  <dl>${p.k.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
  <h3>More in ${p.g.toLowerCase()}</h3><ul class="list">${near(p).map(q => `<li><button data-part="${q.id}">${q.n}</button></li>`).join('')}</ul>`;
  panel.scrollTop = 0;
}
const near = p => { const l = Object.values(PARTS).filter(q => q.g === p.g), i = l.indexOf(p); return [1, 2, 3, 4].map(k => l[(i + k) % l.length]); };
function controlsText() { const l = []; if (st.roll) l.push(`Rolling ${st.roll > 0 ? 'right' : 'left'}: spoilers rise on that side, and the flaperons move in opposite directions.${st.flap ? ' The outboard ailerons help at low speed.' : ' With flaps up at cruise speed, the outboard ailerons would lock. They move here so you can see them.'}`); if (st.pitch) l.push(`Nose ${st.pitch > 0 ? 'up' : 'down'}: the elevators push the tail ${st.pitch > 0 ? 'down' : 'up'}.`); if (st.yaw) l.push(`Nose ${st.yaw > 0 ? 'right' : 'left'}: the rudder swings the tail the other way.`); if (st.flap) l.push(`Flaps ${st.flap}: ${st.flap < 25 ? 'a take-off or approach setting. The slats are part way out.' : 'a landing setting. The slats are fully out and the flaps add drag as well as lift.'}`); if (st.brake) l.push('Speedbrake: the spoilers rise together, cutting lift and adding drag.'); if (!st.gear) l.push('Gear up: the main legs fold inward and the nose leg folds forward.'); return l.length ? `<h3>What is happening</h3>${l.map(t => `<p>${t}</p>`).join('')}` : ''; }
function engineText() { const n = 22 + st.thr * 80; return `<dl id="engdl"><dt>Fan speed (N1)</dt><dd>${n.toFixed(0)}%</dd><dt>Setting</dt><dd>${st.rev ? 'Reverse' : st.thr < .08 ? 'Idle' : st.thr < .7 ? 'Part power' : st.thr < .93 ? 'Climb' : 'Take-off'}</dd></dl><p class="note">${st.rev ? 'The rear sleeve has moved back to uncover the cascade grids that turn the fan air forward.' : 'About nine parts of the air go around the core for each part that goes through it. Speeds are illustrative.'}</p>`; }
function renderSystem() {
  const S = SYSTEMS[st.sys], text = { fuel: 'Fuel feeds each engine from its own side. The large centre tank is used first.', hydraulics: 'Three separate systems move the controls and gear. Turn off power sources below to see what survives.', electrics: 'Each engine powers one side, with several backups. Turn off sources below and watch the supply change.', air: 'Hot engine air becomes cool cabin air. It enters at the ceiling and leaves through valves in the belly.', fbw: 'Pilot commands travel to computers under the floor, then on to actuators at each surface.', ice: 'Hot air keeps ice off the wing and inlets. Separate bottles fight engine and cargo fires.' }[st.sys];
  let h = `<h2>${S.name}</h2><p class="lead">${text}</p>`; const a = avail();
  if (S.sources) { h += `<h3>${st.sys === 'hydraulics' ? 'Hydraulic pressure' : 'Electrical supply'}</h3>`; const on = a[st.sys]; for (const c in S.ch) { if (c === 'A') continue; h += `<div class="stat"><span><i class="keyc" style="background:${S.ch[c]}"></i>${S.labels[c]}</span><b class="${on[c] ? 'ok' : 'bad'}">${on[c] ? 'Powered' : 'Lost'}</b></div>`; } h += `<div class="stat"><span>Ram air turbine</span><b class="${a.rat ? 'bad' : ''}">${a.rat ? 'Deployed' : 'Stowed'}</b></div><p class="note">${a.rat ? 'All main power is gone. The ram air turbine has dropped into the airflow and keeps the centre flight controls and standby instruments alive.' : !st.src.engL && !st.src.engR ? 'Both engines are off, but the APU is carrying the load.' : !st.src.engL || !st.src.engR ? 'One engine is out. The other side now shares its power, and non-essential loads such as galleys would be switched off.' : 'Everything is normal.'} Simplified logic.</p>`; }
  else if (S.labels) h += `<h3>Colours</h3>${Object.keys(S.labels).map(c => `<div class="stat"><span><i class="keyc" style="background:${S.ch[c]}"></i>${S.labels[c]}</span></div>`).join('')}`;
  if (st.sys === 'fuel') { const f = sys.fuel(st.fuel); h += `<h3>Tank levels</h3><span>Centre tank</span><div class="meter"><i style="width:${f.cen * 100}%"></i></div><span>Main tanks</span><div class="meter"><i style="width:${f.main * 100}%"></i></div><p class="note">${f.cen > 0 ? 'The centre tank is feeding both engines.' : 'The centre tank is empty. Each wing tank now feeds its own engine.'}</p>`; }
  h += `<h3>Explore the parts</h3><ul class="list">${S.nodes.map(([id, n]) => `<li><button data-part="${id}">${n}</button></li>`).join('')}</ul>`; panel.innerHTML = h;
}
const avail = () => { const r = !st.src.engL && !st.src.engR && !st.src.apu; return { ...availability({ ...st.src, rat: r }), rat: r }; };
function applySources() { const a = avail(); for (const k of ['hydraulics', 'electrics']) sys.power(k, a[k]); st.rat = st.mode === 'systems' && a.rat; }

// ---------- tour ----------
function tour(i) {
  st.tour = clamp(i, 0, TOUR.length - 1); const t = TOUR[st.tour]; st.sel = null; highlight([]); orbit.enableZoom = orbit.enablePan = true; orbit.rotateSpeed = 1; orbit.minDistance = 1; orbit.zoomToCursor = true; apply(t.set);
  if (t.set.flap === undefined && t.set.scene === 'cruise') st.gear = 0; if (st.deck) deckCam(); else if (t.set.e) wide(); else flyTo(t.cam[0], t.cam[1], 2200);
  if (t.sel) highlight(find(t.sel)); buildDock(); renderTour(); panel.scrollTop = 0;
}
function renderTour() { const t = TOUR[st.tour]; panel.innerHTML = `<p class="note" style="margin:0 0 6px">Stop ${st.tour + 1} of ${TOUR.length}</p><h2>${t.t}</h2><p class="lead">${t.b}</p>${t.sel ? `<div class="acts"><button data-part="${t.sel}">Read more about this part</button></div>` : ''}<h3>All stops</h3><ul class="list">${TOUR.map((s, i) => `<li><button data-stop="${i}" aria-current="${i === st.tour}">${s.t}</button></li>`).join('')}</ul>`; }

// ---------- dock ----------
const slider = (k, label, min, max, stp, fmt) => `<label class="field"><span>${label}<output data-o="${k}">${fmt(st[k])}</output></span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${stp}" value="${st[k]}"></label>`;
const seg = (k, opts) => `<div class="field auto"><div class="seg">${opts.map(([v, l]) => `<button data-set="${k}" data-v="${v}" aria-pressed="${String(st[k]) === String(v)}">${l}</button>`).join('')}</div></div>`;
const pct = v => Math.round(v * 100) + '%', dirn = (a, b) => v => Math.abs(v) < .02 ? 'Centred' : (v > 0 ? a : b) + ' ' + Math.round(Math.abs(v) * 100) + '%';
const FMT = { e: pct, fx: pct, thr: pct, brake: pct, fuel: v => pct(v), roll: dirn('Right', 'Left'), pitch: dirn('Nose up', 'Nose down'), yaw: dirn('Right', 'Left'), flapi: v => v };
function buildDock() {
  let h = '';
  if (st.mode === 'explore') h = slider('e', 'Pull apart', 0, 1, .005, pct) + seg('view', [['solid', 'Solid'], ['cut', 'Cutaway'], ['xray', 'X-ray']]) + `<button data-toggle="labels" aria-pressed="${st.labels}">Labels</button>`;
  if (st.mode === 'controls') h = seg('flap', [0, 1, 5, 15, 20, 25, 30].map(f => [f, f || 'Up'])).replace('<div class="seg">', '<span>Flaps</span><div class="seg">') + slider('roll', 'Roll', -1, 1, .02, FMT.roll) + slider('pitch', 'Pitch', -1, 1, .02, FMT.pitch) + slider('yaw', 'Rudder', -1, 1, .02, FMT.yaw) + slider('brake', 'Speedbrake', 0, 1, .02, pct) + `<button data-toggle="gear" aria-pressed="${!!st.gear}">Gear ${st.gear ? 'down' : 'up'}</button>` + ['Take-off', 'Cruise', 'Landing', 'Touchdown'].map(p => `<button data-preset="${p}">${p}</button>`).join('');
  if (st.mode === 'engine') h = slider('thr', 'Thrust', 0, 1, .01, pct) + slider('fx', 'Pull apart', 0, 1, .01, pct) + `<button data-toggle="engine" aria-pressed="${st.engine}">Cutaway</button><button data-toggle="rev" aria-pressed="${!!st.rev}">Reverse thrust</button>`;
  if (st.mode === 'systems') { h = seg('sys', Object.entries(SYSTEMS).map(([k, s]) => [k, s.name])); if (SYSTEMS[st.sys].sources) h += [['engL', 'Left engine'], ['engR', 'Right engine'], ['apu', 'APU']].map(([k, l]) => `<button data-src="${k}" aria-pressed="${st.src[k]}">${l} ${st.src[k] ? 'on' : 'off'}</button>`).join(''); if (st.sys === 'fuel') h += slider('fuel', 'Fuel on board', 0, 1, .01, pct); }
  if (st.mode === 'deck') h = Object.keys(DECKCAMS).map(k => `<button data-deck="${k}">${k}</button>`).join('');
  if (st.mode === 'tour') h = `<button data-stop="${st.tour - 1}" ${st.tour ? '' : 'disabled'}>Back</button><button data-stop="${st.tour + 1}" ${st.tour < TOUR.length - 1 ? '' : 'disabled'}>Next stop</button><label class="field"><span>${esc(TOUR[st.tour].t)}</span><progress style="width:100%" max="${TOUR.length}" value="${st.tour + 1}"></progress></label>`;
  dock.innerHTML = h;
}
const PRESET = { 'Take-off': { flap: 15, roll: 0, pitch: .5, yaw: 0, brake: 0, gear: 1 }, Cruise: { flap: 0, roll: 0, pitch: 0, yaw: 0, brake: 0, gear: 0 }, Landing: { flap: 30, roll: 0, pitch: .2, yaw: 0, brake: 0, gear: 1 }, Touchdown: { flap: 30, roll: 0, pitch: 0, yaw: 0, brake: 1, gear: 1 } };
function renderLook() {
  const air = !SCENES[env.key].ground; $('#scenes').innerHTML = Object.entries(SCENES).filter(([k, s]) => k === 'studio' || !s.ground === air).sort(([a], [b]) => (a === 'studio') - (b === 'studio')).map(([k, s]) => `<button data-scene="${k}" aria-pressed="${env.key === k}">${s.name}</button>`).join('');
  $('#btn-ground').setAttribute('aria-pressed', !air); $('#btn-sky').setAttribute('aria-pressed', air);
  $('#paints').innerHTML = Object.entries(LIVERIES).map(([k, l]) => `<button data-paint="${k}" aria-pressed="${st.paint === k}"><i class="sw" style="background:linear-gradient(90deg,${l.base} 50%,${l.tail === l.base ? (l.stripe?.[0] || l.wing) : l.tail} 50%)"></i>${l.name}</button>`).join('');
  $('#cams').innerHTML = Object.keys(CAMS).map(k => `<button data-cam="${k}">${k}</button>`).join(''); $('#btn-lights').setAttribute('aria-pressed', st.lights);
}

// ---------- events ----------
const redraw = () => { if (st.mode === 'controls' && !st.sel) { const s = panel.scrollTop; render(); panel.scrollTop = s; } if (st.mode === 'engine' && !st.sel) { const d = $('#engdl'); if (d) { d.nextElementSibling.remove(); d.outerHTML = engineText(); } } if (st.mode === 'systems' && !st.sel) renderSystem(); };
document.addEventListener('input', e => {
  const t = e.target; if (t.id === 'q') { query = t.value; return list(); }
  if (t.id === 'fx') { const id = level1(st.sel.objs[0]).userData.id; if (st.focus !== id) { st.focus = id; now.fx = 0; } st.fx = +t.value; t.previousElementSibling.querySelector('output').textContent = pct(st.fx); return; }
  const k = t.dataset.k; if (!k) return; st[k] = +t.value; const o = dock.querySelector(`[data-o="${k}"]`); if (o) o.textContent = FMT[k](st[k]);
  if (k === 'fx') st.focus = 'engine-L'; if (k === 'thr' && st.mode === 'engine') now.thr = lerp(now.thr, st.thr, .3); redraw();
});
document.addEventListener('change', e => { if (e.target.id === 'fx' || (e.target.dataset.k === 'e' && st.mode === 'explore')) setTimeout(() => { if (e.target.id === 'fx') frame([level1(st.sel.objs[0])]); else if (!st.sel) st.e > .1 ? wide() : flyTo(...CAMS['Front quarter']); }, 350); });
document.addEventListener('click', e => { const d = e.target.closest('summary')?.parentElement; if (d?.dataset.g) openGroup = d.open ? '' : d.dataset.g; });
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.mode) return setMode(d.mode); if (d.stop !== undefined) { return st.mode === 'tour' ? tour(+d.stop) : null; }
  if (d.part) return choose(d.part);
  if (d.scene) { setScene(d.scene); return renderLook(); } if (d.paint) { st.paint = d.paint; paint(d.paint); return renderLook(); }
  if (d.cam) { if (st.mode !== 'explore') setMode('explore'); if (small) $('#look').hidden = true; $('#btn-look').setAttribute('aria-expanded', !$('#look').hidden); const inside = d.cam === 'Cabin' || d.cam === 'Window seat'; st.e = 0; st.fx = 0; st.view = 'solid'; buildDock(); return flyTo(...CAMS[d.cam], 1700, inside ? 66 : 32); }
  if (d.deck) return deckCam(d.deck);
  if (d.set) { const v = d.v; st[d.set] = d.set === 'flap' ? +v : v; if (d.set === 'sys') { st.sel = null; highlight([]); sys.show(v); st.view = 'solid'; systemCam(); applySources(); render(); } applyView(); buildDock(); return redraw(); }
  if (d.toggle) { const k = d.toggle; st[k] = k === 'gear' || k === 'rev' ? (st[k] ? 0 : 1) : !st[k]; applyView(); buildDock(); return redraw(); }
  if (d.src) { st.src[d.src] = !st.src[d.src]; applySources(); buildDock(); return st.sel ? 0 : renderSystem(); }
  if (d.preset) { Object.assign(st, PRESET[d.preset]); if ((d.preset === 'Cruise') === !!SCENES[env.key].ground) setScene(TWIN[env.key]); st.gear = PRESET[d.preset].gear; buildDock(); return redraw(); }
  if (d.act === 'back') { st.isolate = false; if (st.mode === 'tour') return tour(st.tour); return select(null); } if (d.act === 'zoom') return st.deck ? frameDeck(st.sel.objs) : frame(st.sel.objs);
  if (d.act === 'iso') { st.isolate = !st.isolate; applyIsolate(); b.setAttribute('aria-pressed', st.isolate); return; }
  if (b.id === 'btn-look') { const l = $('#look'); l.hidden = !l.hidden; b.setAttribute('aria-expanded', !l.hidden); }
  if (b.id === 'btn-ground' || b.id === 'btn-sky') { if ((b.id === 'btn-sky') === !!SCENES[env.key].ground) setScene(TWIN[env.key]); if (st.mode === 'deck' || st.mode === 'controls') { buildDock(); redraw(); } return; }
  if (b.id.startsWith('btn-photo')) return photo(!st.photo);
  if (b.id === 'btn-lights') { st.lights = !st.lights; renderLook(); }
  if (b.id === 'btn-home') setMode(st.mode); if (b.id === 'btn-full') { const r = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); r?.catch(() => { b.textContent = 'Full screen is blocked here'; }); }
});
function frameDeck(objs) { const b = boundsOf(objs), c = b.getCenter(V(0, 0, 0)), d = clamp(b.getSize(tmp).length() * .9, .28, 1), dir = V(c.x > 3.3 ? 4.1 : 3.4, .9, clamp(c.z, -.6, .6)).sub(c).normalize(), P = c.clone().add(dir.multiplyScalar(d)); flyTo(P, P.clone().add(c.sub(P).normalize().multiplyScalar(.06)), 1200, 55); }
// Choosing from a list: move to the tab where the part can be seen
function choose(id) {
  const p = info(id), s = Object.keys(SYSTEMS).find(k => SYSTEMS[k].nodes.some(n => n[0] === id));
  if (st.mode === 'systems' && s && (SYSTEMS[st.sys].nodes.some(n => n[0] === id))) return selectSys(id, st.sys);
  if (p.g === 'Systems') { if (st.mode !== 'systems') setMode('systems'); st.sys = s; sys.show(s); applyView(); buildDock(); applySources(); return selectSys(id, s); }
  if (p.g === 'Flight deck' && id !== 'cockpit-windows' && id !== 'cockpit') { if (st.mode !== 'deck') setMode('deck'); select(id, null, { move: false }); return frameDeck(st.sel.objs.length > 3 ? st.sel.objs.slice(0, 1) : st.sel.objs); }
  if (id === 'cockpit') return setMode('deck'), select(id, null, { move: false });
  if (p.g === 'Engines' && st.mode === 'engine') return select(id, find(id).slice(0, id === 'fan-cowl' || id === 'reverser' ? 2 : 1));
  if (st.mode === 'systems' || st.mode === 'deck' || st.mode === 'engine' || st.mode === 'tour') setMode('explore');
  let l = find(id); if (p.g === 'Engines' && id !== 'engine') l = l.slice(0, id === 'fan-cowl' || id === 'reverser' ? 2 : 1); select(id, l);
}
function selectSys(id, s) { const n = SYSTEMS[s].nodes.find(n => n[0] === id); st.sel = { id, objs: [] }; marker.position.set(...n[2]); marker.userData.on = true; const c = V(...n[2]); flyTo(c.clone().add(V(-9, 8, c.z < -1 ? -20 : 20)), c); renderPart(id); }
const marker = new THREE.Mesh(new THREE.SphereGeometry(.42, 24, 16), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: .55, depthTest: false })); marker.renderOrder = 9; marker.raycast = () => {}; marker.visible = false; plane.add(marker);

let down = null, hoverAt = 0; const tip = $('#tip');
canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; fly = null; tip.hidden = true; if (small) { $('#look').hidden = true; } });
canvas.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return down = null; down = null; const o = pick(e.clientX, e.clientY);
  if (!o) { if (st.mode !== 'tour') select(null); return; } if (st.mode === 'tour' || st.mode === 'systems') return; const id = o.userData.id; select(id.replace(/-[LR]$/, '') in PARTS ? id : id, [o], { move: st.mode !== 'deck' && st.mode !== 'engine', keep: false }); });
canvas.addEventListener('pointermove', e => { if (e.pointerType === 'touch' || e.buttons || fly) return; const t = performance.now(); if (t - hoverAt < 140) return; const o = pick(e.clientX, e.clientY); hoverAt = performance.now(); const p = o && info(o.userData.id); tip.hidden = !p; canvas.style.cursor = p ? 'pointer' : ''; if (p) { const r = stage.getBoundingClientRect(); tip.textContent = p.n; tip.style.transform = `translate(${Math.min(e.clientX - r.left + 16, r.width - tip.offsetWidth - 8)}px,${e.clientY - r.top + 18}px)`; } });
canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
canvas.addEventListener('wheel', e => { fly = null; if (st.deck) { e.preventDefault(); camera.fov = clamp(camera.fov + e.deltaY * .03, 18, 85); camera.updateProjectionMatrix(); } }, { passive: false });
canvas.addEventListener('keydown', e => { const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, -.1], ArrowDown: [0, .1] }[e.key]; const off = camera.position.clone().sub(orbit.target), s = new THREE.Spherical().setFromVector3(off); if (k) { s.theta += k[0]; s.phi = clamp(s.phi + k[1], .05, 3.09); } else if (e.key === '+' || e.key === '=') s.radius *= .88; else if (e.key === '-') s.radius *= 1.14; else if (e.key === 'Escape') return select(null); else return; e.preventDefault(); fly = null; camera.position.copy(orbit.target).add(off.setFromSpherical(s)); });
addEventListener('hashchange', () => { const m = location.hash.slice(1); if (m !== st.mode && document.querySelector(`[data-mode="${m}"]`)) setMode(m, true); });

// ---------- labels ----------
const labelBox = $('#labels'), labelEls = new Map(); let labelKey = '';
const centre = o => { if (!o.userData.c) { const w = o.getWorldPosition(V(0, 0, 0)); o.userData.c = boundsOf([o]).getCenter(V(0, 0, 0)).sub(w); } return o.getWorldPosition(tmp).add(o.userData.c); };
function labels() {
  let want = []; if (st.sys && !st.sel) want = SYSTEMS[st.sys].nodes.map(([id, n, p]) => ({ k: id + n, id, n, at: V(...p) }));
  else if (st.labels && !st.deck) { const kids = st.focus && now.fx > .3 ? [st.focus] : []; for (const o of plane.children) if (o.userData.id && shown(o) && !kids.length && info(o.userData.id)) want.push({ k: o.id, id: o.userData.id, n: info(o.userData.id).n, o }); for (const f of kids) { const seen = new Set(), host = nodes.get(f)[0]; host.traverse(c => { if (c !== host && c.userData.level > 1 && info(c.userData.id) && !seen.has(c.userData.id)) { seen.add(c.userData.id); want.push({ k: c.id, id: c.userData.id, n: info(c.userData.id).n, o: c }); } }); } }
  else if (st.mode === 'engine' && now.fx > .3) { const seen = new Set(), host = engines[0].userData.origin; for (const c of host.children) if (info(c.userData.id) && !seen.has(c.userData.id)) { seen.add(c.userData.id); want.push({ k: c.id, id: c.userData.id, n: info(c.userData.id).n, o: c }); } }
  const key = want.map(w => w.k).join(); if (key !== labelKey) { labelKey = key; labelBox.textContent = ''; labelEls.clear(); for (const w of want) { const b = document.createElement('button'); b.textContent = w.n; b.dataset.part = w.id; b.tabIndex = -1; labelBox.append(b); labelEls.set(w.k, b); } }
  const W = stage.clientWidth, H = stage.clientHeight - (dock.offsetHeight + 18), put = [];
  for (const w of want) { const el = labelEls.get(w.k), p = (w.at ? tmp.copy(w.at).add(plane.position) : centre(w.o)).project(camera), x = (p.x + 1) / 2 * W, y = (1 - p.y) / 2 * stage.clientHeight - 30, ww = (el._w ??= el.offsetWidth || 90) / 2 + 3; const ok = p.z < 1 && x > ww && x < W - ww && y > 62 && y < H - 10 && !put.some(q => Math.abs(q[0] - x) < q[2] + ww && Math.abs(q[1] - y) < 33); if (ok) put.push([x, y, ww]); el.style.visibility = ok ? 'visible' : 'hidden'; if (ok) el.style.transform = `translate(${x - ww}px,${y - 16}px)`; }
}

// ---------- frame loop ----------
function resize() { const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.setViewOffset(w, h, 0, dock.offsetHeight * .42, w, h); } // keep the subject clear of the controls
const sizeWatch = new ResizeObserver(resize); sizeWatch.observe(stage); sizeWatch.observe(dock); resize();
let last = performance.now(), slow = 0, prev = '';
function tick(t) {
  requestAnimationFrame(tick); const raw = (t - last) / 1000, dt = Math.min(raw, .05); last = t; const k = calm ? 1 : 1 - Math.exp(-dt * 5);
  for (const n of ['e', 'fx', 'flap', 'roll', 'pitch', 'yaw', 'brake', 'thr', 'rev', 'rat', 'eng']) { const v = n === 'eng' ? +st.engine : n === 'rat' ? +st.rat : st[n]; now[n] = Math.abs(v - now[n]) < 1e-4 ? v : lerp(now[n], v, k); }
  now.gear = calm ? st.gear : clamp(now.gear + Math.sign(st.gear - now.gear) * dt * .4, Math.min(now.gear, st.gear), Math.max(now.gear, st.gear)); if (Math.abs(now.gear - st.gear) < .005) now.gear = st.gear;
  // explode: big assemblies first, then what is inside them
  const key = ['e', 'fx', 'flap', 'roll', 'pitch', 'yaw', 'brake', 'gear', 'rev', 'rat'].map(n => now[n].toFixed(4)).join() + st.focus;
  if (key !== prev) { prev = key; dirty(); place(now.e, now.fx);
    driveSurfaces({ flap: now.flap, roll: now.roll, pitch: now.pitch, yaw: now.yaw, brake: now.brake, stab: now.pitch * 2, demo: st.demo }); driveGear(now.gear, st.mode === 'controls' ? now.yaw : 0);
    for (const e of engines) for (const s of e.userData.sleeves) s.position.x = now.rev * .85; rat.g.visible = now.rat > .02 || now.e > .3; rat.g.rotation.z = (1 - Math.max(now.rat, ease((now.e - .3) * 4))) * 1.5; }
  const inside = st.engine || now.e > .4 || now.fx > .01 || st.view === 'xray' || !!st.sys || st.isolate || (st.sel && ENGIN.test(st.sel.id)); internals.forEach(o => { if (!o.userData.wasHidden) o.visible = inside && !(st.engine && now.fx < .1 && o.userData.id === 'plumbing' && st.sel?.id !== 'plumbing'); }); M.glass.opacity = st.deck ? .1 : .5;
  // nothing inside the skin is drawn while the aircraft is closed up: faster, and no speckle at a distance
  const open = inside || now.e > .001 || now.fx > .001 || st.view !== 'solid' || (st.sel && INSIDE.test(st.sel.id)); for (const n of ['rib', 'stringer', 'primer', 'primerDark', 'cowlIn']) M[n].visible = open;
  env.gse.visible = SCENES[env.key].ground === 1 && now.e < .02 && !st.sys;
  // idle engines windmill gently; the fan is slowed on screen so the eye can follow it
  const w = st.mode === 'engine' || st.mode === 'tour' ? .5 + now.thr * 9 : !SCENES[env.key].ground ? 9 : 0; if (!calm && !st.photo) { spin.fan.forEach(o => { o.rotation.x -= dt * w; }); spin.core.forEach(o => { o.rotation.x -= dt * w * 2.2; }); if (rat.hub) rat.hub.rotation.x += dt * 14 * now.rat; }
  for (const e of engines) e.userData.fire[0].material.opacity = now.thr > .02 || !SCENES[env.key].ground ? .55 + .35 * now.thr : 0; flow.points.visible = st.engine && now.fx < .15 && !now.rev; if (flow.points.visible) flow.tick(calm ? 0 : dt, now.thr);
  sys.tick(calm ? 0 : t / 1000); if (!st.photo) env.tick(t / 1000, calm || st.photo ? 0 : dt); marker.visible = !!(st.sys && st.sel); if (marker.visible) marker.scale.setScalar(1 + .18 * Math.sin(t / 260));
  for (const l of lamps) l.s.visible = st.lights && (l.kind === 'on' || (l.kind === 'gear' && SCENES[env.key].ground) || (l.kind !== 'gear' && !SCENES[env.key].ground && !st.photo && (l.kind === 'strobe' ? t % 1300 < 70 : t % 1500 < 160))); hlMat.opacity = (st.deck ? 0 : .16) + .3 * Math.exp(-(t - hlAt) / 900);
  deck.lamp.intensity = st.deck ? (SCENES[env.key].night ? .3 : 3.6) : 0; scene.environmentIntensity = SCENES[env.key].ground === 2 ? .8 : st.deck ? .9 : 1;
  if (st.deck) { const air = !SCENES[env.key].ground, a = avail(); deck.update({ speed: air ? 310 : 30, alt: air ? 13000 : 40, pitch: air ? 2.5 + st.pitch * 6 : 0, bank: air ? st.roll * 25 : 0, n1: air ? .82 : .02, gear: air ? 0 : 1, flap: air ? 0 : st.flap, air, wheel: st.roll, column: st.pitch, hyd: a.hydraulics, msgs: [...(!st.src.engL ? ['ENG FAIL L'] : []), ...(!st.src.engR ? ['ENG FAIL R'] : []), ...(!air ? ['PARKING BRAKE'] : [])] }); }
  if (fly) { const q = clamp((t - fly.at) / fly.ms), e = q < .5 ? 4 * q ** 3 : 1 - (-2 * q + 2) ** 3 / 2; camera.position.lerpVectors(fly.p0, fly.pos, e); orbit.target.lerpVectors(fly.t0, fly.target, e); camera.fov = lerp(fly.f0, fly.fov, e); camera.updateProjectionMatrix(); if (q >= 1) fly = null; camera.lookAt(orbit.target); } else orbit.update();
  if (SCENES[env.key].ground && !st.deck) camera.position.y = Math.max(camera.position.y, -5.2);
  camera.near = st.deck ? .03 : clamp(camera.position.distanceTo(orbit.target) * .02, .05, .6); camera.updateProjectionMatrix();
  if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
  const cabin = !st.deck && camera.position.x > 5 && camera.position.x < 60 && now.e < .1 && Math.hypot(camera.position.y - .2, camera.position.z) < 2.7 && Math.abs(camera.position.y) < 2.5;
  const key2 = Object.values(now).map(v => v.toFixed(3)).join() + [st.view, st.labels, st.lights, st.paint, st.sel?.id, st.deck, st.engine, dpr]; if (key2 !== frameKey) { frameKey = key2; stillSince = t; film.reset(); }
  const moving = fly || flow.points.visible || st.sys || (!st.photo && !SCENES[env.key].ground && !calm) || w > 0 && !st.photo && !calm || hl.length && t - hlAt < 3500;
  env.sort(camera.position); film.render({ still: !moving && t - stillSince > 150, max: st.photo ? 420 : small ? 48 : 160, ao: st.view !== 'xray' && !st.deck && !cabin, t }); labels();
  if (st.photo) $('#shot output').textContent = film.samples < 420 ? `Refining ${Math.round(film.samples / 4.2)}%` : 'Finished';
  if (!document.hidden && !fly && moving) { slow = raw > .045 ? slow + 1 : Math.max(0, slow - 1); if (slow > 40 && dpr > .75) { dpr = Math.max(.75, dpr - .25); renderer.setPixelRatio(dpr); resize(); slow = 0; } }
}
applySources(); setScene('day'); renderLook();
// hide everything but the picture and let it finish; Escape or the button returns
function photo(on) { st.photo = on; document.body.classList.toggle('photo', on); $('#shot').hidden = !on; $('#look').hidden = true; $('#btn-look').setAttribute('aria-expanded', false); if (on) $('#shot button').focus(); film.reset(); resize(); }
addEventListener('keydown', e => { if (e.key === 'Escape' && st.photo) photo(false); });
const begin = saved => { if (saved?.paint in LIVERIES) { st.paint = saved.paint; paint(st.paint); } if (saved?.scene in SCENES) setScene(saved.scene); st.tour = saved?.tour | 0; const m = saved?.mode || location.hash.slice(1); setMode(document.querySelector(`[data-mode="${CSS.escape(m)}"]`) ? m : 'explore', true); };
window.claude?.hot?.snapshot?.(() => ({ mode: st.mode, scene: st.scene, paint: st.paint, tour: st.tour }));
window.claude?.hot?.ready ? window.claude.hot.ready(begin) : begin(window.claude?.hot?.data);
await step(98, 'Rolling out'); renderer.compile(scene, camera); requestAnimationFrame(tick);
setTimeout(() => { $('#load').style.opacity = 0; setTimeout(() => $('#load').remove(), 520); }, 250);
window.app777 = { st, now, nodes, setMode, choose, tour, camera, orbit, setScene, info, env, film, photo };
