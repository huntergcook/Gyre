import * as THREE from 'three';
import { trimPatches, trimOn } from './trim.js';
import { build, N, METALS, RIMS } from './parts.js';
const S = 100, TAU = Math.PI * 2, V3 = THREE.Vector3;           // scene unit = 1 cm
const MAXT = 6;

// ---------- shared shader bits ----------
const FS = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.Camera();
const fsm = (u, f, o = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FS, fragmentShader: f, depthTest: false, depthWrite: false, ...o });
const T = v => ({ value: v });

function studio(renderer, mood) {
  // a small photographic studio: strip lights and soft boxes around a dark room
  const sc = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
  const add = (c, i, sx, sy, sz, x, y, z) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.scale.set(sx, sy, sz); m.position.set(x, y, z); sc.add(m); return m; };
  const room = add(mood.room, 1, 40, 40, 24, 0, 0, 6); room.material.side = THREE.BackSide;
  add('#ffffff', 11, 9, 5, .2, 2, 3, 13); add('#ffffff', 5, .3, 14, 2.4, -16, 0, 7); add(mood.rim, 9, 12, .3, 1.2, 4, 17, 8); add('#ffffff', 6, .3, 9, 6, 17, -6, 6); add('#dfe8f5', .9, 26, 26, .2, 0, 0, 16);
  add('#ffffff', 16, .8, 8, .2, -6, -2, 13); add(mood.fill, 3, 14, .3, 3, -3, -18, 5); add(mood.floor, .42, 30, 30, .2, 0, 0, -3);
  const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(sc, 0.015); p.dispose(); return rt.texture;
}

