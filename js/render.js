// Film pipeline: far world, near world, progressive refinement while the picture is still, glow, tone curve.
import * as THREE from 'three';
import { V } from './util.js';

// The second directional light is a probe: instead of lighting, it darkens sky light where it is blocked.
// Averaged over many random directions this is true ambient occlusion.
const C = THREE.ShaderChunk;
C.lights_fragment_begin = 'float skyOpen = 1.;\n' + C.lights_fragment_begin.replace(/(directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap[\s\S]*?: 1\.0;\s*#endif\s*)(RE_Direct\([^;]*\);)/, `$1
#if UNROLLED_LOOP_INDEX == 1
  { float nl = saturate( dot( geometryNormal, directLight.direction ) ), up = inverseTransformDirection( geometryNormal, viewMatrix ).y;
    skyOpen = mix( 1., 1. + ( directLight.color.r - 1. ) * min( nl * 4. / max( 1. + up, 1.3 ), 3. ), directionalLights[ 1 ].color.g ); }
#else
  $2
#endif`);
if (!C.lights_fragment_begin.includes('skyOpen = mix')) console.error('ambient occlusion hook did not apply');
C.lights_fragment_end = 'irradiance *= skyOpen;\n#if defined( USE_ENVMAP ) && defined( STANDARD )\n iblIrradiance *= skyOpen; radiance *= mix( 1., skyOpen, .55 );\n#endif\n' + C.lights_fragment_end;

const pass = (frag, uniforms, o) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: 'varying vec2 k;void main(){k=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 k;' + frag, ...o });
export function buildRender(renderer, scene, camera, env) {
  const H = THREE.HalfFloatType, live = new THREE.WebGLRenderTarget(4, 4, { type: H, samples: 4 }), acc = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType, depthBuffer: false })), hold = new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false }), glow = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(4, 4, { type: H, depthBuffer: false }));
  for (const t of acc) t.texture.minFilter = t.texture.magFilter = THREE.NearestFilter;
  const T = () => ({ value: null }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); q.frustumCulled = false; qs.add(q);
  const mAcc = pass('uniform sampler2D a,b;uniform float n;void main(){vec3 c=min(texture2D(b,k).rgb,vec3(30.));gl_FragColor=vec4(n<1.5?c:mix(texture2D(a,k).rgb,c,1./n),1.);}', { a: T(), b: T(), n: { value: 1 } });
  const mDown = pass('uniform sampler2D a;uniform vec2 s;uniform float first;void main(){vec3 c=vec3(0.);for(int i=0;i<4;i++){vec3 q=texture2D(a,k+s*(vec2(float(i%2),float(i/2))*2.-1.)).rgb;if(first>.5){float l=max(q.r,max(q.g,q.b));q=min(q,vec3(40.))*smoothstep(1.1,2.6,l)/(1.+l*.05);}c+=q*.25;}gl_FragColor=vec4(c,1.);}', { a: T(), s: { value: new THREE.Vector2() }, first: { value: 0 } });
  const mUp = pass('uniform sampler2D a;uniform vec2 s;void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(a,k+s*vec2(float(x),float(y))).rgb*(2.-abs(float(x)))*(2.-abs(float(y)))/16.;gl_FragColor=vec4(c*.72,1.);}', { a: T(), s: { value: new THREE.Vector2() } }, { blending: THREE.AdditiveBlending, transparent: true });
  const mOut = pass(`uniform sampler2D a,b,g;uniform float m,ex,vig,gl,t;
    vec3 fit(vec3 v){vec3 x=v*(v+.0245786)-.000090537,y=v*(.983729*v+.432951)+.238081;return x/y;}
    vec3 aces(vec3 c){c*=ex/.6;c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=fit(c);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
    void main(){vec3 c=mix(texture2D(a,k).rgb,texture2D(b,k).rgb,m)+texture2D(g,k).rgb*gl;vec2 q=k-.5;c*=1.-vig*dot(q,q);c=aces(max(c,0.));c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(.41667))-.055,step(.0031308,c));
    c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy+t,vec2(.06711056,.00583715))))-.5)/255.;gl_FragColor=vec4(c,1.);}`, { a: T(), b: T(), g: T(), m: { value: 0 }, ex: { value: 1 }, vig: { value: .32 }, gl: { value: .05 }, t: { value: 0 } });
  const draw = (m, to, auto = true) => { q.material = m; renderer.autoClear = auto; renderer.setRenderTarget(to); renderer.render(qs, qc); renderer.autoClear = true; };
  const farCam = new THREE.PerspectiveCamera(); farCam.matrixAutoUpdate = false; const size = new THREE.Vector2(), last = new THREE.Matrix4(), lastP = new THREE.Matrix4(), dir = V(0, 0, 0), sun0 = V(0, 0, 0);
  let n = 0;
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = i / b | 0; } return r; };
  return { get samples() { return n; }, reset() { n = 0; }, exposure(x) { mOut.uniforms.ex.value = x; },
    render({ still, max, ao, t }) {
      renderer.getDrawingBufferSize(size); const w = size.x, h = size.y; if (live.width !== w || live.height !== h) { live.setSize(w, h); hold.setSize(w, h); acc.forEach(a => a.setSize(w, h)); glow.forEach((g, i) => g.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); n = 0; }
      camera.updateMatrixWorld(); if (!still || !last.equals(camera.matrixWorld) || !lastP.equals(camera.projectionMatrix)) n = 0; last.copy(camera.matrixWorld); lastP.copy(camera.projectionMatrix);
      const keep = still && n >= max, probe = env.probe, sun = env.sun, P = camera.projectionMatrix, p8 = P.elements[8], p9 = P.elements[9];
      if (!keep) {
        n++; const go = still && n > 3;
        probe.color.setRGB(1, go && ao ? 1 : 0, 0);
        if (go) { // jitter the pixel, the sun's disc and the piece of sky being tested
          P.elements[8] += (halton(n, 2) - .5) * 2 / w; P.elements[9] += (halton(n, 3) - .5) * 2 / h; camera.projectionMatrixInverse.copy(P).invert();
          const a = halton(n, 5) * 6.283, r = Math.sqrt(halton(n, 7)) * .011; sun0.copy(sun.position); dir.copy(sun.position).sub(sun.target.position); const L = dir.length(); sun.position.x += Math.cos(a) * r * L; sun.position.z += Math.sin(a) * r * L; sun.position.y += Math.sin(a * 2) * r * L * .3; renderer.shadowMap.needsUpdate = true;
          if (ao) { const y = .04 + .96 * halton(n, 3), z = halton(n, 2) * 6.283, s = Math.sqrt(1 - y * y); probe.position.copy(probe.target.position).add(dir.set(Math.cos(z) * s, y, Math.sin(z) * s).multiplyScalar(150)); probe.shadow.needsUpdate = true; } }
        renderer.setRenderTarget(live); renderer.setClearColor(0, 1); renderer.clear();
        { farCam.matrixWorld.copy(camera.matrixWorld); farCam.matrixWorldInverse.copy(camera.matrixWorldInverse); farCam.projectionMatrix.copy(P); const nr = 12, fr = 260000; farCam.projectionMatrix.elements[10] = -(fr + nr) / (fr - nr); farCam.projectionMatrix.elements[14] = -2 * fr * nr / (fr - nr); farCam.projectionMatrixInverse.copy(farCam.projectionMatrix).invert(); farCam.matrixWorldAutoUpdate = false;
          const sm = renderer.shadowMap.enabled; renderer.autoClear = false; renderer.render(env.far, farCam); renderer.shadowMap.enabled = sm; renderer.clearDepth(); }
        renderer.autoClear = false; renderer.render(scene, camera); renderer.autoClear = true;
        if (still && n === 3) { mAcc.uniforms.b.value = live.texture; mAcc.uniforms.n.value = 1; draw(mAcc, hold); } // the last frame before refinement stays up until there is something better
        if (go) { sun.position.copy(sun0); P.elements[8] = p8; P.elements[9] = p9; camera.projectionMatrixInverse.copy(P).invert(); mAcc.uniforms.a.value = acc[0].texture; mAcc.uniforms.b.value = live.texture; mAcc.uniforms.n.value = n - 3; draw(mAcc, acc[1]); acc.reverse(); }
      }
      const mixv = still ? Math.min(1, Math.max(0, (n - 11) / 12)) : 0, base = still && n > 3 ? hold.texture : live.texture, src = mixv > .5 ? acc[0].texture : base;
      let from = src, fw = w, fh = h; for (let i = 0; i < 6; i++) { mDown.uniforms.a.value = from; mDown.uniforms.s.value.set(.5 / fw, .5 / fh); mDown.uniforms.first.value = i ? 0 : 1; draw(mDown, glow[i]); from = glow[i].texture; fw = glow[i].width; fh = glow[i].height; }
      for (let i = 5; i > 0; i--) { mUp.uniforms.a.value = glow[i].texture; mUp.uniforms.s.value.set(1 / glow[i].width, 1 / glow[i].height); draw(mUp, glow[i - 1], false); }
      const o = mOut.uniforms; o.a.value = base; o.b.value = acc[0].texture; o.g.value = glow[0].texture; o.m.value = mixv; o.t.value = still ? 0 : t % 64; draw(mOut, null);
    } };
}
