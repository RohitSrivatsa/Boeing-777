// The far world: atmosphere, coast, sea and clouds. Drawn first, with its own depth range, behind the airport and the aircraft.
import * as THREE from 'three';
import { V, rng, clamp } from './util.js';

const SIZE = 61440, Z0 = -46080, RES = 512, GLSL = {};
const load = (url, srgb, o = {}) => new Promise((ok, no) => new THREE.TextureLoader().load(url, t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; Object.assign(t, { anisotropy: 8, wrapS: THREE.RepeatWrapping, ...o }); ok(t); }, undefined, no));

// ---------- atmosphere: Rayleigh, Mie and ozone, single scattering plus a multiple-scattering estimate ----------
GLSL.atmo = `
const float RE=6360.,RA=6460.;const vec3 BR=vec3(5.802,13.558,33.1)*1e-3,OZ=vec3(.65,1.881,.085)*1e-3;
float hit(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return -1.;h=sqrt(h);return -b+h>0.?(-b-h>0.?-b-h:-b+h):-1.;}
vec3 dens(float h){return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.));}
vec3 depthTo(vec3 p,vec3 l){if(hit(p,l,RE)>0.&&dot(p,l)<0.)return vec3(40.);float t=hit(p,l,RA)/10.;vec3 s=vec3(0.);for(int i=0;i<10;i++)s+=dens(length(p+l*t*(float(i)+.5))-RE)*t;return BR*s.x+vec3(4.44e-3)*s.y+OZ*s.z;}
vec3 sky(vec3 d,vec3 l,float alt){vec3 o=vec3(0.,RE+alt,0.);float g=hit(o,d,RE),tm=g>0.?g:hit(o,d,RA);vec3 T=vec3(0.),L=vec3(0.);float mu=dot(d,l),pr=.0597*(1.+mu*mu),k=.76,pm=.0796*(1.-k*k)*1.5/(2.+k*k)*(1.+mu*mu)/pow(1.+k*k-2.*k*mu,1.5),pv=0.;
for(int i=0;i<32;i++){float a=pow((float(i)+1.)/32.,2.)*tm,dt=a-pv;vec3 p=o+d*(pv+dt*.5);pv=a;vec3 q=dens(length(p)-RE);vec3 e=(BR*q.x+4.44e-3*q.y+OZ*q.z)*dt;vec3 s=exp(-T-e*.5-depthTo(p,l));vec3 m=exp(-T-e*.5)*(.045+.06*smoothstep(-.1,.4,l.y))*smoothstep(-.12,.12,l.y);
L+=((BR*q.x*pr+3.996e-3*q.y*pm)*s+(BR*q.x+3.996e-3*q.y)*m)*dt;T+=e;}return L;}`;
// sky colour lookup: finer towards the horizon
GLSL.look = `uniform sampler2D skyT;vec3 skyAt(vec3 d){float e=asin(clamp(d.y,-1.,1.))/1.5708;return texture2D(skyT,vec2(atan(d.z,d.x)/6.28319+.5,.5+.5*sign(e)*sqrt(abs(e)))).rgb;}`;
GLSL.haze = `uniform float haze,alt;vec3 air(vec3 c,vec3 w){vec3 v=w-cameraPosition;float d=length(v);v/=d;float h=exp(-max(0.,alt+(cameraPosition.y+w.y)*.5)/6500.);vec3 T=exp(-d*haze*h*vec3(.8,1.25,2.2)*1e-5);vec3 q=normalize(vec3(v.x,max(v.y,.012),v.z));return c*T+skyAt(q)*(1.-T);}`;
export function sunThrough(dir, alt) { // the same path in JavaScript, for the light that hits the aircraft
  const BR = [5.802e-3, 13.558e-3, 33.1e-3], OZ = [.65e-3, 1.881e-3, .085e-3], r0 = 6360 + alt, b = r0 * dir.y, t = (-b + Math.sqrt(b * b - r0 * r0 + 6460 ** 2)) / 40, s = [0, 0, 0];
  for (let i = 0; i < 40; i++) { const q = t * (i + .5), h = Math.sqrt(r0 * r0 + q * q + 2 * r0 * q * dir.y) - 6360; s[0] += Math.exp(-h / 8) * t; s[1] += Math.exp(-h / 1.2) * t; s[2] += Math.max(0, 1 - Math.abs(h - 25) / 15) * t; }
  return BR.map((x, i) => Math.exp(-(x * s[0] + 4.44e-3 * s[1] + OZ[i] * s[2])));
}