// ---------- meshes for one top ----------
function ringMesh(profile, R, seg, mat, crisp = true) {        // profile: [inset, z] or [{r}, z] swept round the contour
  const pos = [], idx = [], uv = []; let base = 0;
  const pt = (p, i) => { const a = i / seg * TAU, j = Math.round(i / seg * N) % N, r = p.r != null ? p.r : Math.max(0.2, R[j] * S - p.d); return [r * Math.cos(a), r * Math.sin(a), p.z]; };
  for (let k = 0; k < profile.length - 1; k++) {
    for (const p of [profile[k], profile[k + 1]]) for (let i = 0; i <= seg; i++) { const q = pt(p, i); pos.push(...q); uv.push(q[0] / 5.6 + .5, q[1] / 5.6 + .5); }
    for (let i = 0; i < seg; i++) { const a = base + i, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, b, d, a, d, c); }
    base += 2 * (seg + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // weld normals across the seam
  const n = g.attributes.normal, row = seg + 1; for (let r = 0; r < pos.length / 3 / row; r++) { const a = r * row, b = a + seg, v = new V3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  const m = new THREE.Mesh(g, mat); m.userData.reshape = R2 => {                 // follow a dented outline
    const P = g.attributes.position, at = (p, i) => { const a = i / seg * TAU, j = Math.round(i / seg * N) % N, r = p.r != null ? p.r : Math.max(.2, R2[j] * S - p.d); return [r * Math.cos(a), r * Math.sin(a), p.z]; }; let q = 0;
    for (let k = 0; k < profile.length - 1; k++) for (const p of [profile[k], profile[k + 1]]) { if (p.r == null) for (let i = 0; i <= seg; i++) { const v = at(p, i); P.setXYZ(q + i, v[0], v[1], v[2]); } q += seg + 1; }
    P.needsUpdate = true; g.computeVertexNormals(); const n = g.attributes.normal, row = seg + 1; for (let r = 0; r < P.count / row; r++) { const a = r * row, b = a + seg; const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); }
  };
  return m;
}
function skin(spec, c) {                                        // planar textures painted from the real contour
  const Z = 1024, mk = () => { const e = document.createElement('canvas'); e.width = e.height = Z; const x = e.getContext('2d'); x.translate(Z / 2, Z / 2); x.scale(Z / 5.6, Z / 5.6); return [e, x]; };
  const [ce, C] = mk(), [me, M] = mk(), b = spec.blade, metal = METALS[b.metal], n = Math.max(1, Math.round(b.lobes)), dir = spec.spin;
  const inner = b.body && b.body !== b.metal && b.split > 0 ? METALS[b.body] : null; const hex = v => '#' + new THREE.Color(v).getHexString(), mc = hex(metal.color);
  C.fillStyle = mc; C.fillRect(-3, -3, 6, 6); M.fillStyle = `rgb(0,${metal.rough * 255 | 0},${metal.plastic ? 0 : 255})`; M.fillRect(-3, -3, 6, 6); if (inner) { const r = Math.max(b.inner + .8, b.R - b.depth - b.split) / 10; C.fillStyle = hex(inner.color); C.beginPath(); C.arc(0, 0, r, 0, TAU); C.fill(); C.strokeStyle = 'rgba(0,0,0,.5)'; C.lineWidth = .02; C.stroke(); M.fillStyle = `rgb(0,${inner.rough * 255 | 0},255)`; M.beginPath(); M.arc(0, 0, r, 0, TAU); M.fill(); }
  // turned finish: fine concentric tool marks
  for (let r = 1.2; r < 2.7; r += 0.011) { const v = Math.random(); M.strokeStyle = `rgba(0,${(metal.rough * 255 + (v - .5) * 60) | 0},${metal.plastic ? 0 : 255},.55)`; M.lineWidth = .012; M.beginPath(); M.arc(0, 0, r, 0, TAU); M.stroke(); C.strokeStyle = v > .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)'; C.lineWidth = .012; C.beginPath(); C.arc(0, 0, r, 0, TAU); C.stroke(); }
  const path = (x, f) => { x.beginPath(); for (let i = 0; i <= N; i += 2) { const [r, a] = f(i % N, i / N * TAU); i ? x.lineTo(r * Math.cos(a), r * Math.sin(a)) : x.moveTo(r * Math.cos(a), r * Math.sin(a)); } x.closePath(); };
  const [c0, c1, c2] = spec.colors, ri = b.inner / 10, Rm = b.R / 10;
  // painted panels, one per lobe, swept with the spin
  for (let k = 0; k < (trimOn(spec.trim) ? 0 : n); k++) {
    const w = TAU / n, a0 = dir * (k + .16) * w, a1 = dir * (k + .80) * w, ac = !dir || dir < 0; const seg = (x, r0, r1, sk) => { x.beginPath(); x.arc(0, 0, r1, a0 + dir * sk, a1 + dir * sk * .4, ac); x.arc(0, 0, r0, a1, a0, !ac); x.closePath(); };
    seg(C, ri + .16, (ri + Rm) / 2 + .02, .16); C.fillStyle = c0; C.fill(); C.lineWidth = .03; C.strokeStyle = 'rgba(0,0,0,.55)'; C.stroke();
    seg(M, ri + .16, (ri + Rm) / 2 + .02, .16); M.fillStyle = 'rgb(0,70,0)'; M.fill();
    // milled slot
    const am = dir * (k + .5) * w, rs = (ri + Rm) / 2 + .24; for (const x of [C, M]) { x.beginPath(); x.arc(0, 0, rs, am - w * .2, am + w * .2); x.lineWidth = .07; x.lineCap = 'round'; x.strokeStyle = x === C ? 'rgba(12,13,16,.85)' : 'rgb(0,200,0)'; x.stroke(); }
  }
  // cap: colour disc with a simple emblem built from the lobe count
  C.fillStyle = c1; C.beginPath(); C.arc(0, 0, ri + .05, 0, TAU); C.fill(); M.fillStyle = 'rgb(0,80,0)'; M.beginPath(); M.arc(0, 0, ri + .05, 0, TAU); M.fill();
  C.strokeStyle = c0; C.lineWidth = .07; C.beginPath(); C.arc(0, 0, ri - .12, 0, TAU); C.stroke();
  const m = n < 3 ? n * 2 : n > 6 ? 6 : n; C.fillStyle = c0; for (let k = 0; k < m; k++) { const a = k / m * TAU, d = dir; C.beginPath(); C.moveTo(.34 * Math.cos(a), .34 * Math.sin(a)); C.quadraticCurveTo((ri - .2) * Math.cos(a + d * .12), (ri - .2) * Math.sin(a + d * .12), (ri - .22) * Math.cos(a + d * 1.9 / m * 1.5), (ri - .22) * Math.sin(a + d * 1.9 / m * 1.5)); C.quadraticCurveTo(.6 * Math.cos(a + d * 1.2 / m), .6 * Math.sin(a + d * 1.2 / m), .34 * Math.cos(a), .34 * Math.sin(a)); C.fill(); }
  C.fillStyle = c2; C.beginPath(); C.arc(0, 0, .34, 0, TAU); C.fill(); C.strokeStyle = 'rgba(0,0,0,.6)'; C.lineWidth = .03; C.stroke();
  if (RIMS[b.rim].E) { const rub = b.rim === 'rubber'; for (const [x, f] of [[C, rub ? '#1b1c1f' : c2], [M, rub ? 'rgb(0,215,0)' : 'rgb(0,110,0)']]) { x.save(); path(x, i => [c.R[i] * S + .2, i / N * TAU]); x.lineWidth = .62; x.strokeStyle = f; x.stroke(); x.restore(); } }
  const tex = (e, srgb) => { const t = new THREE.CanvasTexture(e); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return [tex(ce, true), tex(me, false)];
}
// moulded plastic: the physics' own surface with side walls, as one geometry per colour
function trimMesh(spec, d, z1, plas) {
  const t = spec.trim, n = Math.min(12, t.n || 3), pat = trimPatches(spec.blade, t, d.c.R, spec.spin, n * (t.layers > 1 ? 2 : 1) > 6 ? 12 : 18, n * (t.layers > 1 ? 2 : 1) > 6 ? 10 : 16), g = new THREE.Group(), fin = t.finish || 'glossy';
  for (let L = 0; L < 2; L++) {
    const pos = [], idx = [], uv = [], put = (x, y, z) => { pos.push(x * S, y * S, z); uv.push(x * S / 5.6 + .5, y * S / 5.6 + .5); return pos.length / 3 - 1; };
    for (const { layer, nu, nv, P } of pat) {
      if (layer !== L) continue; const w = nv + 1, base = pos.length / 3; for (let i = 0; i < P.length; i += 3) put(P[i], P[i + 1], z1 + P[i + 2] * S);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * w + j, b = a + 1, c = a + w, e = c + 1; idx.push(a, c, e, a, e, b); }
      const loop = []; for (let j = 0; j < nv; j++) loop.push(j); for (let i = 0; i < nu; i++) loop.push(i * w + nv); for (let j = nv; j > 0; j--) loop.push(nu * w + j); for (let i = nu; i > 0; i--) loop.push(i * w);
      const top = [], bot = []; for (const k of [...loop, loop[0]]) { const x = P[k * 3], y = P[k * 3 + 1]; top.push(put(x, y, z1 + P[k * 3 + 2] * S)); bot.push(put(x, y, z1 - .05)); } for (let i = 0; i < loop.length; i++) idx.push(top[i], bot[i + 1], bot[i], top[i], top[i + 1], bot[i + 1]);
    }
    if (!idx.length) continue; const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); o.setIndex(idx); o.computeVertexNormals();
    const col = spec.colors[L ? 2 : 0], m = fin === 'clear' ? plas(col, .05, { transparent: true, opacity: .62, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.8 }) : fin === 'pearl' ? plas(col, .28, { clearcoat: 1, clearcoatRoughness: .06, iridescence: 1, iridescenceIOR: 1.7, iridescenceThicknessRange: [180, 420] }) : fin === 'matte' ? plas(col, .78, { clearcoat: 0 }) : fin === 'chrome' ? plas(new THREE.Color(col).lerp(new THREE.Color('#ffffff'), .42), .12, { metalness: 1, clearcoat: 1, envMapIntensity: 1.7 }) : plas(col, .2, { clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.4 });
    m.side = THREE.DoubleSide; g.add(new THREE.Mesh(o, m));
  }
  return g;
}
// eight abstract badges, drawn in a unit disc
function emblem(k) {
  const s = new THREE.Shape(), pg = p => p.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)), star = (n, a, b, o = Math.PI / 2) => pg(Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? b : a, t = o + i * Math.PI / n; return [r * Math.cos(t), r * Math.sin(t)]; }));
  if (k === 0) star(3, 1, .3); else if (k === 1) pg([[.18, 1], [-.62, -.12], [-.08, -.12], [-.2, -1], [.62, .2], [.08, .2]]);
  else if (k === 2) { s.moveTo(-1, 0); s.quadraticCurveTo(0, 1.05, 1, 0); s.quadraticCurveTo(0, -1.05, -1, 0); const h = new THREE.Path(); h.absarc(0, 0, .26, 0, TAU, true); s.holes.push(h); }
  else if (k === 3) { s.absarc(0, 0, .95, 0, TAU, false); const h = new THREE.Path(); h.absarc(0, 0, .58, 0, TAU, true); s.holes.push(h); }
  else if (k === 4) { pg(Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)])); const h = new THREE.Path(); h.absarc(0, 0, .42, 0, TAU, true); s.holes.push(h); }
  else if (k === 5) star(8, 1, .62); else if (k === 6) { s.absarc(0, 0, .95, .75, TAU - .75, false); s.absarc(.42, 0, .70, TAU - 1.17, 1.17, true); }
  else { s.moveTo(0, 1); s.bezierCurveTo(.25, .35, .85, .15, .6, -.45); s.bezierCurveTo(.4, -1.05, -.4, -1.05, -.6, -.45); s.bezierCurveTo(-.7, 0, -.2, .3, 0, 1); }
  return s;
}
function badge(spec, z, plas) {
  const g = new THREE.Group(), c = spec.colors, r = .60, disc = new THREE.Mesh(new THREE.LatheGeometry([[r + .07, z - .22], [r + .07, z - .03], [r + .02, z + .02], [r - .04, z + .03], [r - .08, z], [0, z - .005]].map(q => new THREE.Vector2(...q)), 56), plas(c[1], .22, { clearcoat: 1, side: THREE.DoubleSide })); disc.geometry.rotateX(Math.PI / 2);
  const e = new THREE.ExtrudeGeometry(emblem(((spec.emblem | 0) % 8 + 8) % 8), { depth: .11, bevelEnabled: true, bevelThickness: .06, bevelSize: .05, bevelOffset: -.05, bevelSegments: 2, curveSegments: 10 }); e.scale(r * .74, r * .74, r * .74); e.translate(0, 0, z - .005);
  const l = new THREE.Color(c[1]), lum = v => { const q = new THREE.Color(v); return q.r * .3 + q.g * .6 + q.b * .1; }, face = Math.abs(lum(c[2]) - lum(c[1])) > Math.abs(lum(c[0]) - lum(c[1])) ? c[2] : c[0]; g.add(disc, new THREE.Mesh(e, plas(face, .16, { metalness: .35, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.5 }))); return g;
}
export function makeTopMesh(spec) {
  const d = build(spec), g = new THREE.Group(), [map, orm] = skin(spec, d.c), b = spec.blade, seg = N;                                             // drawn at the physics' own resolution, so dents, burrs and missing teeth are real geometry
  const metal = new THREE.MeshPhysicalMaterial({ map, metalnessMap: orm, roughnessMap: orm, metalness: 1, roughness: 1, clearcoat: .25, clearcoatRoughness: .25, envMapIntensity: 2.1 });
  const plas = (c, r = .32, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: .6, clearcoatRoughness: .2, ...o });
  const z0 = d.zlo * S, z1 = d.zhi * S, bv = -Math.sin(b.bevel * Math.PI / 180) * (z1 - z0), ri = b.inner / 10, lo = Math.max(0, bv), hi = Math.max(0, -bv);
  const blade = new THREE.Group(), tr = trimOn(spec.trim);
  blade.add(ringMesh([{ r: ri, z: z0 + .05 }, { d: .26 + lo, z: z0 }, { d: .05 + lo, z: z0 + .09 }, { d: .0 + lo * .8, z: z0 + .16 }, { d: 0 + hi * .8, z: z1 - .14 }, { d: .07 + hi, z: z1 - .05 }, { d: .22 + hi, z: z1 }, { d: .5 + hi, z: z1 - .015 }, { r: ri + .42, z: z1 - .07 }, { r: ri + .1, z: z1 + .03 }, { r: ri + .02, z: z1 - .1 }], d.c.R, seg, metal));
  const cap = new THREE.Mesh(new THREE.LatheGeometry([...(tr ? [[ri + .03, z1 - .12], [ri + .01, z1 + .005], [ri - .16, z1 + .015], [0, z1 + .015]] : [[ri + .03, z1 - .12], [ri + .01, z1 + .02], [ri - .16, z1 + .1], [ri - .42, z1 + .09], [.62, z1 + .16], [0, z1 + .16]])].map(p => new THREE.Vector2(...p)), 96), new THREE.MeshPhysicalMaterial({ map, roughness: .28, clearcoat: 1, clearcoatRoughness: .08 }));
  { const hub = new THREE.Mesh(new THREE.LatheGeometry([[ri + .02, z0 + .1], [ri - .08, z0 + .2], [1.0, z0 + .24], [.2, z0 + .24]].map(q => new THREE.Vector2(...q)), 72), plas(spec.colors[1], .5, { side: THREE.DoubleSide })); hub.geometry.rotateX(Math.PI / 2); blade.add(hub); }
  cap.geometry.rotateX(Math.PI / 2); { const q = cap.geometry.attributes, u = q.uv, p = q.position; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 5.6 + .5, p.getY(i) / 5.6 + .5); } cap.material.side = THREE.DoubleSide; blade.add(cap);
  if (tr) blade.add(trimMesh(spec, d, z1, plas)); blade.add(badge(spec, z1 + (tr ? .16 + Math.min(.26, (spec.trim.h || 3) * .05) : .24), plas));
  const low = new THREE.Group(), cz = d.pieces[1].zlo * S, ch = d.pieces[1].zhi * S;
  low.add(ringMesh([{ r: .3, z: cz }, { d: .1, z: cz }, { d: 0, z: cz + .08 }, { d: 0, z: ch - .3 }, { d: .12, z: ch - .2 }, { r: .7, z: ch }, { r: .62, z: ch }, { r: .58, z: ch - .12 }, { r: .02, z: ch - .12 }], d.pieces[1].c.R, 180, plas(spec.colors[1], .36)));
  const tp = [[0, 0]], rg = d.tipRings.map(q => ({ rd: q.rd * S, rf: q.rf * S, z: q.z * S })), prof = [];
  for (const q of rg) for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * .42; prof.push([q.rd + q.rf * Math.cos(a), q.z + q.rf * Math.sin(a)]); }
  prof.sort((a, c) => a[1] - c[1]); let mr = -1; const clean = [[0, prof[0][1]]]; for (const p of prof) if (p[0] > mr) { mr = p[0]; clean.push(p); } const gz = Math.min(cz - .05, Math.max(clean.at(-1)[1] + .06, .28)), gr = d.gear * S;
  clean.push([gr * .82, gz], [gr, gz + .05], [gr, gz + .2], [gr * .8, gz + .26], [gr * .8, cz + .02]);
  const soft = spec.tip === 'rubber', tip = new THREE.Mesh(new THREE.LatheGeometry(clean.map(p => new THREE.Vector2(p[0], p[1])), 64), plas(soft ? '#26282c' : spec.colors[2], soft ? .75 : .3)); tip.geometry.rotateX(Math.PI / 2); tip.material.side = THREE.DoubleSide; low.add(tip);
  { const t = new THREE.InstancedMesh(new THREE.BoxGeometry(.11, .07, .17), tip.material, 16), o = new THREE.Object3D(); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; o.position.set(Math.cos(a) * gr, Math.sin(a) * gr, gz + .125); o.rotation.z = a; o.updateMatrix(); t.setMatrixAt(i, o.matrix); } low.add(t); }
  g.add(blade, low); g.traverse(o => { o.layers.set(1); o.castShadow = o.receiveShadow = true; });
  g.userData = { def: d, blade, low, spec, rim: blade.children[0], tex: map, orm }; return g;
}
export function disposeTree(o) { o.traverse(m => { if (m.geometry) m.geometry.dispose(); const k = m.material; if (k) for (const q of Array.isArray(k) ? k : [k]) { for (const t of ['map', 'metalnessMap']) q[t]?.dispose?.(); q.dispose(); } }); }

