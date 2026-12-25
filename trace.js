// Path-traced stills and slow replays. Loaded only when asked for. Light is followed for real: reflections of one top in the other,
// soft shadows, glass. Motion blur is honest too: the scene is rebuilt at several instants inside the shutter and averaged.
import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
// the studio as an equirectangular light map, by intersecting its boxes
function studioMap(mood, floor) {
  const L = [], add = (c, i, sx, sy, sz, x, y, z) => { const k = new THREE.Color(c); L.push([[k.r * i, k.g * i, k.b * i], sx / 2, sy / 2, sz / 2, x, y, z]); };
  add('#ffffff', 11, 9, 5, .2, 2, 3, 13); add('#ffffff', 5, .3, 14, 2.4, -16, 0, 7); add(mood.rim, 9, 12, .3, 1.2, 4, 17, 8); add('#ffffff', 6, .3, 9, 6, 17, -6, 6); add('#dfe8f5', .9, 26, 26, .2, 0, 0, 16); add('#ffffff', 16, .8, 8, .2, -6, -2, 13); add(mood.fill, 3, 14, .3, 3, -3, -18, 5); add(floor, .42, 30, 30, .2, 0, 0, -3);
  const room = new THREE.Color(mood.room), W = 1024, H = 512, d = new Float32Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = ((j + .5) / H - .5) * Math.PI, u = ((i + .5) / W - .5) * 2 * Math.PI, D = [Math.cos(u) * Math.cos(v), Math.sin(v), Math.sin(u) * Math.cos(v)]; let best = 1e9, c = [room.r, room.g, room.b];
    for (const [k, a, b, e, x, y, z] of L) { let t0 = 0, t1 = 1e9; for (const [o, h, q] of [[x, a, D[0]], [y, b, D[1]], [z, e, D[2]]]) { const p = (o - h) / (q || 1e-12), r = (o + h) / (q || 1e-12); t0 = Math.max(t0, Math.min(p, r)); t1 = Math.min(t1, Math.max(p, r)); } if (t0 < t1 && t0 > 0 && t0 < best) { best = t0; c = k; } }
    d.set([c[0], c[1], c[2], 1], (j * W + i) * 4);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const bake = im => {                                         // instances become plain triangles
  const g = im.geometry, n = im.count, P = g.attributes.position, Q = g.attributes.normal, I = g.index, p = new Float32Array(P.count * n * 3), q = new Float32Array(P.count * n * 3), ix = [], m = new THREE.Matrix4(), v = new THREE.Vector3(), N = new THREE.Matrix3();
  for (let k = 0; k < n; k++) { im.getMatrixAt(k, m); N.getNormalMatrix(m); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m).toArray(p, (k * P.count + i) * 3); v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(q, (k * P.count + i) * 3); } if (I) for (let i = 0; i < I.count; i++) ix.push(I.getX(i) + k * P.count); else for (let i = 0; i < P.count; i++) ix.push(i + k * P.count); }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(q, 3)); o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.count * n * 2), 2)); o.setIndex(ix); return o;
};
// The worn side of a blade for the path tracer: same relief and colours as the live view, baked into ordinary maps on their own triangles
const side = (g, rim) => {
  const P = g.attributes.position, Q = g.attributes.normal, I = g.index, n = I ? I.count : P.count, S = [[], []], at = k => I ? I.getX(k) : k; for (let t = 0; t < n; t += 3) { let m = 0; for (let e = 0; e < 3; e++) { const i = at(t + e); m += Math.hypot(Q.getX(i), Q.getY(i)); } S[m / 3 > .6 ? 1 : 0].push(at(t), at(t + 1), at(t + 2)); }
  const rest = g.clone(); rest.setIndex(S[0]); const c = S[1].length, p = new Float32Array(c * 3), q = new Float32Array(c * 3), u = new Float32Array(c * 2), T = new Float32Array(c * 4), z = rim.u.uZ.value;
  for (let t = 0; t < c; t += 3) { let a0 = 0; for (let e = 0; e < 3; e++) { const k = t + e, i = S[1][k], x = P.getX(i), y = P.getY(i); let a = Math.atan2(y, x) / 6.283185307; if (e === 0) a0 = a; a -= Math.round(a - a0); p.set([x, y, P.getZ(i)], k * 3); q.set([Q.getX(i), Q.getY(i), Q.getZ(i)], k * 3); u.set([a, (P.getZ(i) - z.x) / (z.y - z.x)], k * 2); const r = Math.hypot(x, y) || 1; T.set([-y / r, x / r, 0, 1], k * 4); } }
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.BufferAttribute(q, 3)); o.setAttribute('uv', new THREE.BufferAttribute(u, 2)); o.setAttribute('tangent', new THREE.BufferAttribute(T, 4)); return [rest, o];
};
const sideMat = (src, rim) => {
  const { N, C } = rim, n = N.length, cd = new Uint8Array(n), nd = new Uint8Array(n), rd = new Uint8Array(n), b = rim.u.uBase.value.toArray(), f = rim.u.uFresh.value.toArray(), rb = rim.u.uRb.value, en = v => 255 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2);
  for (let i = 0; i < n; i += 4) { const a = N[i + 3] / 255 * .85, t = C[i + 3] / 255; for (let e = 0; e < 3; e++) cd[i + e] = en((b[e] * (1 - a) + f[e] * a) * (1 - t) + Math.pow(C[i + e] / 255, 2.2) * t); const x = -(N[i] - 128) / 170 * 1.35, y = -(N[i + 1] - 128) / 170 * 1.35, l = Math.sqrt(x * x + y * y + 1); nd[i] = 127.5 + 127.5 * x / l; nd[i + 1] = 127.5 + 127.5 * y / l; nd[i + 2] = 127.5 + 127.5 / l; rd[i + 1] = 255 * Math.min(1, Math.max(.06, rb + (N[i + 2] - 128) / 255 * .62 + t * .18)); rd[i + 2] = 255; cd[i + 3] = nd[i + 3] = rd[i + 3] = 255; }
  const mk = (d, srgb) => { const t = new THREE.DataTexture(d, rim.tn.image.width, rim.tn.image.height, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; }, orm = mk(rd);
  return new THREE.MeshStandardMaterial({ map: mk(cd, true), normalMap: mk(nd), roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, side: THREE.DoubleSide });
};
export class Tracer {
  constructor(stage) {
    this.stage = stage; const p = this.pt = new WebGLPathTracer(stage.r); p.renderDelay = 0; p.minSamples = 0; p.fadeDuration = 0; p.renderToCanvas = false; p.rasterizeScene = false; p.dynamicLowRes = false; p.bounces = 6; p.filterGlossyFactor = .5; p.tiles.set(2, 2); p.textureSize.set(2048, 2048); p.synchronizeRenderSize = true;
    this.add = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ gl_FragColor=vec4(min(texture2D(t,u).rgb,vec3(80.))*k,k); }', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true, depthTest: false, depthWrite: false }));
  }
  // a plain copy of what is on screen: shared shapes, ordinary materials
  build() {
    const s = this.stage, sc = this.scene = new THREE.Scene(), pal = s.pal; this.moving = []; this.junk = []; this.mats = new Map(); sc.environment = this.env ||= studioMap(s.mood, pal.floor); sc.environmentIntensity = .62; sc.background = new THREE.Color('#0a0b0d');
    const mat = m => { let k = this.mats.get(m); if (k) return k; if (m === s.floorMesh.material) k = new THREE.MeshPhysicalMaterial({ color: pal.floor, roughness: .34, clearcoat: .35, clearcoatRoughness: .12 }); else { k = m.clone(); k.clippingPlanes = null; k.envMapIntensity = 1; if (m.transparent) { k.opacity = Math.min(1, m.opacity * .8); k.emissiveIntensity = 0; } } k.side = THREE.DoubleSide; this.mats.set(m, k); return k; };
    const take = (o, move) => { if (!o.isMesh || !o.visible || (o.layers.mask & 12)) return; let g = o.geometry; if (o.isInstancedMesh) { if (!o.count) return; g = bake(o); this.junk.push(g); } else if (!g.attributes.uv) { g = g.clone(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); this.junk.push(g); } const rim = o.material.rimMap; if (rim) { const [a, b] = side(g, rim), k = sideMat(o.material, rim); g = a; this.junk.push(a, b, k.map, k.normalMap, k.roughnessMap); this.mats.set(k, k); const w = new THREE.Mesh(b, k); w.matrixAutoUpdate = false; sc.add(w); this.moving.push([o, w]); } const m = new THREE.Mesh(g, mat(o.material)); m.matrixAutoUpdate = false; sc.add(m); if (move) this.moving.push([o, m]); else { o.updateWorldMatrix(true, false); m.matrix.copy(o.matrixWorld); } };
    s.arena.traverse(o => take(o, false)); take(s.deck, false); for (const t of s.tops) for (const g of [t.main, t.spare]) if (g.visible) g.traverse(o => take(o, true)); take(s.debris.m, false); take(s.dust.m, false); take(s.shards.m, false);
    const l = new THREE.SpotLight('#fff4e6', 12500, 0, s.key.angle, .6, 2); l.position.copy(s.key.position); l.radius = 3; sc.add(l, l.target);
  }
  pose(sim, back) { this.stage.pose(sim, back); for (const [o, m] of this.moving) { o.updateWorldMatrix(true, false); m.matrix.copy(o.matrixWorld); } }
  // renders into the page's own tone mapping; returns false if stopped
  async shot(sim, { shutter, instants, samples, tick, dead }) {
    const s = this.stage, r = s.r, W = s.W, H = s.H, cam = s.cam.clone(); cam.layers.enableAll(); cam.clearViewOffset(); this.build(); const acc = this.acc = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: false }); r.setRenderTarget(acc); r.setClearColor(0, 0); r.clear();
    let swept = 0; for (const b of sim.bodies) if (b.active) swept = Math.max(swept, Math.abs(b.spin) * shutter); const M = Math.max(1, Math.min(instants, Math.ceil(swept / .012)));
    const per = Math.ceil(samples / M); try {
      for (let k = 0; k < M; k++) {
        this.pose(sim, shutter * (k + .5) / M); this.pt.setScene(this.scene, cam); let stall = performance.now(), had = -1;
        while (this.pt.samples < per) { this.pt.renderSample(); if (this.pt.samples !== had) { had = this.pt.samples; stall = performance.now(); } else if (performance.now() - stall > 180000) throw new Error('The graphics driver stopped responding'); tick((k + Math.min(1, this.pt.samples / per)) / M); await new Promise(f => setTimeout(f)); if (dead()) return false; }
        this.add.material.uniforms.t.value = this.pt.target.texture; this.add.material.uniforms.k.value = 1 / M; const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(acc); this.add.render(r); r.autoClear = ac;
      }
      s.finish(acc); return true;
    } finally { this.last?.dispose(); this.last = acc; for (const g of this.junk) g.dispose(); for (const m of this.mats.values()) m.dispose(); r.setRenderTarget(null); }
  }
}