// Tileable noise: rg slope, b broad, a fine
export function noiseTexture(n = 512) {
  const r = rng(21), H = new Float32Array(n * n), F = new Float32Array(n * n), s = t => t * t * (3 - 2 * t);
  for (let o = 8, a = .5; o <= 256; o *= 2, a *= .56) { const g = Float32Array.from({ length: o * o }, r); for (let y = 0; y < n; y++) { const v = y / n * o, j = v | 0, q = s(v - j), A = j * o, B = (j + 1) % o * o; for (let x = 0; x < n; x++) { const u = x / n * o, i = u | 0, p = s(u - i), k = (i + 1) % o, w = (g[A + i] * (1 - p) + g[A + k] * p) * (1 - q) + (g[B + i] * (1 - p) + g[B + k] * p) * q; H[y * n + x] += a * w; if (o > 48) F[y * n + x] += a * 3.4 * (w - .5); } } }
  const d = new Uint8Array(n * n * 4), c = x => clamp(x, 0, 255); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = y * n + x, dx = H[y * n + (x + 1) % n] - H[y * n + (x + n - 1) % n], dy = H[(y + 1) % n * n + x] - H[(y + n - 1) % n * n + x]; d[k * 4] = c(128 - dx * 900); d[k * 4 + 1] = c(128 - dy * 900); d[k * 4 + 2] = c(H[k] * 215); d[k * 4 + 3] = c(128 + F[k] * 170); }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