// ---------- stage ----------
export class Stage {
  constructor(canvas, quality) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.toneMapping = THREE.NoToneMapping; r.localClippingEnabled = true; this.nearPlane = new THREE.Plane(new V3(0, -1, 0), 0); this.farPlane = new THREE.Plane(new V3(0, 1, 0), 0);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, 4, 400); this.cam.up.set(0, 0, 1);
    this.mood = { room: '#0b0c0e', rim: '#ffd9b8', fill: '#a9c4e8' }; this.scene.environmentIntensity = .62;
    const key = this.key = new THREE.SpotLight('#fff4e6', 12500, 0, .36, .6, 2); key.position.set(-16, -22, 52); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 25; key.shadow.camera.far = 90; key.shadow.bias = -.0004; key.shadow.normalBias = .04; key.shadow.radius = 5;
    const rim = new THREE.DirectionalLight('#bcd4ff', .7); rim.position.set(20, 34, 18); this.flash = [new THREE.PointLight('#ffd6a0', 0, 30, 2), new THREE.PointLight('#ffd6a0', 0, 30, 2)];
    this.scene.add(key, key.target, rim, ...this.flash); key.shadow.camera.layers.enableAll(); for (const l of [key, rim, ...this.flash]) l.layers.enableAll();
    this.u = { uN: T(0), uP: T(Array.from({ length: MAXT }, () => new THREE.Vector4())), uAx: T(Array.from({ length: MAXT }, () => new V3(0, 0, 1))), uC: T(Array.from({ length: MAXT }, () => new THREE.Color())), uTrail: T(null), uHalf: T(20), uWear: T(1), uShowPath: T(1) };
    this.tops = []; this.sparks = new Sparks(this.scene); this.debris = new Debris(this.scene); this.arena = null; this.blobs = [];
    this.trail = new Trail(r); this.u.uTrail.value = this.trail.rt.texture;
    this.buildDeck(); this.setQuality(quality); this.shake = 0; this.time = 0;
  }
  setQuality(q) { this.q = { low: { k: 4, ms: 0, px: 1, dof: 0, sh: 1024 }, mid: { k: 8, ms: 2, px: 1.35, dof: 0, sh: 2048 }, high: { k: 16, ms: 4, px: 1.6, dof: 1, sh: 2048 }, ultra: { k: 40, ms: 8, px: 2, dof: 1, sh: 4096 } }[q]; this.key.shadow.mapSize.set(this.q.sh, this.q.sh); this.key.shadow.map?.dispose(); this.key.shadow.map = null; this.qn = q; this.w = 0; }
  resize(w, h) {
    const p = Math.min(devicePixelRatio || 1, this.q.px); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.r.setPixelRatio(1); this.r.setSize(Math.round(w * p), Math.round(h * p), false);
    const W = Math.round(w * p), H = Math.round(h * p); for (const t of this.rts || []) t.dispose(); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    const A = this.A = new THREE.WebGLRenderTarget(W, H, { ...o, samples: this.q.ms }); A.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    this.K = new THREE.WebGLRenderTarget(W, H, o); this.Acc = new THREE.WebGLRenderTarget(W, H, { ...o, depthBuffer: false }); this.Mix = new THREE.WebGLRenderTarget(W, H, o); this.Dof = new THREE.WebGLRenderTarget(W, H, { ...o, depthBuffer: false });
    this.B = []; let bw = W, bh = H; for (let i = 0; i < 6; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.B.push(new THREE.WebGLRenderTarget(bw, bh, { ...o, depthBuffer: false })); }
    this.rts = [A, this.K, this.Acc, this.Mix, this.Dof, ...this.B]; this.W = W; this.H = H; this.cam.aspect = W / H; this.cam.updateProjectionMatrix();
    if (!this.m) this.materials();
  }
  materials() {
    const nd = `precision highp float; varying vec2 vUv; uniform sampler2D t; uniform sampler2D t2; uniform sampler2D t3; uniform vec2 px; uniform float k;`;
    this.m = {
      add: fsm({ t: T(null), k: T(1) }, nd + `void main(){ vec4 c=texture2D(t,vUv); gl_FragColor=vec4(min(c.rgb,vec3(60.))*k,c.a*k); }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true }),
      mix: fsm({ t: T(null), t2: T(null) }, nd + `void main(){ vec4 a=texture2D(t,vUv), b=texture2D(t2,vUv); float c=clamp(b.a,0.,1.); gl_FragColor=vec4(a.rgb*(1.-c)+b.rgb, c); }`),
      dof: fsm({ t: T(null), t2: T(null), t3: T(null), px: T(new THREE.Vector2()), foc: T(50), ap: T(1), nf: T(new THREE.Vector2()), k: T(0) }, nd + `uniform float foc,ap; uniform vec2 nf;
        float z(vec2 u){ float d=texture2D(t2,u).x*2.-1.; return 2.*nf.x*nf.y/(nf.y+nf.x-d*(nf.y-nf.x)); }
        float coc(vec2 u){ float c=clamp(ap*abs(1./foc-1./z(u))*foc,0.,1.); return c*(1.-texture2D(t3,u).a); }
        void main(){ float c0=coc(vUv); vec3 s=texture2D(t,vUv).rgb; float w=1.; float R=11.; float a=k;
          for(int i=1;i<34;i++){ float f=sqrt(float(i)/34.); a+=2.39996; vec2 u=vUv+vec2(cos(a),sin(a))*f*R*px*max(c0,.001)*1.; float c=coc(u); float q=smoothstep(f*c0-.15,f*c0+.05,c+.1); s+=min(texture2D(t,u).rgb,vec3(8.))*q; w+=q; }
          gl_FragColor=vec4(s/w,1.); }`),
      down: fsm({ t: T(null), px: T(new THREE.Vector2()), k: T(0) }, nd + `void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); vec3 s=min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(40.)); if(k>0.){ float l=max(s.r,max(s.g,s.b)); s*=max(0.,l-k)/(l+1e-4);} c+=s*w; } gl_FragColor=vec4(c/16.,1.); }`),
      up: fsm({ t: T(null), px: T(new THREE.Vector2()), k: T(1) }, nd + `void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); c+=texture2D(t,vUv+vec2(x,y)*px).rgb*w; } gl_FragColor=vec4(c/16.*k,1.); }`, { blending: THREE.AdditiveBlending, transparent: true }),
      out: fsm({ t: T(null), t2: T(null), k: T(0), asp: T(1), exp: T(1), px: T(new THREE.Vector2()), fade: T(0) }, nd + `uniform float asp,exp,fade;
        vec3 agx(vec3 v){ const mat3 A=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
          v=A*v; v=clamp(log2(max(v,1e-10)),-12.47393,4.026069); v=(v+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2; v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
          float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.18)); v=l*0.+mix(vec3(dot(v,vec3(.2126,.7152,.0722))),v,1.22);
          const mat3 B=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return B*v; }
        float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+k)*43758.5453); }
        void main(){ vec2 d=vUv-.5; float r=dot(d*vec2(asp,1.),d*vec2(asp,1.)); vec2 o=d*r*.0028; vec3 c=vec3(texture2D(t,vUv+o).r,texture2D(t,vUv).g,texture2D(t,vUv-o).b); c+=texture2D(t2,vUv).rgb*.085; c*=exp*(1.-.42*smoothstep(.12,.95,r)); c=agx(c); c+= (h(gl_FragCoord.xy)-.5)*.016; gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1.))*(1.-fade),1.); }`),
      depth: new THREE.MeshBasicMaterial({ colorWrite: false }),
    };
  }
  pass(mat, target, clear) { quad.material = mat; this.r.setRenderTarget(target); if (clear) { this.r.setClearColor(0, 0); this.r.clear(true, false, false); } this.r.render(qScene, qCam); }

  buildDeck() {
    // the bench the stadium sits on: dark oiled steel with a faint scribed grid
    const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.fillStyle = '#6a6a6a'; x.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 5200; i++) { const v = 85 + Math.random() * 60 | 0; x.strokeStyle = `rgba(${v},${v},${v},.22)`; x.lineWidth = .6 + Math.random(); const y = Math.random() * 1024, a = Math.random() * 1024, l = 60 + Math.random() * 400; x.beginPath(); x.moveTo(a, y); x.lineTo(a + l, y + (Math.random() - .5) * 3); x.stroke(); }
    x.strokeStyle = 'rgba(30,30,30,.9)'; x.lineWidth = 2; for (let i = 0; i <= 4; i++) { const p = i * 256; x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 1024); x.moveTo(0, p); x.lineTo(1024, p); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9); t.anisotropy = 8;
    this.deck = new THREE.Mesh(new THREE.CircleGeometry(180, 64), new THREE.MeshStandardMaterial({ color: '#15171a', metalness: .75, roughness: .9, roughnessMap: t })); this.deck.position.z = -4.75; this.deck.receiveShadow = true; this.scene.add(this.deck);
  }
  setArena(ar, pal) {
    this.pal = pal; this.bg = pal.sky || '#0a0b0d'; { const m = this.deck.material; m.color.set(pal.mat || '#15171a'); m.metalness = .05; m.roughness = .95; }
    if (this.arena) { this.scene.remove(this.arena); disposeTree(this.arena); for (const o of this.occ) o.geometry.dispose(); } const g = this.arena = new THREE.Group(), R = ar.R, u = this.u; this.ar = ar; this.occ = [];
    const o = [0, 0, 0], P = (a, rho) => { const q = ar.polar(a, rho); return [Math.cos(a) * q, Math.sin(a) * q]; };
    const inGap = a => ar.gap && ar.gap.some(k => { let d = a - k[0]; d -= Math.floor(d / TAU) * TAU; return d < k[1]; });
    // floor
    const nr = 150, na = 288, pos = [], nor = [], idx = []; for (let i = 0; i <= nr; i++) for (let j = 0; j <= na; j++) { const rho = R * Math.pow(i / nr, .85) * .99995 + 1e-6, a = j / na * TAU, [x, y] = P(a, rho); ar.floor(x, y, o); const l = Math.hypot(o[1], o[2], 1); pos.push(x * S, y * S, o[0] * S); nor.push(-o[1] / l, -o[2] / l, 1 / l); }
    for (let i = 0; i < nr; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + 1, c = a + na + 1, d = c + 1; idx.push(a, c, d, a, d, b); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); fg.setIndex(idx);
    const fm = new THREE.MeshPhysicalMaterial({ color: pal.floor, roughness: .34, clearcoat: .35, clearcoatRoughness: .12 }); fm.onBeforeCompile = sh => { Object.assign(sh.uniforms, u, { uLine: T(new THREE.Color(pal.line)), uR: T(ar.rail ? ar.rail.R * S : R * S * .7) }); u.uHalf.value = this.half = (ar.cfg.shape === 'round' ? R : R * 1.35) * S * 1.02; floorShader(sh); }; fm.customProgramCacheKey = () => 'floor';
    const floor = new THREE.Mesh(fg, fm); floor.receiveShadow = true; g.add(floor); this.floorMesh = floor; this.occ.push(floor);
    this.trail.half = (ar.cfg.shape === 'round' ? R : R * 1.35) * S * 1.02; u.uHalf.value = this.trail.half;
    // generic strip builder along the outline
    const strip = (rows, a0, a1, mat, cast = true, n = 288) => { const p = [], ix = [], m = Math.max(4, Math.round(n * (a1 - a0) / TAU)); rows.forEach(([rho, z]) => { for (let j = 0; j <= m; j++) { const [x, y] = P(a0 + (a1 - a0) * j / m, rho); p.push(x * S, y * S, z * S); } }); for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1; ix.push(a, b, d, a, d, c); } const k = new THREE.BufferGeometry(); k.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); k.setIndex(ix); k.computeVertexNormals(); const q = new THREE.Mesh(k, mat); q.castShadow = cast; q.receiveShadow = true; g.add(q); return q; };
    const body = new THREE.MeshPhysicalMaterial({ color: pal.body, roughness: .42, clearcoat: .3, clearcoatRoughness: .3, side: THREE.DoubleSide }), trim = new THREE.MeshPhysicalMaterial({ color: pal.line, roughness: .3, clearcoat: .7, side: THREE.DoubleSide });
    const hR = ar.open ? ar.hR - .0012 : ar.hR, arcs = []; if (ar.gap) { const s = [...ar.gap].sort((a, b) => a[0] - b[0]); s.forEach((k, i) => { const n = s[(i + 1) % s.length]; arcs.push([k[0] + k[1], n[0] + (i === s.length - 1 ? TAU : 0)]); }); } else arcs.push([0, TAU]);
    if (ar.open) { this.occ.push(strip([[R * .9999, hR], ...(ar.kerb ? [[R, ar.kerb - .0006], [R + .0005, ar.kerb], [R + .0012, ar.kerb], [R + .0015, ar.kerb - .0006]] : []), [R + .0015, hR - .002], [R + .0015, hR - .012], [R - .006, hR - .016], [R - .01, -.052]], 0, TAU, body)); strip([[R + .0016, hR - .004], [R + .0019, hR - .0045], [R + .0019, hR - .0075], [R + .0016, hR - .008]], 0, TAU, trim); }
    else for (const [a0, a1] of arcs) {
      const top = ar.wall.top, w = .0032;
      this.occ.push(strip([[R + .0002, hR], [R + .0002, hR + .003], [R + w + .002, hR + .003], [R + w + .010, hR - .004], [R + w + .016, -.052]], a0, a1, body));
      strip([[R + w + .0035, hR + .0022], [R + w + .0062, hR + .0004]], a0, a1, trim, false);
      const rip = this.uRip ||= { uWa: T(new Float32Array(12)), uWb: T(new Float32Array(12)), uTop: T(1) }; rip.uTop.value = top * S;
      const glass = o => { const m = new THREE.MeshPhysicalMaterial({ color: pal.glass, metalness: 0, roughness: .06, transparent: true, opacity: .13, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6, ...o }); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, rip); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWa[12],uWb[12],uTop;').replace('#include <begin_vertex>', `#include <begin_vertex>
        { float a=atan(position.y,position.x), z=clamp((position.z-uTop+4.)/4.,0.,1.), y=0.; for(int n=0;n<12;n++) y+=uWa[n]*cos(float(n)*a)+uWb[n]*sin(float(n)*a); transformed.xy+=normalize(position.xy)*y*100.*z*z*(3.-z)*.5; }`); }; m.customProgramCacheKey = () => 'wall'; return m; };
      const mk = (l, sd) => { const m = strip([[R + .0002, hR + .003], [R + .0002, top], [R + w, top], [R + w, hR + .003]], a0, a1, glass({ clippingPlanes: [sd], depthTest: l === 0 }), false); m.receiveShadow = false; m.layers.set(l); m.renderOrder = 5; const e = strip([[R, top - .0004], [R + .0003, top + .0003], [R + w - .0003, top + .0003], [R + w, top - .0004]], a0, a1, glass({ opacity: .55, clippingPlanes: [sd], depthTest: l === 0, emissive: pal.glass, emissiveIntensity: .12 }), false); e.receiveShadow = false; e.layers.set(l); e.renderOrder = 6; };
      mk(0, this.farPlane); mk(2, this.nearPlane);
    }
    if (ar.lid) { // clear dome with a launch opening
      const L = ar.lid, rows = [], n = 14; for (let i = 0; i <= n; i++) { const r = L.ro + (R + .0032 - L.ro) * i / n; rows.push([r, L.z(Math.min(r, R)) + .0004]); }
      const dome = o => new THREE.MeshPhysicalMaterial({ color: pal.glass, metalness: 0, roughness: .05, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.5, ...o }), ring = [[L.ro + .0002, L.zo - .0022], [L.ro - .0012, L.zo - .0004], [L.ro - .0008, L.zo + .0016], [L.ro + .0014, L.zo + .0022], [L.ro + .0040, L.zo + .0008], [L.ro + .0036, L.zo - .0008]];
      for (const [l, sd] of [[0, this.farPlane], [2, this.nearPlane]]) { const m = strip(rows, 0, TAU, dome({ clippingPlanes: [sd], depthTest: l === 0 }), false); m.receiveShadow = false; m.layers.set(l); m.renderOrder = 7; const e = strip(ring, 0, TAU, new THREE.MeshPhysicalMaterial({ color: pal.line, roughness: .3, clearcoat: .7, side: THREE.DoubleSide, transparent: true, opacity: l ? .5 : 1, clippingPlanes: [sd], depthTest: l === 0 }), false); e.receiveShadow = false; e.layers.set(l); e.renderOrder = 8; }
    }
    if (ar.gap) { // pocket trays and posts
      for (const [a0, w] of ar.gap) { this.occ.push(strip([[R, hR], [R + .0012, hR + .002], [R + .0014, hR + .007], [R + .003, hR + .0076], [R + .0044, hR + .006], [R + .005, -.045], [R + .07, -.045], [R + .072, -.03], [R + .075, -.03], [R + .077, -.052]], a0, a0 + w, body)); strip([[R + .0016, hR + .0071], [R + .0028, hR + .0078], [R + .0040, hR + .0068]], a0, a0 + w, trim, false);
        for (const e of [0, 1]) { const a = a0 + e * w, q = [[R + .001, .0], [R + .076, 0]].map(k => P(a, k[0])), m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), body), dx = (q[1][0] - q[0][0]) * S, dy = (q[1][1] - q[0][1]) * S; m.scale.set(Math.hypot(dx, dy), .22, 3.4); m.position.set((q[0][0] + q[1][0]) * S / 2, (q[0][1] + q[1][1]) * S / 2, -3.5); m.rotation.z = Math.atan2(dy, dx); m.receiveShadow = m.castShadow = true; g.add(m); } }
      for (const p of ar.posts) { const h = (ar.wall.top - hR + .012) * S, m = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, h, 28), trim); m.rotation.x = Math.PI / 2; m.position.set(p[0] * S, p[1] * S, (hR - .008) * S + h / 2); m.castShadow = m.receiveShadow = true; g.add(m); this.occ.push(m); }
    }
    if (ar.rail) { // toothed rail: base plus instanced teeth, following the outline
      const rr = ar.rail.R, [a0, a1] = ar.rail.gap ? [ar.rail.gap[0][0] + ar.rail.gap[0][1], ar.rail.gap[0][0] + TAU] : [0, TAU], z = r => { ar.prof(r, o); return o[0]; }, rm = new THREE.MeshPhysicalMaterial({ color: pal.rail, roughness: .28, clearcoat: .8, clearcoatRoughness: .1, side: THREE.DoubleSide });
      strip([[rr + .0004, z(rr)], [rr + .0004, z(rr) + .003], [rr + .0022, z(rr) + .0034], [rr + .0040, z(rr + .004) + .0002]], a0, a1, rm);
      const pts = []; let L = 0, pr = null; for (let i = 0; i <= 4000; i++) { const a = a0 + (a1 - a0) * i / 4000, p = P(a, rr); if (pr) L += Math.hypot(p[0] - pr[0], p[1] - pr[1]); pr = p; pts.push([p[0], p[1], L]); } const n = Math.floor(L / .0024), im = new THREE.InstancedMesh(new THREE.BoxGeometry(.13, .11, .3), rm, n), ob = new THREE.Object3D(); let q = 0; for (let i = 0; i < n; i++) { const w = i * L / n; while (pts[q + 1][2] < w) q++; const p = pts[q], e = pts[q + 1]; ob.position.set(p[0] * S, p[1] * S, (z(rr) + .0015) * S); ob.rotation.z = Math.atan2(e[1] - p[1], e[0] - p[0]) + Math.PI / 2; ob.updateMatrix(); im.setMatrixAt(i, ob.matrix); } im.castShadow = im.receiveShadow = true; g.add(im);
    }
    this.scene.environment?.dispose(); this.scene.environment = studio(this.r, { ...this.mood, floor: pal.floor });
    this.scene.add(g); this.trail.clear(); this.key.target.position.set(0, 0, 0); this.key.angle = Math.atan((ar.outR * 1.35 * S) / 58);
    // depth-only copies used while the tops are drawn
    this.occScene?.clear(); const os = this.occScene = this.occScene || new THREE.Scene(); for (const m of this.occ) { const c = new THREE.Mesh(m.geometry, this.depthMat ??= new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })); c.position.copy(m.position); c.rotation.copy(m.rotation); c.scale.copy(m.scale); os.add(c); } this.occ = this.occ.map(m => m);
  }
  setTops(specs) { for (const t of this.tops) { this.scene.remove(t.main, t.spare); disposeTree(t.main); } this.tops = specs.map(s => { const main = makeTopMesh(s), spare = new THREE.Group(); this.scene.add(main, spare); return { main, spare, spec: s, col: new THREE.Color(s.colors[0]) }; }); }

  // bright gouges where the softer metal gave way
  scar(i, frac, um, T = 293, E = 0) {
    const u = this.tops[i]?.main.userData; if (!u || i >= this.tops.length) return; const mt = u.spec.blade.metal;
    if (T > 700 && E > .02 && u.spec.blade.rim === 'bare') {       // heat: temper colours on steel and titanium, a dull smear on metal that melted
      const a = frac * TAU, r = u.def.c.R[Math.floor(frac * N) % N] * S, x = u.tex.image.getContext('2d'), tint = mt === 'steel' || mt === 'titanium' ? (T > 1400 ? '60,90,170' : T > 1000 ? '120,70,140' : '190,130,60') : mt === 'uranium' ? '20,20,18' : mt === 'zinc' || mt === 'magnesium' || mt === 'aluminium' ? '215,218,222' : '70,60,55';
      x.strokeStyle = `rgba(${tint},${Math.min(.4, .06 + E * .25)})`; x.lineWidth = .16; x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r - .05, a - .07 - E * .05, a + .07 + E * .05); x.stroke(); u.tex.needsUpdate = true;
    }
    if (um < 6) return; const a = frac * TAU, r = u.def.c.R[Math.floor(frac * N) % N] * S, l = Math.min(.5, .05 + um * .0022), w = Math.min(.16, .03 + um * .0006);
    for (const [t, c] of [[u.tex, 'rgba(255,255,255,.55)'], [u.orm, 'rgba(0,120,255,.8)']]) { const x = t.image.getContext('2d'); x.strokeStyle = c; x.lineWidth = w; x.lineCap = 'round'; const b = a + (Math.random() - .5) * .05; x.beginPath(); x.moveTo(r * Math.cos(a), r * Math.sin(a)); x.lineTo((r - l) * Math.cos(b), (r - l) * Math.sin(b)); x.stroke(); t.needsUpdate = true; }
  }
  // the softer metal smears onto the harder one
  smear(i, frac, mg, color) { const u = this.tops[i]?.main.userData; if (!u || !(mg > .0008) || u.spec.blade.rim !== 'bare') return; const a = frac * TAU, r = u.def.c.R[Math.floor(frac * N) % N] * S, x = u.tex.image.getContext('2d'), c = new THREE.Color(color), l = Math.min(.12, .015 + mg * .9); x.strokeStyle = `rgba(${c.r ** .4545 * 255 | 0},${c.g ** .4545 * 255 | 0},${c.b ** .4545 * 255 | 0},${Math.min(.75, .15 + mg * 9)})`; x.lineWidth = .05; x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r - .02, a - l, a + l); x.stroke(); u.tex.needsUpdate = true; }
  // The wall's ripples: the same twelve strip modes as the physics, rung by the last few impacts
  ripple(pl) {
    const w = this.ar.wall; if (!w || !this.uRip) return; const A = this.uRip.uWa.value, B = this.uRip.uWb.value; A.fill(0); B.fill(0); const H = Math.max(.012, w.top - (w.top - .04)), h = .002, D = 2.3e9 * h ** 3 / 10.4, rh = 1200 * h, m0 = rh * H * TAU * w.R / 4; let k = pl.evi;
    for (let q = 0; k-- > 0 && q < 24; q++) { const e = pl.ev[k], dt = pl.t - e.t; if (dt > .12) break; if (e.type !== 'wall' || !e.p || dt < 0) continue; const a = Math.atan2(e.p[1], e.p[0]), z = clamp01((e.p[2] - w.top + H) / H), f = z * z * (3 - z) / 2; for (let n = 0; n < 12; n++) { const kk = n / w.R, w0 = Math.sqrt(D / rh * ((1.875 / H) ** 4 + kk ** 4 + 1.4 * kk * kk / (H * H))), y = e.J * f / ((n ? m0 / 2 : m0) * w0) * Math.exp(-.025 * w0 * dt) * Math.sin(w0 * dt); A[n] += y * Math.cos(n * a); B[n] += y * Math.sin(n * a); } }
  }
  // Pose every mesh for the instant (now - back) seconds of simulated time
  pose(sim, back) {
    const B = sim.bodies, place = (o, b, zc, def) => {
      const s = b.s, t = b.active ? back : 0; o.position.set((s[0] - s[3] * t) * S, (s[1] - s[4] * t) * S, (s[2] - s[5] * t) * S); Q.set(s[10], s[11], s[12], s[9]); const a = -b.spin * t; Q2.set(0, 0, Math.sin(a / 2), Math.cos(a / 2)); o.quaternion.copy(Q).multiply(Q2); };
    for (let i = 0; i < this.tops.length; i++) {
      const t = this.tops[i], b = B[i], u = t.main.userData, d = u.def; if (!b) continue; const pc = B.filter(p => p.owner === i && p.piece != null);
      if (!pc.length) { if (u.low.parent !== t.main) t.main.add(u.low); u.blade.position.set(-d.cx * S, -d.cy * S, -d.zc * S); u.low.position.copy(u.blade.position); place(t.main, b); t.main.visible = b.active; t.spare.visible = false; }
      else { const [p0, p1] = pc, e0 = p0.def, e1 = p1.def; if (u.low.parent !== t.spare) t.spare.add(u.low); u.blade.position.set(-e0.cx * S, -e0.cy * S, -e0.zc * S); u.low.position.set(0, 0, -e1.zc * S); place(t.main, p0); place(t.spare, p1); t.main.visible = p0.active; t.spare.visible = p1.active; }
    }
  }
  shapes(pl) { this.tops.forEach((t, i) => { const w = pl.worn(i), id = w ? w.t : 0; if (id !== (t.wt || 0)) { t.wt = id; t.main.userData.rim.userData.reshape(w ? w.R : t.main.userData.def.c.R); } }); }
  slide(u) { if (u) this.deck.position.set(-u[0] * S, -u[1] * S, this.deck.position.z); }
  frame(sim, o) {                                               // o: {shutter (sim seconds), dt (real), simDt}
    const { r, cam, m, q } = this; if (!this.A) return; this.time += o.dt; const u = this.u; let n = 0;
    for (const b of sim.bodies) if (b.active && n < MAXT) { const s = b.s, d = b.def, h = (d.zlo + d.zhi) / 2 - d.zc; u.uP.value[n].set((s[0] + s[19] * h) * S, (s[1] + s[20] * h) * S, (s[2] + s[21] * h) * S, d.Rm * S); u.uAx.value[n].set(s[19], s[20], s[21]); u.uC.value[n].copy(this.tops[b.owner].col); n++; } u.uN.value = n;
    if (this.floorMesh && sim.spinFloor) this.floorMesh.rotation.z = 0;
    for (const f of this.flash) f.intensity *= Math.exp(-(o.simDt || .001) * 90); this.sparks.step(o.simDt, this.ar, sim.g, cam, o.shutter); this.debris.step(o.simDt, this.ar, sim.g);
    { const v = cam.position, l = Math.hypot(v.x, v.y) + 1e-6; this.nearPlane.normal.set(v.x / l, v.y / l, 0); this.farPlane.normal.set(-v.x / l, -v.y / l, 0); }
    this.pose(sim, o.shutter * .5); this.trail.flush();
    // three.js only lets objects the camera can see cast shadows, so refresh the map with every layer on, into a throwaway target
    cam.layers.set(0); cam.layers.enable(1); r.shadowMap.needsUpdate = true; r.setRenderTarget(this.tiny ||= new THREE.WebGLRenderTarget(4, 4)); r.render(this.scene, cam); r.shadowMap.needsUpdate = false;
    // 1. everything that isn't a top
    cam.layers.set(0); r.setRenderTarget(this.A); r.setClearColor(this.bg || '#0a0b0d', 1); r.clear(); r.render(this.scene, cam);
    // 2. tops, K times inside the shutter, each with its own sub-pixel jitter: motion blur and antialiasing in one go
    r.setRenderTarget(this.Acc); r.setClearColor(0, 0); r.clear(); let sweep = 0; for (const b of sim.bodies) if (b.active) sweep = Math.max(sweep, Math.abs(b.spin) * o.shutter); const K = Math.max(Math.min(8, q.k), Math.min(q.k, Math.ceil(sweep / .05))), _ = 0; m.add.uniforms.t.value = this.K.texture; m.add.uniforms.k.value = 1 / K; const j0 = Math.random();
    cam.layers.set(1);
    for (let k = 0; k < K; k++) {
      this.pose(sim, o.shutter * (k + j0) / K); const jx = ((k + .5) / K - .5), jy = ((k * .618034 + j0) % 1 - .5); cam.setViewOffset(this.W, this.H, jx, jy, this.W, this.H);
      r.setRenderTarget(this.K); r.setClearColor(0, 0); r.clear(); cam.layers.enableAll(); r.render(this.occScene, cam); cam.layers.set(1); r.render(this.scene, cam); this.pass(m.add, this.Acc);
    }
    cam.clearViewOffset();
    // 3. composite, near glass, sparks
    m.mix.uniforms.t.value = this.A.texture; m.mix.uniforms.t2.value = this.Acc.texture; let src = this.Mix; this.pass(m.mix, this.Mix, true);
    if (q.dof) { const f = m.dof.uniforms; f.t.value = this.Mix.texture; f.t2.value = this.A.depthTexture; f.t3.value = this.Acc.texture; f.px.value.set(this.H / 900 / this.W, this.H / 900 / this.H); f.foc.value = this.focus || 50; f.ap.value = this.aperture ?? 1.5; f.nf.value.set(cam.near, cam.far); f.k.value = Math.random() * 6; this.pass(m.dof, this.Dof, true); src = this.Dof; }
    r.setRenderTarget(src); cam.layers.set(2); const keep = this.scene.background; r.render(this.scene, cam); cam.layers.set(3); r.render(this.scene, cam); this.scene.background = keep;
    this.finish(src);
  }
  finish(src) {                                               // bloom, tone map, to screen
    const { m } = this; let p = src, d = m.down.uniforms; for (let i = 0; i < 6; i++) { d.t.value = p.texture; d.px.value.set(1 / p.width, 1 / p.height); d.k.value = i ? 0 : 1.1; this.pass(m.down, this.B[i], true); p = this.B[i]; }
    for (let i = 5; i > 0; i--) { const f = m.up.uniforms; f.t.value = this.B[i].texture; f.px.value.set(1 / this.B[i].width, 1 / this.B[i].height); f.k.value = 1; this.pass(m.up, this.B[i - 1]); }
    const f = m.out.uniforms; f.t.value = src.texture; f.t2.value = this.B[0].texture; f.asp.value = this.W / this.H; f.k.value = this.time % 10; f.exp.value = this.exposure ?? 1; f.fade.value = this.fade || 0; this.pass(m.out, null);
  }
  hit(e, hue) { const f = this.flash[this.fi = (this.fi | 0) ^ 1]; f.position.set(e.p[0] * S, e.p[1] * S, e.p[2] * S + 1); f.color.set(hue || '#ffd6a0'); f.intensity = Math.min(900, e.E * 420 + e.peak * .12); }
}
const clamp01 = v => Math.max(0, Math.min(1, v)), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();

function floorShader(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vW; uniform int uN; uniform vec4 uP[${MAXT}]; uniform vec3 uAx[${MAXT}]; uniform vec3 uC[${MAXT}]; uniform sampler2D uTrail; uniform float uHalf,uWear,uShowPath,uR; uniform vec3 uLine;
    float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec4 tr=texture2D(uTrail,vW.xy/(2.*uHalf)+.5); float rr=length(vW.xy);
      float ln=0.; for(int i=1;i<5;i++){ float d=abs(rr-float(i)*2.5); ln=max(ln,1.-smoothstep(.02,.02+fwidth(rr)*1.2,d)); }
      float cr=min(abs(vW.x),abs(vW.y)); ln=max(ln,(1.-smoothstep(.015,.015+fwidth(cr)*1.2,cr))*step(rr,10.));
      diffuseColor.rgb=mix(diffuseColor.rgb,uLine,ln*.32); float disc=1.-smoothstep(1.45,1.45+fwidth(rr)*1.5,rr); diffuseColor.rgb=mix(diffuseColor.rgb,uLine,disc*.55*(1.-ln));
      diffuseColor.rgb*=.965+.07*vn(vW.xy*1.7)*vn(vW.xy*9.); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.62,clamp(tr.a,0.,1.)*uWear*.8); diffuseColor.rgb=mix(diffuseColor.rgb,tr.rgb/max(max(tr.r,max(tr.g,tr.b)),.001),clamp(max(tr.r,max(tr.g,tr.b)),0.,1.)*uShowPath*.6);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+.10*(vn(vW.xy*3.)-.5)+.12*(vn(vW.xy*vec2(40.,2.))-.5)+tr.a*.3*uWear,.05,1.);`)
    .replace('#include <opaque_fragment>', `
      // analytic occlusion and blurred reflection of each spinning disc: a top at speed is a surface of revolution, so both have closed forms
      vec3 Nw=normalize((vec4(normal,0.)*viewMatrix).xyz), Vw=normalize(cameraPosition-vW), Rw=reflect(-Vw,Nw); float fr=.04+.96*pow(1.-max(dot(Nw,Vw),0.),5.);
      for(int i=0;i<${MAXT};i++){ if(i>=uN) break; vec3 dv=uP[i].xyz-vW; float a=uP[i].w, h2=max(dv.z,.05); float d2=dot(dv.xy,dv.xy); float occ=a*a/(a*a+h2*h2*1.2+max(0.,d2-a*a*.55)*2.2); outgoingLight*=1.-.80*occ*occ;
        float dn=dot(Rw,uAx[i]); if(abs(dn)>.02){ float t=dot(dv,uAx[i])/dn; if(t>0.){ vec3 q=vW+Rw*t-uP[i].xyz; float rho=length(q), bl=.12+t*.10; float cv=1.-smoothstep(a-bl,a+bl*.5,rho); float rim=smoothstep(a*.55,a*.98,rho); vec3 cc=mix(uC[i]*.22,vec3(.55),rim); outgoingLight=mix(outgoingLight,cc,cv*fr*3.2*(1.-.5*float(uN>4))); } } }
      #include <opaque_fragment>`);
}

