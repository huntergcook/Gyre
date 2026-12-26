// Damage you can put your nose up against. The side of each blade is unrolled into a map (about 0.04 mm per texel) that holds real relief.
// Every hit cuts its own groove from what the physics recorded: width from the contact patch, length from how far that rim swept past
// while touching, depth from the plastic dent shaped by the rise and fall of the force, with the displaced metal piled up as burrs.
import * as THREE from 'three';
export const W = 4096, HT = 128;
const TAU = Math.PI * 2, hsh = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const NT = Float32Array.from({ length: 8193 }, (_, i) => hsh((i & 8191) + 3)), n1 = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f), k = i & 8191; return NT[k] * (1 - u) + NT[k + 1] * u; };      // looked up, not worked out: this runs for every texel of every mark
// oxide colour of hot-worked steel and titanium by peak temperature in the ring around the contact
const temper = T => T < 500 ? null : T < 560 ? [214, 178, 96] : T < 600 ? [168, 104, 58] : T < 660 ? [116, 66, 120] : T < 760 ? [62, 84, 158] : [112, 128, 146];
export class Rim {
  constructor(def, metal, color) {
    this.R = def.Rm * 1e3; this.h = (def.zhi - def.zlo) * 1e3; this.metal = metal; this.col = new THREE.Color(color).toArray().map(v => Math.min(255, v ** .4545 * 255)); this.sx = TAU * this.R / W; this.sy = this.h / HT;
    this.H = new Float32Array(W * HT); this.N = new Uint8Array(W * HT * 4); this.C = new Uint8Array(W * HT * 4); const mk = d => { const t = new THREE.DataTexture(d, W, HT, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; return t; };
    this.tn = mk(this.N); this.tc = mk(this.C); this.reset();
  }
  reset() { this.H.fill(0); const N = this.N; for (let i = 0; i < N.length; i += 4) { N[i] = N[i + 1] = 128; N[i + 2] = 128; N[i + 3] = 0; } this.C.fill(0); this.n = 0; this.dirty = true; this.box = null; this.all = true; }
  // m: {f, z, len, w, dep, ax, T, E, tr, trc}  f = place round the rim (0-1), z = height up the side (mm), lengths in mm, dep in mm (a brittle chip has chip = size in mm)
  cut(m, old = 0) {
    const { sx, sy, R, H, N, C } = this, a = Math.max(.05, m.w), L = Math.min(9, Math.max(.05, Math.abs(m.len))), sg = Math.sign(m.len) || 1, cx = m.f * TAU * R, cz = m.z, al = Math.atan2(m.ax || 0, L), ca = Math.cos(al), sa = Math.sin(al), pad = a * 2.4 + .1, ex = L / 2 * ca + pad + a, ez = L / 2 * Math.abs(sa) + pad, i0 = Math.floor((cx - ex) / sx), i1 = Math.ceil((cx + ex) / sx), j0 = Math.max(0, Math.floor((cz - ez) / sy)), j1 = Math.min(HT - 1, Math.ceil((cz + ez) / sy)), sd = m.f * 977 + m.z * 31, D = m.dep, burn = Math.min(1, .25 + m.E * 6), tc = m.T > 950 && (this.metal === 'steel' || this.metal === 'titanium') ? temper(500 + (m.T - 950) * .4) : null, fresh = 1 - .55 * old;
    const far = a * 2.8; for (let j = j0; j <= j1; j++) { const z = j * sy - cz; for (let i = i0; i <= i1; i++) {
      const x = i * sx - cx, v = -x * sa + z * ca; if (v > far || v < -far) continue; const s = (x * ca + z * sa) * sg, u = s / L + .5, k = (j * W + ((i % W) + W) % W);
      // how hard it was pressed as this part of the rim went by; past either end the patch itself still has a round nose
      const q = u < 0 ? -s - L / 2 : u > 1 ? s - L / 2 : 0, press = Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(.97, Math.max(.03, u))))), aw = a * (.35 + .65 * press), edge = n1(s * 9 + sd) * .16 + n1(s * 31 + sd) * .08, d = Math.sqrt(v * v + q * q) / (aw * (.92 + edge)); if (d > 2.4) continue;
      const strie = (n1(v * 38 + sd * 3) - .5) * .55 + (n1(v * 95 + sd * 7) - .5) * .35;          // asperities drag fine lines along the slide
      let h = 0; if (d < 1) h = -D * press * (1 - d * d) * (1 + strie * .8) - .0025 * (.5 + strie) * press; else if (d < 1.9) { const e = (d - 1) / .9, lip = u > .75 ? 1.7 : 1; h = D * .42 * press * lip * Math.sin(Math.PI * Math.min(1, e * 1.25)) * Math.max(0, 1 - e) * (.55 + .9 * n1(s * 14 + sd * 5)); }
      H[k] += h;
      const o = k * 4, core = Math.max(0, 1 - d * d), mark = Math.min(1, core * 1.6) * press; if (mark > 0) { N[o + 2] = Math.max(8, N[o + 2] - 62 * mark * fresh + strie * 46 * mark); N[o + 3] = Math.max(N[o + 3], 255 * mark * fresh * (.55 + .45 * Math.min(1, D * 40 + .3))); }
      let r = 0, c = null; if (m.tr > 0 && mark > .05) { const st = n1(v * 24 + sd * 11) * n1(s * 3.1 + sd) * 2.1; r = Math.min(.92, m.tr * 60 * mark * st); c = m.trc; }
      if (tc && !c && d > .7) { const g = Math.exp(-((d - 1.0) ** 2) * 1.4) * Math.min(.38, burn * .5) * (.45 + .55 * n1(s * 5 + sd) * n1(v * 7 + sd)); if (g > r) { r = g; c = tc; } }
      else if (!c && m.T > 640 && d < 1.2) { r = Math.min(.45, burn * .5) * core * n1(s * 11 + v * 9 + sd); c = [58, 56, 55]; }          // melted skin dries dull and dark
      if (c && r > .01) { const A = C[o + 3] / 255, B = r + A * (1 - r); for (let e = 0; e < 3; e++) C[o + e] = (c[e] * r + C[o + e] * A * (1 - r)) / (B || 1); C[o + 3] = B * 255; }
    } }
    this.bake(i0 - 1, i1 + 1, j0 - 1, j1 + 1);
  }
  // brittle metal lets go in a shell-shaped scoop at the edge, with ripples running out from the hit
  chip(f, top, size) {
    const { sx, sy, H, N } = this, cx = f * TAU * this.R, w = size * 2.4, i0 = Math.floor((cx - w) / sx), i1 = Math.ceil((cx + w) / sx), dn = Math.min(this.h * .8, size * 1.8), sd = f * 733, dj = Math.ceil(dn * 1.13 / sy), ja = top ? Math.max(0, HT - 1 - dj) : 0, jb = top ? HT - 1 : Math.min(HT - 1, dj);
    for (let j = ja; j <= jb; j++) for (let i = i0; i <= i1; i++) { const x = (i * sx - cx) / w, z = (top ? this.h - j * sy : j * sy) / dn, r0 = Math.sqrt(x * x + z * z); if (r0 > 1.13) continue; const r = r0 * (1 + .22 * (n1(Math.atan2(z, x) * 5 + sd) - .5)); if (r >= 1) continue; const k = j * W + ((i % W) + W) % W, o = k * 4; H[k] = Math.min(H[k], -size * .55 * Math.sqrt(1 - r * r) + size * .025 * Math.sin(r * 34) * (1 - r)); N[o + 2] = 150 + 40 * hsh(k); N[o + 3] = 235; }
    this.bake(i0 - 1, i1 + 1, ja - 1, jb + 1);
  }
  bake(i0, i1, j0, j1) { const { H, N, sx, sy } = this; j0 = Math.max(0, j0); j1 = Math.min(HT - 1, j1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = ((i % W) + W) % W, l = (a + W - 1) % W, r = (a + 1) % W, u = Math.min(HT - 1, j + 1), d = Math.max(0, j - 1), k = (j * W + a) * 4, gx = (H[j * W + r] - H[j * W + l]) / (2 * sx), gz = (H[u * W + a] - H[d * W + a]) / ((u - d) * sy); N[k] = 128 + Math.max(-127, Math.min(127, gx * 170)); N[k + 1] = 128 + Math.max(-127, Math.min(127, gz * 170)); } this.dirty = true; (this.patch ||= []).push([i0, i1, j0, j1]); }
  // send the graphics card only the patches that changed, a row at a time
  flush() {
    if (!this.dirty) return; this.dirty = false; const T = [this.tn, this.tc]; for (const t of T) t.clearUpdateRanges();
    if (!this.all && this.patch?.length < 12) { const rows = new Map(); for (const [a, b, c, d] of this.patch) for (let j = c; j <= d; j++) { const L = rows.get(j) || []; const x = ((a % W) + W) % W, n = Math.min(W, b - a + 1); if (x + n >= W || !x) this.all = true; L.push([x, x + n]); rows.set(j, L); }
      for (const [j, L] of rows) { L.sort((p, q) => p[0] - q[0]); let [a, b] = L[0]; const put = () => { for (const t of T) t.addUpdateRange((j * W + a) * 4, (b - a) * 4); }; for (const [c, d] of L.slice(1)) if (c <= b) b = Math.max(b, d); else { put(); a = c; b = d; } put(); } }
    if (this.all) for (const t of T) t.clearUpdateRanges();      // a mark across the seam: simpler to send everything
    this.all = false; this.patch = null; for (const t of T) t.needsUpdate = true;
  }
  dispose() { this.tn.dispose(); this.tc.dispose(); }
}
// the compact record kept with a worn top: [f, z, len, w, dep um, ax, T, E, tr mg, colour or 0]
export const pack = (e, i) => { const A = e.a === i; return [+(A ? e.ia : e.ib).toFixed(4), +(A ? e.za : e.zb).toFixed(2), +(A ? e.sa : e.sb).toFixed(2), +e.w.toFixed(3), +(A ? e.da : e.db).toFixed(1), +(A ? e.xa : e.xb).toFixed(2), Math.round(e.T), +e.E.toFixed(3), e.tr > 0 && (e.trA ? !A : A) ? +e.tr.toFixed(4) : 0]; };
export const unpack = (q, trc) => ({ f: q[0], z: q[1], len: q[2], w: q[3], dep: q[4] / 1e3, ax: q[5], T: q[6], E: q[7], tr: q[8], trc });