export async function buildLand(renderer, noise) {
  const far = new THREE.Scene(), land = new THREE.Group(); far.add(land);
  const [cTex, nTex, tTex, hImg] = await Promise.all([load('img/land-c.webp', true), load('img/land-n.webp'), load('img/land-t.webp'), load('img/land-h.png')]);
  for (const t of [cTex, nTex, tTex]) t.flipY = false, t.needsUpdate = true;
  const cv = document.createElement('canvas'); cv.width = cv.height = RES; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(hImg.image, 0, 0); const px = cx.getImageData(0, 0, RES, RES).data, H = new Float32Array(RES * RES); for (let i = 0; i < H.length; i++) H[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 16 - 100;
  const half = new Uint16Array(H.length); for (let i = 0; i < H.length; i++) half[i] = THREE.DataUtils.toHalfFloat(H[i]); const hTex = new THREE.DataTexture(half, RES, RES, THREE.RedFormat, THREE.HalfFloatType); hTex.wrapS = THREE.RepeatWrapping; hTex.minFilter = hTex.magFilter = THREE.LinearFilter; hTex.needsUpdate = true;

  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true;
  const lut = new THREE.WebGLRenderTarget(256, 128, { type: THREE.FloatType, depthBuffer: false }); lut.texture.wrapS = THREE.RepeatWrapping; lut.texture.minFilter = lut.texture.magFilter = THREE.LinearFilter;
  const u = { skyT: { value: lut.texture }, sun: { value: V(0, 1, 0) }, sunCol: { value: V(1, 1, 1) }, amb: { value: V(1, 1, 1) }, haze: { value: 1 }, alt: { value: 0 }, night: { value: 0 }, studio: { value: 0 }, disc: { value: 1 }, noise: { value: noise }, scroll: { value: 0 }, base: { value: 0 }, t: { value: 0 },
    cT: { value: cTex }, nT: { value: nTex }, tT: { value: tTex }, hT: { value: hTex }, clouds: { value: blank }, puffs: { value: blank }, cloudy: { value: 0 }, cloudGain: { value: 1 } };

  // sky dome, always centred on the camera
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: u,
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position*1000.,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun,sunCol;uniform float night,studio,disc,cloudy,cloudGain;uniform sampler2D clouds;${GLSL.look}
    float h3(vec3 p){p=fract(p*vec3(.1031,.103,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
    void main(){vec3 v=normalize(d);if(studio>.5){float y=v.y*.5+.5;gl_FragColor=vec4(mix(vec3(.42,.47,.5),vec3(.62,.67,.7),smoothstep(.3,.75,y))+pow(max(0.,dot(v,sun)),6.)*.5,1.);return;}
    vec3 c=skyAt(v);float m=dot(v,sun);
    if(night>.5&&v.y>0.){vec3 g=floor(v*340.);float s=h3(g);vec3 q=fract(v*340.)-.5;c+=vec3(.9,.95,1.)*step(.9975,s)*(.04+.5*pow(h3(g+7.),6.))*smoothstep(.5,.1,length(q))*smoothstep(0.,.25,v.y);}
    c+=sunCol*disc*(night>.5?smoothstep(.99994,.99997,m)*1.2:smoothstep(.999955,.999985,m)*500.)*step(0.,v.y+.02);
    if(cloudy>0.&&v.y>.001){float az=atan(v.z,v.x)/6.28319;vec4 k=texture2D(clouds,vec2(az,sqrt(asin(v.y)/1.5708)));vec3 q=k.rgb*k.rgb*2.5*cloudGain;c=mix(c,mix(q,c,.12),k.a*smoothstep(.0,.05,v.y));}
    gl_FragColor=vec4(c,1.);}` })); dome.frustumCulled = false; dome.renderOrder = -5; far.add(dome);

  // terrain in 64 chunks, repeated along the coast
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: `varying vec3 w;varying vec2 k;varying float hh;uniform float scroll;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;hh=position.y;k=uv;gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `varying vec3 w;varying vec2 k;varying float hh;uniform vec3 sun,sunCol,amb;uniform sampler2D cT,nT,tT,noise;uniform float night,scroll;${GLSL.look}${GLSL.haze}
    void main(){vec2 m=k*${SIZE}.;float d=length(w-cameraPosition);vec3 c=texture2D(cT,k).rgb;vec3 n=(texture2D(nT,k).xzy*2.-1.);n.y=max(n.y*.5+.5,.05);n=normalize(vec3(n.x,n.y,n.z));
    vec4 a=texture2D(noise,m/1900.),b=texture2D(noise,m/310.),e=texture2D(noise,m/43.);float g=smoothstep(1500.,150.,d);
    float wood=smoothstep(.09,.03,c.g)*smoothstep(-.01,.02,c.g-c.r);
    c*=1.+(b.a-.5)*(1.1+wood)+(e.a-.5)*.7*smoothstep(9000.,1500.,d)+(a.b-.5)*.4;
    if(g>0.)c*=1.+g*(texture2D(noise,m/7.).a-.5)*.9;
    n=normalize(n+vec3(b.r-.5,0.,b.g-.5)*(.5+wood*1.6)*smoothstep(26000.,4000.,d)+vec3(e.r-.5,0.,e.g-.5)*.5*smoothstep(6000.,800.,d));
    float cs=smoothstep(.34,.52,texture2D(noise,(m+sun.xz*2600.)/26000.).b*.7+a.b*.3);
    float l=max(0.,dot(n,sun));vec3 r=c*.3183*(sunCol*l*mix(.35,1.,cs)+amb*(.35+.65*n.y));
    if(night>.5){float q=texture2D(tT,k).r;vec2 z=floor(m/26.);float s=fract(sin(dot(z,vec2(12.98,78.2)))*43758.5);vec2 f=fract(m/26.)-.5;float s2=mix(smoothstep(.3,.05,length(f))*step(.62,s)*9.,.55,smoothstep(3000.,9000.,d));r+=vec3(1.,.72,.4)*q*s2*.6;}
    gl_FragColor=vec4(air(r,w),1.);}` });
  const tiles = [], C = 64, step = SIZE / RES;
  for (let cz = 0; cz < 8; cz++) for (let cxx = 0; cxx < 8; cxx++) {
    const P = [], U = [], I = []; let top = -99;
    for (let j = 0; j <= C; j++) for (let i = 0; i <= C; i++) { const a = cxx * C + i, b = Math.min(cz * C + j, RES - 1), h = H[b * RES + a % RES]; top = Math.max(top, h); P.push(a * step, h, Z0 + (cz * C + j) * step); U.push((a + .125) / RES, (cz * C + j + .125) / RES); if (i < C && j < C) { const q = j * (C + 1) + i; I.push(q, q + C + 1, q + 1, q + 1, q + C + 1, q + C + 2); } }
    if (top < -8) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere();
    for (const r of [-2, -1, 0, 1]) { const m = new THREE.Mesh(g, mat); m.userData.r = r; land.add(m); tiles.push(m); }
  }

  // sea
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(260000, 150000).rotateX(-Math.PI / 2).translate(0, 0, 70000), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec3 w;uniform vec3 sun,sunCol,amb;uniform sampler2D noise,hT;uniform float scroll,t,night;${GLSL.look}${GLSL.haze}
    vec2 nz(vec2 p){return texture2D(noise,p).rg-.502;}
    void main(){vec3 v=w-cameraPosition;float d=length(v);v/=d;vec2 m=vec2(w.x-scroll,w.z);
    vec2 s=(nz(m/61.+t*vec2(.021,.013))+nz(m/97.-t*vec2(.011,.017)))*smoothstep(5000.,300.,d)+(nz(m/420.+t*vec2(.004,.006))+nz(m/777.-t*vec2(.003,-.004)))*smoothstep(40000.,2000.,d)+nz(m/3300.)*.35;
    float gust=texture2D(noise,m/9000.+t*.0004).b;vec3 n=normalize(vec3(s.x*.55*(.6+gust),1.,s.y*.55*(.6+gust)));
    float f=.02+.98*pow(1.-max(0.,dot(-v,normalize(n+vec3(0.,.35*smoothstep(500.,20000.,d),0.)))),5.);vec3 r=reflect(v,n);r.y=abs(r.y)+.02;
    float dep=-texture2D(hT,vec2(m.x/${SIZE}.,(m.y-(${Z0}.))/${SIZE}.)).r;vec3 body=mix(vec3(.012,.075,.09),vec3(.0035,.02,.036),smoothstep(4.,45.,dep));body=mix(vec3(.022,.09,.092),body,smoothstep(.5,8.,dep));
    vec3 c=body*(sunCol*max(0.,sun.y)*.9+amb*.6)*(.9+gust*.3)+skyAt(normalize(r))*f*.9;
    float rough=mix(.0035,.02,smoothstep(500.,20000.,d));vec3 h=normalize(sun-v);float nh=dot(h,normalize(n*vec3(1.,1.,1.)));c+=sunCol*f*min(60.,exp(-(1.-nh*nh)/max(.0001,rough*nh*nh))/(rough*12.6));
    float foam=smoothstep(1.7,.2,dep+(texture2D(noise,m/130.+t*.004).b-.5)*5.)*smoothstep(.42,.6,texture2D(noise,m/38.-t*.006).b)+smoothstep(.735,.8,texture2D(noise,m/170.+t*.003).b+gust*.16)*.5*smoothstep(9000.,500.,d);
    c=mix(c,vec3(.8)*.3183*(sunCol*max(0.,sun.y)+amb),clamp(foam,0.,.85));gl_FragColor=vec4(air(c,w),1.);}` })); land.add(sea);

  // single clouds for flying above: camera-facing pictures, sorted far to near
  const NP = 130, pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, .5).translate(0, .17, 0), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false,
    vertexShader: 'attribute float pic;varying vec2 k;varying vec3 w;void main(){vec4 c=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);float s=length(instanceMatrix[0].xyz);vec3 f=normalize(cameraPosition-c.xyz),x=normalize(cross(vec3(0.,1.,0.),f)),y=cross(f,x);w=c.xyz+(x*position.x*sign(pic)+y*position.y)*s;float q=abs(pic)-1.;k=vec2((mod(q,2.)+uv.x)/2.,(2.-floor(q/2.)+uv.y)/3.);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec2 k;varying vec3 w;uniform sampler2D puffs;uniform float cloudGain;${GLSL.look}${GLSL.haze}void main(){vec4 c=texture2D(puffs,k);if(c.a<.004)discard;float n=smoothstep(300.,1500.,length(w-cameraPosition));gl_FragColor=vec4(air(c.rgb*c.rgb*2.5*cloudGain,w),c.a*n);}` }), NP);
  const r = rng(77), P = Array.from({ length: NP }, () => { const s = 1500 + 4200 * r() ** 2; return { x: r() * SIZE * 1.5, z: -34000 + r() * 68000, y: 1450 + r() * 500, s, pic: (1 + (r() * 6 | 0)) * (r() > .5 ? 1 : -1) }; }), pic = new THREE.InstancedBufferAttribute(new Float32Array(NP), 1), mx = new THREE.Matrix4(); pm.geometry.setAttribute('pic', pic); pm.frustumCulled = false; pm.renderOrder = 5; land.add(pm);

  // bake the sky for a sun position
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { l: u.sun, a: { value: 0 }, g: { value: 1 } }, vertexShader: 'varying vec2 k;void main(){k=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 k;uniform vec3 l;uniform float a,g;${GLSL.atmo}void main(){float s=k.y*2.-1.,e=sign(s)*s*s*1.5708,z=(k.x-.5)*6.28319;gl_FragColor=vec4(sky(vec3(cos(e)*cos(z),sin(e),cos(e)*sin(z)),l,a)*g,1.);}` })), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  const pics = {}, want = k => pics[k] ||= load(`img/${k}.webp`, false, { wrapT: THREE.ClampToEdgeWrapping, generateMipmaps: true });
  let sky = false;
  return { far, u, land, H, want,
    async pictures(k, air) { const t = await want((air ? 'puffs-' : 'clouds-') + k); return () => { u[air ? 'puffs' : 'clouds'].value = t; }; },
    set(s, E, cloudGain) { // E: sunlight strength above the air
      sky = !s.ground; u.sun.value.set(...s.sun).normalize(); u.alt.value = sky ? 3600 : 0; u.night.value = s.night ? 1 : 0; u.studio.value = s.ground === 2 ? 1 : 0; u.haze.value = s.haze || 1; u.cloudy.value = s.ground === 1 ? 1 : 0; u.cloudGain.value = cloudGain;
      quad.material.uniforms.a.value = sky ? 3.6 : .05; quad.material.uniforms.g.value = E; const old = renderer.getRenderTarget(); renderer.setRenderTarget(lut); renderer.render(qs, qc); const d = new Float32Array(256 * 128 * 4); renderer.readRenderTargetPixels(lut, 0, 0, 256, 128, d); renderer.setRenderTarget(old);
      const a = V(0, 0, 0), hz = V(0, 0, 0); for (let j = 64; j < 128; j++) { const q = (j + .5) / 64 - 1, e = q * q * Math.PI / 2, w = Math.sin(e) * Math.cos(e) * 2 * q * Math.PI / 128 * (Math.PI * 2 / 256); for (let i = 0; i < 256; i++) { const k = (j * 256 + i) * 4; a.x += d[k] * w; a.y += d[k + 1] * w; a.z += d[k + 2] * w; if (j === 72) { hz.x += d[k] / 256; hz.y += d[k + 1] / 256; hz.z += d[k + 2] / 256; } } }
      const T = sunThrough(u.sun.value, sky ? 3.6 : .05); u.sunCol.value.set(E * T[0], E * T[1], E * T[2]); u.amb.value.copy(a).multiplyScalar(1.1); land.visible = s.ground !== 2; pm.visible = sky; land.position.y = sky ? -3600 : -5.5 - 13.35; return { sun: u.sunCol.value, amb: a, horizon: hz }; },
    tick(t, dt) { u.t.value = t; if (sky) u.scroll.value = (u.scroll.value + dt * 190) % (SIZE * 6); else u.scroll.value = 0; const s = u.scroll.value; for (const m of tiles) m.position.x = ((s + SIZE) % SIZE) + m.userData.r * SIZE; },
    sort(cam) { if (!sky) return; const s = u.scroll.value * 1.0, W = SIZE * 1.5; for (const p of P) { p.X = ((p.x + s) % W + W) % W - W / 2; p.d = (p.X - cam.x) ** 2 + (p.z - cam.z) ** 2; } P.sort((a, b) => b.d - a.d); P.forEach((p, i) => { pm.setMatrixAt(i, mx.makeScale(p.s, p.s, p.s).setPosition(p.X, p.y, p.z)); pic.array[i] = p.pic; }); pm.instanceMatrix.needsUpdate = pic.needsUpdate = true; }
  };
}