// ---------- wear and path map, drawn on the GPU ----------
class Trail {
  constructor(r) {
    this.r = r; this.rt = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.rt.texture.anisotropy = 4; this.half = 20; this.max = 4000; this.n = 0;
    const g = this.g = new THREE.BufferGeometry(); this.p = new Float32Array(this.max * 18); this.c = new Float32Array(this.max * 24); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('c4', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: 'attribute vec4 c4; varying vec4 v; void main(){ v=c4; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec4 v; void main(){ gl_FragColor=v; }', depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor })); this.mesh.frustumCulled = false; this.s = new THREE.Scene(); this.s.add(this.mesh); this.cam = new THREE.Camera(); this.dirty = true;
  }
  clear() { this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 0); this.r.clear(); this.r.setRenderTarget(null); this.n = 0; }
  line(x0, y0, x1, y1, w, col, wear) { if (this.n >= this.max) return; const k = S / this.half; x0 *= k; y0 *= k; x1 *= k; y1 *= k; w /= this.half; const l = Math.hypot(x1 - x0, y1 - y0) + 1e-9, nx = -(y1 - y0) / l * w, ny = (x1 - x0) / l * w, P = this.p, C = this.c; let i = this.n * 18, j = this.n * 24; for (const [x, y] of [[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 + nx, y1 + ny], [x1 + nx, y1 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny]]) { P[i++] = x; P[i++] = y; P[i++] = 0; C[j++] = col.r; C[j++] = col.g; C[j++] = col.b; C[j++] = wear; } this.n++; }
  flush() { if (!this.n) return; const g = this.g; g.attributes.position.needsUpdate = g.attributes.c4.needsUpdate = true; g.setDrawRange(0, this.n * 6); this.r.setRenderTarget(this.rt); this.r.render(this.s, this.cam); this.n = 0; }
}

