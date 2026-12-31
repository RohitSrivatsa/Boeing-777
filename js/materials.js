import * as THREE from 'three';
const S = o => new THREE.MeshStandardMaterial(o), P = o => new THREE.MeshPhysicalMaterial(o);
const D = THREE.DoubleSide;

// skin: goes transparent in X-ray. cut: sliced by the cutaway plane.
export const M = {
  fuselage: P({ roughness: .32, metalness: 0, clearcoat: 1, clearcoatRoughness: .06, alphaTest: .5 }),
  fin: P({ roughness: .32, clearcoat: 1, clearcoatRoughness: .06 }),
  fairing: P({ color: 0xc9cdd0, roughness: .38, clearcoat: .5, clearcoatRoughness: .2 }),
  nacelle: P({ roughness: .3, clearcoat: .8, clearcoatRoughness: .1, side: D }),
  wing: P({ roughness: .42, metalness: .15, clearcoat: .3, clearcoatRoughness: .3 }),
  surface: P({ color: 0xc3c8cb, roughness: .42, metalness: .1, clearcoat: .3, clearcoatRoughness: .3 }),
  slat: S({ color: 0xe3e6e8, roughness: .3, metalness: .7 }),
  inner: S({ color: 0x8c9a55, roughness: .75, side: THREE.BackSide, alphaTest: .5 }),
  primer: S({ color: 0x8c9a55, roughness: .7, side: D }),
  primerDark: S({ color: 0x66733f, roughness: .7, side: D }),
  polished: S({ color: 0xe6e8ea, roughness: .1, metalness: 1, side: D }),
  metal: S({ color: 0xa9adb0, roughness: .32, metalness: .9, side: D }),
  steel: S({ color: 0x83878b, roughness: .4, metalness: .9, side: D }),
  hot: S({ color: 0x8f7a68, roughness: .42, metalness: .9, side: D }),
  gold: S({ color: 0xb89a63, roughness: .38, metalness: .85, side: D }),
  titanium: S({ color: 0x9b9791, roughness: .3, metalness: .95, side: D }),
  blade: P({ color: 0x17191c, roughness: .3, metalness: .2, clearcoat: .9, clearcoatRoughness: .15, side: D }),
  black: S({ color: 0x1b1c1e, roughness: .6, side: D }),
  rubber: S({ color: 0x1a1a1b, roughness: .88 }),
  gear: S({ color: 0xd4d7d8, roughness: .35, metalness: .3 }),
  chrome: S({ color: 0xf2f4f5, roughness: .06, metalness: 1 }),
  glass: P({ color: 0x0c1418, roughness: .04, metalness: .1, clearcoat: 1, transparent: true, opacity: .5 }),
  cabinGlass: P({ color: 0x141c22, roughness: .08, clearcoat: 1, transparent: true, opacity: .82 }),
  frame: S({ color: 0x9ea3a6, roughness: .35, metalness: .8 }),
  line: S({ color: 0x4a4e52, roughness: .7, side: D, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  floor: S({ color: 0xb7a78c, roughness: .8 }),
  carpet: S({ color: 0x3f4a5c, roughness: 1 }),
  bins: S({ color: 0xe9e6e0, roughness: .5 }),
  galley: S({ color: 0xc6c8c8, roughness: .3, metalness: .5 }),
  lav: S({ color: 0xded8cc, roughness: .5 }),
  seatY: S({ color: 0x3f638f, roughness: .9 }), seatW: S({ color: 0x3c6b66, roughness: .9 }), seatJ: S({ color: 0x6f5a49, roughness: .8 }),
  cargo: S({ color: 0xc3c7c9, roughness: .35, metalness: .7 }),
  rib: S({ color: 0x8c9a55, roughness: .7, side: D }), stringer: S({ color: 0x66733f, roughness: .7, side: D }),
  sidewall: S({ color: 0xe8e4db, roughness: .8, side: THREE.BackSide, alphaTest: .5 }),
  reveal: S({ color: 0xe8e4db, roughness: .8, side: THREE.BackSide }),
  coreCowl: S({ color: 0x9b9791, roughness: .3, metalness: .95, side: D }), coreCowlIn: S({ color: 0x8f7a68, roughness: .42, metalness: .9, side: D }), duct: S({ color: 0xa9adb0, roughness: .32, metalness: .9, side: D }), fanCase: S({ color: 0xb89a63, roughness: .38, metalness: .85, side: D }), cascade: S({ color: 0x83878b, roughness: .4, metalness: .9, side: D }), vane: S({ color: 0xa9adb0, roughness: .32, metalness: .9, side: D }), cowlIn: S({ color: 0x8c9a55, roughness: .7, side: D }),
  orange: S({ color: 0xe2601c, roughness: .6 }), red: S({ color: 0xb5261e, roughness: .5 }),
  taupe: S({ color: 0x6d655c, roughness: .75, side: D }), taupeDark: S({ color: 0x3c3834, roughness: .8, side: D }),
  liner: S({ color: 0x443c37, roughness: .9, side: THREE.BackSide, alphaTest: .5 }),
  lining: S({ color: 0x8c857b, roughness: .9, side: D }), sheep: S({ color: 0xb9ab94, roughness: 1 }),
};
export const SKIN = ['fuselage', 'fin', 'fairing', 'nacelle', 'wing', 'surface', 'slat', 'inner', 'liner', 'sidewall', 'rib', 'stringer', 'reveal'];
export const CUT = ['reveal', 'fuselage', 'inner', 'fairing', 'liner', 'sidewall', 'rib', 'stringer', 'cabinGlass', 'frame'];
export const ENGCUT = ['nacelle', 'coreCowl', 'coreCowlIn', 'duct', 'cowlIn', 'fanCase', 'cascade', 'vane'];
M.nacelle.shadowSide = THREE.BackSide;
for (const k in M) { M[k].name = k; M[k].userData.opacity = M[k].opacity; M[k].userData.transparent = M[k].transparent; M[k].envMapIntensity = 1; }