// ---------- sparks and chips ----------
class Sparks {
  constructor(scene, max = 2600) {
    this.max = max; this.i = 0; this.d = new Float32Array(max * 9); const b = new THREE.PlaneGeometry(1, 1), g = this.g = new THREE.InstancedBufferGeometry(); g.index = b.index; g.setAttribute('position', b.attributes.position); this.a = new Float32Array(max * 4); this.v = new Float32Array(max * 4); g.setAttribute('ip', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iv', new THREE.InstancedBufferAttribute(this.v, 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    this.m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { sh: T(.004) }, vertexShader: `attribute vec4 ip,iv; uniform float sh; varying vec2 q; varying vec3 c;
      vec3 bb(float t){ float x=t/1000.; return vec3(1., clamp(.39*log(x*10.)-.63,0.,1.), clamp(x<1.9?0.:.543*log(x*10.-10.)-1.2,0.,1.)); }
      void main(){ vec4 a=modelViewMatrix*vec4(ip.xyz,1.), b=modelViewMatrix*vec4(ip.xyz-iv.xyz*sh,1.); vec2 d=a.xy/-a.z-b.xy/-b.z; float l=length(d); vec2 n=l>1e-5?d/l:vec2(1.,0.); vec4 m=mix(b,a,position.x+.5); float w=.035+.00045*-a.z; m.xy+=(n*(position.x*2.)*w*.5+vec2(-n.y,n.x)*position.y*w); q=position.xy*2.; float T=ip.w; c=bb(T)*pow(T/2400.,4.)*iv.w*9.; gl_Position=projectionMatrix*m; }`, fragmentShader: `varying vec2 q; varying vec3 c; void main(){ float f=(1.-q.y*q.y)*(1.-smoothstep(.75,1.,abs(q.x))); gl_FragColor=vec4(c*f,1.); }` });
    this.mesh = new THREE.Mesh(g, this.m); this.mesh.frustumCulled = false; this.mesh.layers.set(3); scene.add(this.mesh); this.life = 0;
  }
  // p, v in metres; temperature sets colour and brightness
  emit(p, v, n, spread, T0, up = .6) { for (let k = 0; k < n; k++) { const o = (this.i = (this.i + 1) % this.max) * 9, D = this.d, f = .25 + Math.random() * .9; D[o] = p[0]; D[o + 1] = p[1]; D[o + 2] = p[2]; D[o + 3] = v[0] * f + (Math.random() - .5) * spread; D[o + 4] = v[1] * f + (Math.random() - .5) * spread; D[o + 5] = v[2] * f + (Math.random() - .25) * spread * up; D[o + 6] = T0 * (.85 + Math.random() * .2); D[o + 7] = .3 + Math.random() * .7; D[o + 8] = 6 + Math.random() * 12; } this.life = 1; }
  step(dt, ar, g, cam, sh) {
    const D = this.d, A = this.a, V = this.v; let n = 0; if (this.life > 0) { const o = [0, 0, 0]; for (let i = 0; i < this.max; i++) { const k = i * 9; if (D[k + 6] < 900) continue; const dr = Math.exp(-2.2 * dt); D[k + 3] *= dr; D[k + 4] *= dr; D[k + 5] = D[k + 5] * dr - g * dt; D[k] += D[k + 3] * dt; D[k + 1] += D[k + 4] * dt; D[k + 2] += D[k + 5] * dt; D[k + 6] *= Math.exp(-D[k + 8] * dt * .22);
      if (ar) { ar.floor(D[k], D[k + 1], o); if (D[k + 2] < o[0] && o[0] > -.02) { D[k + 2] = o[0] + 1e-4; D[k + 5] = Math.abs(D[k + 5]) * .45; D[k + 3] *= .7; D[k + 4] *= .7; D[k + 6] *= .97; } }
      const a = n * 4; A[a] = D[k] * S; A[a + 1] = D[k + 1] * S; A[a + 2] = D[k + 2] * S; A[a + 3] = D[k + 6]; V[a] = D[k + 3] * S; V[a + 1] = D[k + 4] * S; V[a + 2] = D[k + 5] * S; V[a + 3] = D[k + 7]; n++; } if (!n) this.life = 0; }
    this.g.instanceCount = n; this.mesh.visible = n > 0; this.m.uniforms.sh.value = Math.max(.0004, sh); if (n) { this.g.attributes.ip.needsUpdate = this.g.attributes.iv.needsUpdate = true; }
  }
  clear() { for (let i = 0; i < this.max; i++) this.d[i * 9 + 6] = 0; }
}

// ---------- chips broken off brittle blades; they bounce, then lie where they fall ----------
class Debris {
  constructor(scene, max = 120) { this.max = max; this.i = 0; this.p = []; this.m = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ metalness: 1, roughness: .35 }), max); this.m.count = 0; this.m.frustumCulled = false; this.m.castShadow = true; this.m.layers.set(1); scene.add(this.m); this.o = new THREE.Object3D(); this.c = new THREE.Color(); }
  emit(p, v, h, color) { const n = 2 + Math.floor(Math.random() * 3), k = Math.min(1, 6 / (Math.hypot(...v) + .01)); for (let q = 0; q < n; q++) { const d = { x: [...p], v: [v[0] * k * .3 + Math.random() - .5, v[1] * k * .3 + Math.random() - .5, .4 + Math.random() * .8], r: [Math.random() * 6, Math.random() * 6, Math.random() * 6], w: 40 + Math.random() * 80, s: Math.max(.035, h * 100 * (.5 + Math.random() * .7)), c: color }; this.p[this.i++ % this.max] = d; } this.live = true; this.m.count = Math.min(this.max, this.p.length); }
  step(dt, ar, g) {
    if (!this.live || !ar) return; let mv = false; const f = [0, 0, 0]; this.p.forEach((d, i) => { if (d.w > 0) { mv = true; for (let q = 0; q < 3; q++) d.x[q] += d.v[q] * dt; d.v[2] -= g * dt; d.r[0] += d.w * dt; d.r[1] += d.w * .7 * dt; ar.floor(d.x[0], d.x[1], f); if (d.x[2] < f[0] + 2e-4) { d.x[2] = f[0] + 2e-4; d.v[2] = Math.abs(d.v[2]) * .35; d.v[0] *= .55; d.v[1] *= .55; d.w *= .5; if (Math.hypot(...d.v) < .06) d.w = 0; } } this.o.position.set(d.x[0] * S, d.x[1] * S, d.x[2] * S); this.o.rotation.set(...d.r); this.o.scale.set(d.s, d.s * .7, d.s * .35); this.o.updateMatrix(); this.m.setMatrixAt(i, this.o.matrix); this.m.setColorAt(i, this.c.set(d.c)); }); this.m.instanceMatrix.needsUpdate = true; if (this.m.instanceColor) this.m.instanceColor.needsUpdate = true; if (!mv) this.live = false;
  }
  clear() { this.p = []; this.i = 0; this.m.count = 0; this.live = false; }
}
