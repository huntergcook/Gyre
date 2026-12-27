// Driving mode: the destruction engine. Metres, kilograms, seconds, z up.
// Every structure is a lattice of cells (a building bay, a cut stone, a crate). Cells carry weight down through the ones below them; each has the strength it
// was designed for. Cut enough away and the load moves to its neighbours, they fail in turn, and what is no longer held becomes a rigid body that falls,
// hits things, breaks where the bending is worst, and crushes whatever gives way first. Broken cells turn into loose rubble that piles up.
import { build, N } from '../../engine/parts.js';
export const G = 9.81;
// rho: mass per volume of the whole cell. sf: crushing strength over the load it was designed to carry. vmin, lmin: least vertical and sideways strength, in own weights.
// lat: sideways over vertical strength. span: how many cells it can reach past its last support. crush: how far it squashes, as a share of its size, before it is gone.
// ten: bending and pulling strength as a share of crushing. np: loose pieces per broken cell.
export const CM = {
  rc:     { frame: 1, wall: .22, slab: .28, rho: 330, sf: 3.6, vmin: 9, lmin: 5, lat: .3, span: 1, crush: .3, ten: .22, r: 0, np: 4, dust: 1, glass: .8 },
  steel:  { frame: 1, wall: .1, slab: .2, rho: 215, sf: 3.3, vmin: 9, lmin: 7, lat: .45, span: 2, crush: .42, ten: .7, r: 1, np: 3, dust: .6, glass: 1.4 },
  brick:  { wall: .32, slab: .22, rho: 480, sf: 4.5, vmin: 10, lmin: 3, lat: .14, span: 1, crush: .18, ten: .05, r: 2, np: 6, dust: 1.2, glass: .35 },
  stone:  { rho: 2300, sf: 20, vmin: 120, lmin: 9, lat: .08, span: 1, crush: .2, ten: .012, r: 3, np: 3, dust: .5, glass: 0 },
  timber: { rho: 170, sf: 8, vmin: 25, lmin: 14, lat: .4, span: 2, crush: .3, ten: .5, r: 4, np: 5, dust: .3, glass: .1 },
  thatch: { rho: 60, sf: 8, vmin: 20, lmin: 6, lat: .5, span: 3, crush: .5, ten: .4, r: 5, np: 5, dust: .5, glass: 0 },
  crane:  { rho: 60, sf: 3, vmin: 30, lmin: 20, lat: .4, span: 9, crush: .4, ten: .9, r: 1, np: 2, dust: 0, glass: 0 },
  block:  { rho: 900, sf: 3, vmin: 60, lmin: 25, lat: .3, span: 1, crush: .15, ten: .06, r: 0, np: 4, dust: .8, glass: 0 },
  rack:   { rho: 55, sf: 6, vmin: 60, lmin: 30, lat: .5, span: 4, crush: .5, ten: .9, r: 1, np: 2, dust: 0, glass: 0 },
};
const RHO = [2300, 5200, 1900, 2300, 520, 120];
const S1 = new Float64Array(3), S2 = new Float64Array(3);

export class Body {
  constructor(id) {
    this.id = id; this.x = [0, 0, 0]; this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.q = [1, 0, 0, 0]; this.R = new Float64Array(9); this.o = [0, 0, 0]; this.cl = [0, 0, 0]; this.J = new Float64Array(6); this.K = new Float64Array(9);
    this.m = 1; this.im = 1; this.lo = [0, 0, 0]; this.hi = [0, 0, 0]; this.still = false; this.fixed = false; this.anchor = 0; this.t0 = 0; this.stamp = 0; this.Jn = 0; this.jl = []; this.kind = -1; this.top = false; this.dirty = false; this.pts = null; this.used = true; this.wd = 0; this.rest = 0; this.mu = .6;
  }
  rot() {
    const [w, x, y, z] = this.q, R = this.R; R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - w * z); R[2] = 2 * (x * z + w * y); R[3] = 2 * (x * y + w * z); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - w * x); R[6] = 2 * (x * z - w * y); R[7] = 2 * (y * z + w * x); R[8] = 1 - 2 * (x * x + y * y);
    const c = this.cl; for (let i = 0; i < 3; i++) this.o[i] = this.x[i] - R[i * 3] * c[0] - R[i * 3 + 1] * c[1] - R[i * 3 + 2] * c[2];
  }
  // world inverse inertia from the local one (xx yy zz xy xz yz)
  iner() {
    const R = this.R, J = this.J, K = this.K, a = J[0], b = J[1], c = J[2], d = J[3], e = J[4], f = J[5];
    for (let i = 0; i < 3; i++) { const r0 = R[i * 3], r1 = R[i * 3 + 1], r2 = R[i * 3 + 2], t0 = r0 * a + r1 * d + r2 * e, t1 = r0 * d + r1 * b + r2 * f, t2 = r0 * e + r1 * f + r2 * c; for (let j = i; j < 3; j++) K[i * 3 + j] = K[j * 3 + i] = t0 * R[j * 3] + t1 * R[j * 3 + 1] + t2 * R[j * 3 + 2]; }
  }
  box(mg = 0) {
    const R = this.R, l = this.bl, h = this.bh; for (let i = 0; i < 3; i++) { let c = this.o[i], e = mg; for (let j = 0; j < 3; j++) { const r = R[i * 3 + j]; c += r * (l[j] + h[j]) / 2; e += Math.abs(r) * (h[j] - l[j]) / 2; } this.lo[i] = c - e; this.hi[i] = c + e; }
  }
}
// rigid-body step for everything but the driven top
const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
// a panel lies in its own x-y with its outside along +z: turned to face +x, -x, +y, -y. UPQ stands a stick on end.
const h_ = Math.SQRT1_2, FQ = [[.5, .5, .5, .5], [.5, .5, -.5, -.5], [0, 0, h_, h_], [h_, h_, 0, 0]], UPQ = [h_, 0, -h_, 0];
function em(B, x, y, z, nx, ny, nz, f) { if (!f) return 0; const cx = y * nz - z * ny, cy = z * nx - x * nz, cz = x * ny - y * nx, K = B.K; return B.im + cx * (K[0] * cx + K[1] * cy + K[2] * cz) + cy * (K[3] * cx + K[4] * cy + K[5] * cz) + cz * (K[6] * cx + K[7] * cy + K[8] * cz); }
function turn(b, h) {
  const q = b.q, w = b.w, a = .5 * h, qw = q[0], qx = q[1], qy = q[2], qz = q[3], wx = w[0] * a, wy = w[1] * a, wz = w[2] * a;
  q[0] = qw - wx * qx - wy * qy - wz * qz; q[1] = qx + wx * qw + wy * qz - wz * qy; q[2] = qy + wy * qw + wz * qx - wx * qz; q[3] = qz + wz * qw + wx * qy - wy * qx; const n = 1 / Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]); q[0] *= n; q[1] *= n; q[2] *= n; q[3] *= n;
}
export const MAXB = 8192; const NC = 9000;

export class World {
  constructor(map, spec, o = {}) {
    this.map = map; this.h = map.dt; this.t = 0; this.n = 0; this.bodies = []; this.free = []; this.awake = []; this.ev = []; this.moved = []; this.stamp = 0; this.maxAwake = o.maxAwake || 420; this.seed = 12345; this.soft = .24;      // a column that has started to buckle keeps about a quarter of its strength
    this.shaken = []; this.st = []; this.sway = []; this.hn = [0, 0, 1]; this.knocked = 0; this.unit = map.unit;      // unit: a typical cell size
    this.motor = o.motor ?? 1; this.lost = 0; this.mass0 = 0; this.massGone = 0; this.work = 0; this.dirty = []; this.q = [];
    // contacts: flat pools
    const f = () => new Float64Array(NC); this.cA = new Array(NC); this.cB = new Array(NC); this.C = { px: f(), py: f(), pz: f(), nx: f(), ny: f(), nz: f(), d: f(), l: f(), lt1: f(), lt2: f(), max: f(), mn: f(), mt: f(), mu: f(), bias: f(), t1x: f(), t1y: f(), t1z: f(), vn0: f(), e: f() }; this.ca = new Int32Array(NC); this.cb = new Int32Array(NC); this.nc = 0;
    // ground: rubble height on a grid
    const g = this.gs = map.gs, L = map.L; this.gn = Math.ceil(L / g); this.H = new Float32Array(this.gn * this.gn); this.half = L / 2;
    this.bs = map.unit * 3; this.bn = Math.ceil(L * 1.3 / this.bs); this.bin = Array.from({ length: this.bn * this.bn }, () => []);
    this.cells(); this.pool(o.rubble || 5200); this.spawnTop(spec); this.design();
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  // ---------- setting up ----------
  cells() {
    const M = this.map; let n = 0; for (const s of M.structs) n += s.cells.length; this.nCells = n; const f = k => new Float32Array(n * k);
    this.cBody = new Int32Array(n); this.cSt = new Int16Array(n); this.cI = new Int16Array(n * 3); this.cAl = new Uint8Array(n).fill(1); this.cE = new Uint8Array(n); this.cM = f(1); this.cV = f(1); this.cL = f(1); this.cW = f(1); this.cX = f(1); this.cOv = f(1); let c = 0;
    M.structs.forEach((s, si) => {
      const b = this.make(); b.st = si; b.fixed = true; b.still = true; b.im = 0; b.c = s.c; b.i0 = 0; b.j0 = 0; b.k0 = 0; [b.nx, b.ny, b.nz] = s.n; b.g = new Int32Array(b.nx * b.ny * b.nz).fill(-1); b.list = []; const vol = s.c[0] * s.c[1] * s.c[2];
      s.first = c; for (const [i, j, k, mk = 0] of s.cells) { const id = c++, mt = CM[s.mats?.[mk] || s.mat]; this.cBody[id] = b.id; this.cSt[id] = si; this.cI[id * 3] = i; this.cI[id * 3 + 1] = j; this.cI[id * 3 + 2] = k; this.cM[id] = mt.rho * vol * (s.solid?.[mk] ?? 1); b.g[i + b.nx * (j + b.ny * k)] = id; b.list.push(id); this.mass0 += this.cM[id]; } for (const id of b.list) { const i = this.cI[id * 3], j = this.cI[id * 3 + 1], k = this.cI[id * 3 + 2], no = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= b.nx || y >= b.ny || z >= b.nz || b.g[x + b.nx * (y + b.ny * z)] < 0; this.cE[id] = (no(i + 1, j, k) ? 1 : 0) | (no(i - 1, j, k) ? 2 : 0) | (no(i, j + 1, k) ? 4 : 0) | (no(i, j - 1, k) ? 8 : 0); }
      b.x = [s.p[0], s.p[1], s.p[2] || 0]; const y = (s.yaw || 0) / 2; b.q = [Math.cos(y), 0, 0, Math.sin(y)]; b.bl = [0, 0, 0]; b.bh = [b.nx * s.c[0], b.ny * s.c[1], b.nz * s.c[2]]; b.rot(); b.box(); this.binAdd(b);
    });
    M.props.forEach((p, i) => {
      const K = M.kinds[p.k], b = this.make(), s = p.s || K.s; b.kind = i; b.K = K; b.c = s; b.i0 = b.j0 = b.k0 = 0; b.nx = b.ny = b.nz = 1; b.g = null; b.list = []; b.m = p.m || K.m; b.im = 1 / b.m; b.cl = [s[0] / 2, s[1] / 2, s[2] * (K.cz ?? .5)]; b.x = [p.p[0], p.p[1], (p.p[2] || 0) + s[2] * (K.cz ?? .5)]; const y = (p.yaw || 0) / 2; b.q = [Math.cos(y), 0, 0, Math.sin(y)]; b.anchor = K.anchor || 0; b.capL = K.cap || 1e12; b.capT = K.tough || 1e12; b.mu = K.mu ?? .55;
      b.J[0] = 12 / (b.m * (s[1] * s[1] + s[2] * s[2])); b.J[1] = 12 / (b.m * (s[0] * s[0] + s[2] * s[2])); b.J[2] = 12 / (b.m * (s[1] * s[1] + s[0] * s[0])); b.bl = [0, 0, 0]; b.bh = [...s]; const P = []; if (K.round) for (let a = 0; a < 6; a++) for (const z of [0, 1]) P.push(s[0] * (.5 + .5 * Math.cos(a * Math.PI / 3)), s[1] * (.5 + .5 * Math.sin(a * Math.PI / 3)), z * s[2]); else for (let q = 0; q < 8; q++) P.push((q & 1) * s[0], (q >> 1 & 1) * s[1], (q >> 2) * s[2]);
      b.pts = new Float32Array(P); b.still = true; b.rot(); b.iner(); b.box(); this.binAdd(b); this.mass0 += b.m;
    });
  }
  make() { const id = this.free.length ? this.free.pop() : this.bodies.length, b = new Body(id); this.bodies[id] = b; return b; }
  kill(b) { if (!b.used) return; b.used = false; this.shaken.push(...b.lo, ...b.hi); this.binDel(b); b.gone = true; this.free0 ||= []; this.free0.push([b.id, this.n + 40]); }
  binAdd(b) { const s = this.bs, n = this.bn, h = n / 2, x0 = Math.max(0, Math.floor(b.lo[0] / s + h)), x1 = Math.min(n - 1, Math.floor(b.hi[0] / s + h)), y0 = Math.max(0, Math.floor(b.lo[1] / s + h)), y1 = Math.min(n - 1, Math.floor(b.hi[1] / s + h)); b.bin = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const L = this.bin[y * n + x]; L.push(b); b.bin.push(y * n + x); } }
  binDel(b) { if (!b.bin) return; for (const k of b.bin) { const L = this.bin[k], i = L.indexOf(b); if (i >= 0) { L[i] = L[L.length - 1]; L.pop(); } } b.bin = null; }
  wake(b) { if (!b.still || b.fixed || !b.used) return; b.still = false; b.anchor = 0; b.rest = 0; if (b.kind >= 0 && !b.moved) { b.moved = true; this.knocked++; } this.binDel(b); this.awake.push(b); this.shaken.push(b.lo[0], b.lo[1], b.lo[2], b.hi[0], b.hi[1], b.hi[2]); }
  // whatever was resting on something that has just moved or gone has to find its own feet
  stir() { const S = this.shaken; if (!S.length) return; const m = this.unit * .08, L = []; for (let i = 0; i < S.length && i < 60000; i += 6) this.near([S[i] - m, S[i + 1] - m, S[i + 2] - m], [S[i + 3] + m, S[i + 4] + m, S[i + 5] + m], b => { if (!b.fixed && !b.anchor && b.lo[2] > S[i + 2] + m) L.push(b); }); S.length = 0; for (const b of L) this.wake(b); }
  // each cell gets the strength its share of the building needed, times the safety factor for that kind of building
  design() {
    for (const b of this.bodies) if (b.fixed) { this.loads(b); const s = this.map.structs[b.st]; for (const c of b.list) { const mt = this.mt(c), w = this.cM[c] * G; this.cV[c] = Math.max(mt.sf * this.cW[c], mt.vmin * w) * (.88 + .24 * this.rnd()); this.cL[c] = Math.max(mt.lat * this.cV[c], mt.lmin * w); this.cX[c] = 0; } }
  }
  mt(c) { const s = this.map.structs[this.cSt[c]]; return CM[s.mats ? s.mats[s.cells[c - s.first][3] || 0] : s.mat]; }
  // ---------- how a standing structure carries its weight ----------
  // Bottom up: which cells still stand on something, and how far out the rest hang. Top down: pass each cell's load to the one below, or sideways towards the nearest support.
  loads(b) {
    const { nx, ny, nz, g } = b, L = nx * ny, D = this.D && this.D.length >= g.length ? this.D : (this.D = new Int16Array(g.length + 1024)), W = this.cW, m0 = this.mt(b.list[0]), sp = m0.span, fr = !!m0.frame, loose = [], hung = this.hung = []; const q = this.q;
    for (let k = 0; k < nz; k++) {
      // D: 0 stands on a column that goes all the way down, n hangs n bays out from one, 99 holds on to nothing. Masonry can also stand on a neighbour that is itself held (it arches); a frame can't.
      let a = 0, e = 0; for (let i = k * L; i < (k + 1) * L; i++) { if (g[i] < 0) { D[i] = -1; continue; } W[g[i]] = this.cM[g[i]] * G + this.cX[g[i]]; if (k === 0 || (g[i - L] >= 0 && (fr ? D[i - L] === 0 : D[i - L] >= 0 && D[i - L] <= sp))) { D[i] = 0; q[e++] = i; } else D[i] = 99; }
      while (a < e) { const i = q[a++], d = D[i] + 1, x = i % nx, y = ((i / nx) | 0) % ny; if (d > 90) continue; if (x > 0 && D[i - 1] > d) { D[i - 1] = d; q[e++] = i - 1; } if (x < nx - 1 && D[i + 1] > d) { D[i + 1] = d; q[e++] = i + 1; } if (y > 0 && D[i - nx] > d) { D[i - nx] = d; q[e++] = i - nx; } if (y < ny - 1 && D[i + nx] > d) { D[i + nx] = d; q[e++] = i + nx; } }
      for (let i = k * L; i < (k + 1) * L; i++) if (D[i] === 99) loose.push(i); else if (D[i] > sp) hung.push(i);
    }
    let N = 0, mx = 0, my = 0, mz = 0, tilt = 0;
    for (let k = nz - 1; k >= 0; k--) {
      const k0 = k * L, k1 = k0 + L; let far = 0; for (let i = k0; i < k1; i++) if (D[i] < 99 && D[i] > far) far = D[i]; for (let d = far; d > 0; d--) for (let i = k0; i < k1; i++) if (D[i] === d) { const x = i % nx, y = ((i / nx) | 0) % ny; let to = -1; const f = j => { if (D[j] === d - 1 && (to < 0 || W[g[j]] < W[g[to]])) to = j; }; if (x > 0) f(i - 1); if (x < nx - 1) f(i + 1); if (y > 0) f(i - nx); if (y < ny - 1) f(i + nx); if (to >= 0) W[g[to]] += W[g[i]] * 1.12; }
      // the whole section at this level: weight above, and its lean over the columns that are left
      let n = 0, sx = 0, sy = 0; for (let i = k0; i < k1; i++) if (D[i] >= 0 && D[i] < 99) { const x = i % nx, y = ((i / nx) | 0) % ny, m = this.cM[g[i]]; N += m; mx += m * x; my += m * y; if (D[i] === 0) { n++; sx += x; sy += y; } }
      if (n && this.cV[b.list[0]] > 0) { sx /= n; sy /= n; const ex = mx / N - sx, ey = my / N - sy; let Ix = 0, Iy = 0; for (let i = k0; i < k1; i++) if (D[i] === 0) { const x = i % nx - sx, y = ((i / nx) | 0) % ny - sy; Ix += x * x + 1 / 12; Iy += y * y + 1 / 12; } const P = N * G / n; let lift = 0; for (let i = k0; i < k1; i++) if (D[i] === 0) { const s = P * (1 + n * ex * (i % nx - sx) / Ix + n * ey * (((i / nx) | 0) % ny - sy) / Iy); if (s > W[g[i]]) W[g[i]] = s; const c = g[i]; if (s < -this.mt(c).ten * this.cV[c]) lift++; } if (lift > n * .3 && k > 0) tilt = k; }
      if (k > 0) for (let i = k0; i < k1; i++) if (D[i] === 0) W[g[i - L]] += W[g[i]];
    }
    b.tilt = tilt; return loose;
  }
  // looks at one damaged structure: overloaded cells squash over a fraction of a second, and whatever has lost its support lets go
  settle(b, dt) {
    if (!b.list.length) return; const loose = this.loads(b), { nx, ny, g } = b, L = nx * ny; let busy = false;
    if (loose.length) { this.split(b, loose.map(i => g[i])); busy = true; }
    const k = Math.sqrt(4 / this.unit); if (this.hung.length) { busy = true; const go = []; for (const i of this.hung) { const c = g[i]; if (c < 0 || !this.cAl[c]) continue; this.strain(c, (.55 + .5 * (this.D[i] - this.mt(c).span)) * 1.5 * k * dt * (.7 + .6 * ((c * 7919 % 97) / 97))); if (this.cOv[c] > 1) go.push(c); }
      if (go.length) { const all = this.hung.map(i => g[i]).filter(c => c >= 0 && this.cAl[c] && this.cOv[c] > .55); this.split(b, all); this.say(3, b, .8); } }
    if (b.tilt) { const up = []; for (let i = b.tilt * L; i < g.length; i++) if (g[i] >= 0) up.push(g[i]); if (up.length) this.split(b, up); this.say(3, b, .9); busy = true; }
    let crushed = 0; for (const c of b.list) if (this.cAl[c]) { const r = this.cW[c] / this.cV[c]; if (r > 1) { busy = true; this.strain(c, Math.min(3, r - .9) * 3.4 * k * dt); if (this.cOv[c] > .5 + .5 * ((c * 7919 % 97) / 97)) { this.crush(c, b, 0, 0, -1); crushed++; } } else this.cOv[c] = Math.max(0, this.cOv[c] - dt); this.cX[c] *= .82; if (this.cX[c] > 1) busy = true; }
    if (busy && !crushed && this.n % 9 === 0) this.say(4, b, .5); b.calm = busy ? 0 : (b.calm || 0) + 1; if (b.calm > 6) b.load = false;
  }
  // wear a cell towards failure, and let the picture know so cracks can spread before it goes
  strain(c, d) { const a = this.cOv[c], e = this.cOv[c] = a + d; if ((e * 6 | 0) !== (a * 6 | 0)) this.st.push(c, Math.min(1, e)); }
  say(type, b, k) { const c = b.list[(this.rnd() * b.list.length) | 0]; if (c == null) return; const p = this.cpos(c, b); this.ev.push([type, p[0], p[1], p[2], k * Math.sqrt(b.list.length), 0, 0, 0, this.map.structs[b.st].snd || 0]); }
  cpos(c, b = this.bodies[this.cBody[c]]) { const i = this.cI, s = b.c, x = (i[c * 3] + .5) * s[0], y = (i[c * 3 + 1] + .5) * s[1], z = (i[c * 3 + 2] + .5) * s[2], R = b.R, o = b.o; return [o[0] + R[0] * x + R[1] * y + R[2] * z, o[1] + R[3] * x + R[4] * y + R[5] * z, o[2] + R[6] * x + R[7] * y + R[8] * z]; }
  // a cell is finished: it becomes loose pieces moving with whatever broke it
  crush(c, b, vx, vy, vz, hot = 0) {
    if (!this.cAl[c]) return; this.cAl[c] = 0; const p = this.cpos(c, b), mt = this.mt(c), i = this.cI[c * 3] - b.i0, j = this.cI[c * 3 + 1] - b.j0, k = this.cI[c * 3 + 2] - b.k0; b.g[i + b.nx * (j + b.ny * k)] = -1; this.massGone += this.cM[c]; { const u = Math.max(...b.c) * .8; this.shaken.push(p[0] - u, p[1] - u, p[2] - u, p[0] + u, p[1] + u, p[2] + u); } if (!b.dirty) { b.dirty = true; this.dirty.push(b); }
    if (b.fixed) b.load = true; const s = b.c, wv = b.fixed ? [0, 0, 0] : b.v; this.ev.push([1, p[0], p[1], p[2], c, vx, vy, vz, hot]); this.pieces(c, b, mt, p, wv, vx, vy, vz, hot);
  }
  // What a broken bay leaves: its own floor slab, wall panels, columns and beams, starting exactly where they were
  pieces(c, b, mt, p, wv, vx, vy, vz, hot) {
    const s = b.c, un = Math.sqrt(this.unit), rn = () => this.rnd(), busy = Math.min(2, (this.live > 2600 ? 2 : this.live > 1500 ? 1 : 0) + (this.tight || 0)), q = b.q, I = this.cI, ext = this.cE[c], far = [vx, vy, vz], S = this.map.structs[this.cSt[c]], roof = S.styles && S.styles[S.cells[c - S.first][3] || 0] === 11;
    const go = (kind, hx, hy, hz, x, y, z, r, u = 0, v = 0, su = 1) => { const R = b.R, X = p[0] + R[0] * x + R[1] * y + R[2] * z, Y = p[1] + R[3] * x + R[4] * y + R[5] * z, Z = p[2] + R[6] * x + R[7] * y + R[8] * z, e = .3 + .8 * rn(), k = (hot ? 1.5 : .5) * un; this.rub(kind, X, Y, Z, wv[0] + far[0] * e + (rn() - .5) * k * 1.6, wv[1] + far[1] * e + (rn() - .5) * k * 1.6, wv[2] + far[2] * e + (rn() - .3) * k, hx, hy, hz, r ? qmul(q, r) : q, (hot ? 5 : 1.6) / un, c, u, v, su); };
    if (mt.slab && s[2] > 2) {
      const h = mt.slab / 2, n = busy > 1 ? 1 : 2, fx = .35 + .3 * rn(), fy = .35 + .3 * rn(), hx = s[0] / 2, hy = s[1] / 2, x0 = I[c * 3] * s[0], y0 = I[c * 3 + 1] * s[1], z0 = I[c * 3 + 2] * s[2];
      const cx = n > 1 ? [[0, fx], [fx, 1]] : [[0, 1]], cy = busy ? [[0, 1]] : [[0, fy], [fy, 1]]; for (const [a, d] of cx) for (const [e, f] of cy) if (busy || rn() < .9) go(0, (d - a) * hx, (f - e) * hy, h, (a + d - 1) * hx, (e + f - 1) * hy, -s[2] / 2 + h, null, x0 + (a + d) * hx, y0 + (e + f) * hy);
      // wall panels carry the face of the building they came off
      const t = mt.wall / 2; for (let f = 0; f < 4; f++) if (ext >> f & 1) { const ax = f < 2, sg = f & 1 ? -1 : 1, w = (ax ? s[1] : s[0]) / 2, u0 = ax ? y0 : x0, su = f === 0 || f === 3 ? 1 : -1, g = .4 + .2 * rn(), zf = .4 + .25 * rn(); for (const [a, d] of busy ? [[0, 1]] : [[0, g], [g, 1]]) for (const [e, l] of busy > 1 ? [[0, 1]] : [[0, zf], [zf, 1]]) { const o = (a + d - 1) * w, z = (e + l - 1) * s[2] / 2; go(1, (d - a) * w, (l - e) * s[2] / 2, t, ax ? sg * (s[0] / 2 - t) : o, ax ? o : sg * (s[1] / 2 - t), z, FQ[f], u0 + w + o, z0 + s[2] / 2 + z, su); } }
      if (rn() < (busy ? .3 : .8)) go(2, s[2] * (.24 + .22 * rn()), .17, .17, -hx + .25, -hy + .25, 0, UPQ); if (mt.frame && rn() < (busy ? .15 : .5)) go(2, s[0] * (.25 + .2 * rn()), .15, .2, 0, hy - .3, s[2] / 2 - .4, null);
    } else if (mt.r === 3) { // cut stone: facing blocks and the lumps from the core
      const n = busy ? 2 : 4; for (let i = 0; i < n; i++) go(3, s[0] * (.25 + .13 * rn()), s[1] * (.14 + .07 * rn()), s[2] * (.17 + .06 * rn()), (i & 1 ? .25 : -.25) * s[0], (i & 2 ? .25 : -.25) * s[1] * (n > 2 ? 1 : 0), (rn() - .5) * s[2] * .5, null); if (!busy) for (let i = 0; i < 2; i++) { const r = s[0] * (.07 + .07 * rn()); go(6, r, r * .8, r * .7, (rn() - .5) * s[0] * .6, (rn() - .5) * s[1] * .6, (rn() - .5) * s[2] * .6, null); }
    } else if (mt.r === 4) { for (let i = 0; i < (busy ? 2 : 5); i++) i < 2 && !busy ? go(1, s[0] * .24, s[2] * .4, .05, (i - .5) * s[0] * .5, 0, 0, FQ[3], I[c * 3] * s[0] + (.5 + (i - .5) * .5) * s[0], (I[c * 3 + 2] + .5) * s[2], 1) : go(4, s[0] * (.3 + .3 * rn()), .07, .07, (rn() - .5) * s[0] * .5, (rn() - .5) * s[1] * .7, (rn() - .5) * s[2] * .7, rn() < .5 ? UPQ : null); }
    else if (mt.r === 5) for (let i = 0; i < (busy ? 1 : 4); i++) i < 2 ? go(5, s[0] * .27, s[1] * .3, .12, (i - .5) * s[0] * .5, 0, 0, null) : go(4, s[0] * .5, .05, .05, 0, (rn() - .5) * s[1] * .7, 0, null);
    else if (mt.r === 1) for (let i = 0; i < 2; i++) go(7, s[0] * (.3 + .2 * rn()), Math.max(s[1], s[2]) * .5, Math.min(s[0], .012), (i - .5) * s[0] * .4, 0, 0, s[2] > s[1] ? FQ[3] : null);
    else for (let i = 0; i < 2; i++) go(8, s[0] * (.17 + .1 * rn()), s[1] * .45, s[2] * .45, (i - .5) * s[0] * .5, 0, 0, null);
  }
  // move some of a body's cells into bodies of their own, one for each connected lump
  split(b, ids) {
    const mark = this.mk ||= new Uint8Array(this.nCells); for (const c of ids) mark[c] = 1; const { nx, ny, nz, g } = b, out = [];
    for (const c0 of ids) { if (!mark[c0] || !this.cAl[c0]) { mark[c0] = 0; continue; } const lump = [c0]; mark[c0] = 0; for (let a = 0; a < lump.length; a++) { const c = lump[a], i = this.cI[c * 3] - b.i0, j = this.cI[c * 3 + 1] - b.j0, k = this.cI[c * 3 + 2] - b.k0, at = i + nx * (j + ny * k), t = z => { const e = g[z]; if (e >= 0 && mark[e]) { mark[e] = 0; lump.push(e); } }; if (i > 0) t(at - 1); if (i < nx - 1) t(at + 1); if (j > 0) t(at - nx); if (j < ny - 1) t(at + nx); if (k > 0) t(at - nx * ny); if (k < nz - 1) t(at + nx * ny); } out.push(lump); }
    for (const l of out) { for (const c of l) g[this.cI[c * 3] - b.i0 + nx * (this.cI[c * 3 + 1] - b.j0 + ny * (this.cI[c * 3 + 2] - b.k0))] = -1; this.chunk(b, l); } b.list = b.list.filter(c => this.cAl[c] && this.cBody[c] === b.id); if (!b.dirty) { b.dirty = true; this.dirty.push(b); }
  }
  chunk(from, l) {
    // when there is far too much moving at once, the smallest bits go straight to rubble
    if (l.length <= 2 && (this.awake.length > this.maxAwake || this.mt(l[0]).np > 3 && this.rnd() < .45)) { for (const c of l) { this.cBody[c] = from.id; this.crush(c, from, 0, 0, 0); } return null; }
    const b = this.make(); b.st = from.st; b.c = from.c; b.list = l; for (const c of l) { this.cBody[c] = b.id; this.moved.push(c, b.id); this.cOv[c] = 0; } b.q = [...from.q]; b.R.set(from.R); b.o = [...from.o]; b.born = this.t; this.shape(b); const R = b.R, c = b.cl; for (let i = 0; i < 3; i++) b.x[i] = b.o[i] + R[i * 3] * c[0] + R[i * 3 + 1] * c[1] + R[i * 3 + 2] * c[2];
    if (!from.fixed) { const r = [b.x[0] - from.x[0], b.x[1] - from.x[1], b.x[2] - from.x[2]], w = from.w; b.w = [...w]; b.v = [from.v[0] + w[1] * r[2] - w[2] * r[1], from.v[1] + w[2] * r[0] - w[0] * r[2], from.v[2] + w[0] * r[1] - w[1] * r[0]]; }
    b.still = false; b.box(); b.iner(); this.awake.push(b); this.shaken.push(b.lo[0], b.lo[1], b.lo[2], b.hi[0], b.hi[1], b.hi[2]); return b;
  }
  // tight grid, mass, centre, inertia and corner points of a loose body
  shape(b) {
    const I = this.cI; let a = [1e9, 1e9, 1e9], z = [-1, -1, -1], m = 0; const c = [0, 0, 0], s = b.c; for (const id of b.list) { const w = this.cM[id]; m += w; for (let q = 0; q < 3; q++) { const v = I[id * 3 + q]; if (v < a[q]) a[q] = v; if (v > z[q]) z[q] = v; c[q] += w * (v + .5) * s[q]; } }
    [b.i0, b.j0, b.k0] = a; b.nx = z[0] - a[0] + 1; b.ny = z[1] - a[1] + 1; b.nz = z[2] - a[2] + 1; b.g = new Int32Array(b.nx * b.ny * b.nz).fill(-1); for (const id of b.list) b.g[I[id * 3] - a[0] + b.nx * (I[id * 3 + 1] - a[1] + b.ny * (I[id * 3 + 2] - a[2]))] = id;
    b.m = m; b.im = 1 / m; for (let q = 0; q < 3; q++) { c[q] /= m; b.cl[q] = c[q]; } let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0; for (const id of b.list) { const w = this.cM[id], x = (I[id * 3] + .5) * s[0] - c[0], y = (I[id * 3 + 1] + .5) * s[1] - c[1], e = (I[id * 3 + 2] + .5) * s[2] - c[2]; xx += w * (y * y + e * e + (s[1] * s[1] + s[2] * s[2]) / 12); yy += w * (x * x + e * e + (s[0] * s[0] + s[2] * s[2]) / 12); zz += w * (x * x + y * y + (s[0] * s[0] + s[1] * s[1]) / 12); xy -= w * x * y; xz -= w * x * e; yz -= w * y * e; }
    const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, D = 1 / (xx * A + xy * B + xz * C); b.J[0] = A * D; b.J[1] = (xx * zz - xz * xz) * D; b.J[2] = (xx * yy - xy * xy) * D; b.J[3] = B * D; b.J[4] = C * D; b.J[5] = (xy * xz - xx * yz) * D;
    b.bl = [a[0] * s[0], a[1] * s[1], a[2] * s[2]]; b.bh = [(z[0] + 1) * s[0], (z[1] + 1) * s[1], (z[2] + 1) * s[2]]; b.pts = null;
  }
  // corner points where it can touch something: lattice corners with at most three of their eight cells filled, thinned out on big lumps
  points(b) {
    if (b.pts) return b.pts; const { nx, ny, nz, g, c } = b, P = [], at = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && g[i + nx * (j + ny * k)] >= 0 ? 1 : 0;
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { let n = 0; for (let q = 0; q < 8; q++) n += at(i - (q & 1), j - (q >> 1 & 1), k - (q >> 2)); if (n && (n < 4 || (n === 4 && (i + j + k) % 3 === 0))) P.push((i + b.i0) * c[0], (j + b.j0) * c[1], (k + b.k0) * c[2]); }
    return b.pts = new Float32Array(P);
  }
  // is this point inside the body? returns the cell (or -1 for none) with depth and outward normal in this.hn, this.hd
  inside(b, x, y, z) {
    const R = b.R, o = b.o, dx = x - o[0], dy = y - o[1], dz = z - o[2], c = b.c, lx = R[0] * dx + R[3] * dy + R[6] * dz, ly = R[1] * dx + R[4] * dy + R[7] * dz, lz = R[2] * dx + R[5] * dy + R[8] * dz; const fx = lx / c[0] - b.i0, fy = ly / c[1] - b.j0, fz = lz / c[2] - b.k0; if (fx < 0 || fy < 0 || fz < 0 || fx >= b.nx || fy >= b.ny || fz >= b.nz) return -1;
    let best = 1e9, a = 2, s = 1, id = 0;
    if (!b.g) { const e = [fx * c[0], (1 - fx) * c[0], fy * c[1], (1 - fy) * c[1], fz * c[2], (1 - fz) * c[2]]; if (b.K.round) { const rx = (fx - .5) * 2, ry = (fy - .5) * 2, r = Math.sqrt(rx * rx + ry * ry); if (r > 1) return -1; const d = (1 - r) * c[0] / 2, v = Math.min(e[4], e[5]); if (d < v && r > 1e-3) { const nx = rx / r, ny = ry / r; this.hd = d; this.hn[0] = R[0] * nx + R[1] * ny; this.hn[1] = R[3] * nx + R[4] * ny; this.hn[2] = R[6] * nx + R[7] * ny; return 0; } this.hd = v; const q = e[4] < e[5] ? -1 : 1; this.hn[0] = R[2] * q; this.hn[1] = R[5] * q; this.hn[2] = R[8] * q; return 0; } for (let q = 0; q < 6; q++) if (e[q] < best) { best = e[q]; a = q >> 1; s = q & 1 ? 1 : -1; } }
    else {
      const nx = b.nx, ny = b.ny, nz = b.nz, i = fx | 0, j = fy | 0, k = fz | 0, g = b.g, at = i + nx * (j + ny * k); id = g[at]; if (id < 0) return -1; const go = (d0, step, lim, len, ax, sg) => { let d = d0, p = at; for (let q = 0; q < 3 && d < best; q++) { p += step; if (q >= lim || g[p] < 0) { best = d; a = ax; s = sg; return; } d += len; } };
      go((fz - k) * c[2], -nx * ny, k, c[2], 2, -1); go((k + 1 - fz) * c[2], nx * ny, nz - 1 - k, c[2], 2, 1); go((fx - i) * c[0], -1, i, c[0], 0, -1); go((i + 1 - fx) * c[0], 1, nx - 1 - i, c[0], 0, 1); go((fy - j) * c[1], -nx, j, c[1], 1, -1); go((j + 1 - fy) * c[1], nx, ny - 1 - j, c[1], 1, 1); if (best > 1e8) best = Math.min(c[0], c[2]);
    }
    this.hd = best; this.hn[0] = R[a] * s; this.hn[1] = R[3 + a] * s; this.hn[2] = R[6 + a] * s; return id;
  }
  ground(x, y) { const g = this.gs, n = this.gn, fx = Math.max(0, Math.min(n - 1.001, (x + this.half) / g - .5)), fy = Math.max(0, Math.min(n - 1.001, (y + this.half) / g - .5)), i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, H = this.H, a = j * n + i; return (H[a] * (1 - u) + H[a + 1] * u) * (1 - v) + (H[a + n] * (1 - u) + H[a + n + 1] * u) * v; }
  // ---------- contacts ----------
  // n points from B to A. cap: the most force (N) this touch can carry before something gives
  touch(A, B, ca, cb, x, y, z, nx, ny, nz, d, cap, mu, e = 0) {
    const i = this.nc; if (i >= NC) return -1; this.nc++; const C = this.C; this.cA[i] = A; this.cB[i] = B; this.ca[i] = ca; this.cb[i] = cb; C.px[i] = x; C.py[i] = y; C.pz[i] = z; C.nx[i] = nx; C.ny[i] = ny; C.nz[i] = nz; C.d[i] = d; C.l[i] = C.lt1[i] = 0; C.max[i] = cap * this.h; C.mu[i] = mu; C.e[i] = e; return i;
  }
  capOf(b, c, n) { if (!b.g) return b.capL; const R = b.R, up = Math.abs(n[0] * R[2] + n[1] * R[5] + n[2] * R[8]); const k = 1 - (1 - this.soft) * Math.min(1, this.cOv[c] * 5); return (this.cL[c] + (this.cV[c] - this.cL[c]) * up * up) * k; }
  // body A's corner points against ground or body B. Big lumps rest on many cells at once, so a corner stands for its share of them.
  corners(A, B) {
    let P = this.points(A), m = P.length; const R = A.R, o = A.o, S = this.sel ||= Array.from({ length: 12 }, () => new Float64Array(11)); let n = 0; const cnt = this.cn4 ||= [0, 0, 0, 0], big = B ? B.lo : null, top = B ? B.hi : null, face = A.g ? Math.pow(A.list.length, .667) : 1; cnt[0] = cnt[1] = cnt[2] = cnt[3] = 0;
    // a small thing against a big structure: look only at the structure's corners inside the small thing's box
    if (B && A.g && m > 120) {
      const c = A.c, q = this.lp ||= new Float32Array(3000), h = [0, 0, 0], l = [0, 0, 0]; for (let i = 0; i < 3; i++) { let mid = 0, e = 0; for (let j = 0; j < 3; j++) { const r = R[j * 3 + i]; mid += r * ((big[j] + top[j]) / 2 - o[j]); e += Math.abs(r) * (top[j] - big[j]) / 2; } const k0 = [A.i0, A.j0, A.k0][i], N = [A.nx, A.ny, A.nz][i]; l[i] = Math.max(0, Math.ceil((mid - e) / c[i]) - k0); h[i] = Math.min(N, Math.floor((mid + e) / c[i]) - k0); }
      const num = Math.max(0, h[0] - l[0] + 1) * Math.max(0, h[1] - l[1] + 1) * Math.max(0, h[2] - l[2] + 1); if (!num) return; if (num < 900) { const { nx, ny, nz, g } = A; m = 0; for (let k = l[2]; k <= h[2]; k++) for (let j = l[1]; j <= h[1]; j++) for (let i = l[0]; i <= h[0]; i++) { let f = 0; for (let z = 0; z < 8; z++) { const u = i - (z & 1), v = j - (z >> 1 & 1), w = k - (z >> 2); if (u >= 0 && v >= 0 && w >= 0 && u < nx && v < ny && w < nz && g[u + nx * (v + ny * w)] >= 0) f++; } if (f && f < 5) { q[m++] = (i + A.i0) * c[0]; q[m++] = (j + A.j0) * c[1]; q[m++] = (k + A.k0) * c[2]; } } P = q; }
    }
    for (let i = 0; i < m; i += 3) {
      const a = P[i], b = P[i + 1], c = P[i + 2], x = o[0] + R[0] * a + R[1] * b + R[2] * c, y = o[1] + R[3] * a + R[4] * b + R[5] * c, z = o[2] + R[6] * a + R[7] * b + R[8] * c; let d, nx = 0, ny = 0, nz = 1, cb = -1;
      if (!B) { if (z > this.hmax + .001) continue; const h = this.ground(x, y); if (z > h) continue; d = h - z; } else { if (x < big[0] || y < big[1] || z < big[2] || x > top[0] || y > top[1] || z > top[2]) continue; cb = this.inside(B, x, y, z); if (cb < 0) continue; d = this.hd; nx = this.hn[0]; ny = this.hn[1]; nz = this.hn[2]; }
      const qd = (x > A.x[0] ? 1 : 0) + (y > A.x[1] ? 2 : 0), at = qd * 3; let slot = -1; if (cnt[qd] < 3) slot = at + cnt[qd]++; else { let w = at; for (let q = at + 1; q < at + 3; q++) if (S[q][3] < S[w][3]) w = q; if (d > S[w][3]) slot = w; } if (slot < 0) continue; const s = S[slot]; s[0] = x; s[1] = y; s[2] = z; s[3] = d; s[4] = nx; s[5] = ny; s[6] = nz; s[7] = cb; s[8] = a; s[9] = b; s[10] = c; n++;
    }
    if (!n) return; const tot = cnt[0] + cnt[1] + cnt[2] + cnt[3], share = Math.max(1, face / tot), nn = this.nn3 ||= [0, 0, 0]; for (let q = 0; q < 4; q++) for (let k = 0; k < cnt[q]; k++) { const s = S[q * 3 + k]; nn[0] = s[4]; nn[1] = s[5]; nn[2] = s[6]; const ca = A.g ? this.cellNear(A, s[8], s[9], s[10]) : 0; let cap = (A.g ? this.capOf(A, ca, nn) : A.capL) * share; if (B) cap = Math.min(cap, this.capOf(B, s[7], nn) * Math.max(1, Math.min(share, 4))); this.touch(A, B, ca, s[7], s[0], s[1], s[2], s[4], s[5], s[6], s[3], cap, B ? .5 * (A.mu + B.mu) : A.mu); }
  }
  // a filled cell next to corner point i
  cellAt(b, i) { return this.cellNear(b, b.pts[i], b.pts[i + 1], b.pts[i + 2]); }
  cellNear(b, lx, ly, lz) { const c = b.c, x = Math.round(lx / c[0]) - b.i0, y = Math.round(ly / c[1]) - b.j0, z = Math.round(lz / c[2]) - b.k0; for (let q = 0; q < 8; q++) { const u = x - (q & 1), v = y - (q >> 1 & 1), w = z - (q >> 2); if (u >= 0 && v >= 0 && w >= 0 && u < b.nx && v < b.ny && w < b.nz) { const e = b.g[u + b.nx * (v + b.ny * w)]; if (e >= 0) return e; } } return b.list[0]; }
  near(lo, hi, f) { const s = this.bs, n = this.bn, h = n / 2, st = ++this.stamp, x0 = Math.max(0, Math.floor(lo[0] / s + h)), x1 = Math.min(n - 1, Math.floor(hi[0] / s + h)), y0 = Math.max(0, Math.floor(lo[1] / s + h)), y1 = Math.min(n - 1, Math.floor(hi[1] / s + h)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const L = this.bin[y * n + x]; for (let i = L.length - 1; i >= 0; i--) { const b = L[i]; if (!b || b.stamp === st) continue; b.stamp = st; if (b.lo[0] < hi[0] && b.hi[0] > lo[0] && b.lo[1] < hi[1] && b.hi[1] > lo[1] && b.lo[2] < hi[2] && b.hi[2] > lo[2]) f(b); } } }
  collide() {
    this.nc = 0; const W = this.awake; for (const b of W) { b.box(); b.Jn = 0; b.jl.length = 0; } W.sort((a, b) => a.lo[0] - b.lo[0]);
    for (let i = 0; i < W.length; i++) {
      const a = W[i]; if (a.lo[2] < this.hmax + .01) this.corners(a, null);
      for (let j = i + 1; j < W.length && W[j].lo[0] < a.hi[0]; j++) { const b = W[j]; if (a.lo[1] < b.hi[1] && a.hi[1] > b.lo[1] && a.lo[2] < b.hi[2] && a.hi[2] > b.lo[2]) { this.corners(a, b); this.corners(b, a); } }
      const sp = a.v[0] * a.v[0] + a.v[1] * a.v[1] + a.v[2] * a.v[2] > .16 * this.unit; this.near(a.lo, a.hi, b => { if (b === a) return; const n0 = this.nc; this.corners(a, b); this.corners(b, a); if (this.nc > n0 && sp && !b.fixed && !b.anchor) this.pend.push(b); });
    }
    while (this.pend.length) this.wake(this.pend.pop()); this.topTouch();
  }
  // ---------- the driven top ----------
  // The user's own top, blown up to the size this map needs: same outline, same mass spread, same metal. Mass goes with size cubed.
  spawnTop(spec) {
    const T = this.map.top, d = build(spec), k = T.d / 2 / d.Rm, b = this.T = new Body(-1); b.top = true; b.k = k; b.def = d; b.m = d.m * k ** 3; b.im = 1 / b.m; b.Ia = d.Ia * k ** 5; b.It = d.It * k ** 5; b.r = T.d / 2; b.zc = d.zc * k; b.zl = d.zlo * k; b.zh = Math.max(d.zhi, d.slabs.reduce((a, s) => Math.max(a, s.zhi || 0), 0)) * k; b.zb = d.zhi * k; b.mu = .45;
    b.w0 = T.rim / b.r; b.P = [...T.p, 0]; const nr = b.nr = 56; b.R0 = new Float32Array(N); for (let i = 0; i < N; i++) b.R0[i] = d.c.R[i] * k; this.reset(true); this.pend = []; this.hmax = 0;
    b.core = d.slabs[0].c.max * k; b.tipR = Math.max(.02, (d.tipRings[0].rd + d.tipRings[0].rf)) * k;
  }
  reset(first) { const b = this.T, s = this.spin0 || 1; b.x = first ? [b.P[0], b.P[1], b.zc] : [b.x[0], b.x[1], this.ground(b.x[0], b.x[1]) + b.zc + b.r * .5]; b.v = first ? [0, 0, 0] : [b.v[0] * .3, b.v[1] * .3, 0]; b.a = [0, 0, 1]; b.ph = 0; b.L = [0, 0, b.Ia * b.w0]; b.boost = 1; b.down = 0; this.frame(); }
  frame() {
    const b = this.T, a = b.a, n = 1 / Math.hypot(...a); a[0] *= n; a[1] *= n; a[2] *= n; let e = Math.abs(a[0]) < .9 ? [1, 0, 0] : [0, 1, 0], d = e[0] * a[0] + e[1] * a[1]; e = [e[0] - d * a[0], e[1] - d * a[1], e[2] - d * a[2]]; d = 1 / Math.hypot(...e); e = [e[0] * d, e[1] * d, e[2] * d]; b.e1 = e; b.e2 = [a[1] * e[2] - a[2] * e[1], a[2] * e[0] - a[0] * e[2], a[0] * e[1] - a[1] * e[0]];
    const ia = 1 / b.Ia, it = 1 / b.It, K = b.K = b.K || new Float64Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) K[i * 3 + j] = (i === j ? it : 0) + (ia - it) * a[i] * a[j]; const L = b.L; for (let i = 0; i < 3; i++) b.w[i] = K[i * 3] * L[0] + K[i * 3 + 1] * L[1] + K[i * 3 + 2] * L[2]; b.sp = b.w[0] * a[0] + b.w[1] * a[1] + b.w[2] * a[2];
    const s = Math.sqrt(1 - a[2] * a[2]), u = b.r * s; b.lo = [b.x[0] - b.r, b.x[1] - b.r, b.x[2] - b.zc * a[2] - u - .05]; b.hi = [b.x[0] + b.r, b.x[1] + b.r, b.x[2] + (b.zh - b.zc) + u];
  }
  topTouch() {
    const b = this.T, a = b.a, x = b.x, hits = []; this.near(b.lo, b.hi, q => { if (!q.fixed && !q.anchor) this.pend.push(q); else hits.push(q); }); for (const q of this.pend) { this.wake(q); q.box(); } this.pend.length = 0; for (const q of this.awake) if (q.lo[0] < b.hi[0] && q.hi[0] > b.lo[0] && q.lo[1] < b.hi[1] && q.hi[1] > b.lo[1] && q.lo[2] < b.hi[2] && q.hi[2] > b.lo[2]) hits.push(q);
    // tip on the ground
    const tx = x[0] - a[0] * b.zc, ty = x[1] - a[1] * b.zc, tz = x[2] - a[2] * b.zc; { const h = this.ground(tx, ty); b.air = tz - h; if (tz < h) this.touch(b, null, -1, -1, tx, ty, h, 0, 0, 1, h - tz, 1e15, 0); }
    const nr = b.nr, off = this.n * 0.37, zs = [b.zl * 1.0, (b.zl + b.zb) / 2, b.zb]; b.cut = 0;
    for (let i = 0; i < nr; i++) {
      const th = (i + off % 1) / nr * Math.PI * 2, k = Math.floor(th / (Math.PI * 2) * N) % N, r = b.R0[k], t = th + b.ph, c = Math.cos(t), s = Math.sin(t), ux = b.e1[0] * c + b.e2[0] * s, uy = b.e1[1] * c + b.e2[1] * s, uz = b.e1[2] * c + b.e2[2] * s, vx = -b.e1[0] * s + b.e2[0] * c, vy = -b.e1[1] * s + b.e2[1] * c, vz = -b.e1[2] * s + b.e2[2] * c;
      // the outline's own slope here: a tooth face catches, a smooth curve slides by
      const sl = (b.R0[(k + 4) % N] - b.R0[(k + N - 4) % N]) / (8 / N * Math.PI * 2 * r), ln = 1 / Math.sqrt(1 + sl * sl); const nx = (ux - vx * sl) * ln, ny = (uy - vy * sl) * ln, nz = (uz - vz * sl) * ln;
      for (let q = 0; q < 3; q++) {
        const z = zs[q] - b.zc, px = x[0] + ux * r + a[0] * z, py = x[1] + uy * r + a[1] * z, pz = x[2] + uz * r + a[2] * z; if (q !== 1) { const h = this.ground(px, py); if (pz < h) this.touch(b, null, -1, -1, px, py, pz, 0, 0, 1, h - pz, 1e15, .35); }
        for (const B of hits) { if (px < B.lo[0] || py < B.lo[1] || pz < B.lo[2] || px > B.hi[0] || py > B.hi[1] || pz > B.hi[2]) continue; const ce = this.inside(B, px, py, pz); if (ce < 0) continue; const side = [-nx, -ny, -nz], cap = B.anchor ? Math.min(B.anchor, B.capL) : this.capOf(B, ce, side); this.touch(b, B, -1, ce, px, py, pz, -nx, -ny, -nz, Math.min(this.hd, r * .1), cap, .5, .15); b.cut++; }
      }
      // underside, for landing on roofs
      if (i % 7 === 0) { const f = .55, z = b.zl - b.zc, px = x[0] + ux * r * f + a[0] * z, py = x[1] + uy * r * f + a[1] * z, pz = x[2] + uz * r * f + a[2] * z; for (const B of hits) { const ce = this.inside(B, px, py, pz); if (ce >= 0) this.touch(b, B, -1, ce, px, py, pz, a[0], a[1], a[2], this.hd, this.capOf(B, ce, a), .4); } }
    }
    for (const B of hits) { const ce = this.inside(B, tx, ty, tz); if (ce >= 0) this.touch(b, B, -1, ce, tx, ty, tz, 0, 0, 1, this.hd, B.anchor ? B.anchor : this.capOf(B, ce, [0, 0, 1]), .3); if (B.fixed && !B.g) continue;
      // their corners against the top's own volume, for whatever lands on it
      if (B.fixed) continue; const P = this.points(B), R = B.R, o = B.o; let n = 0; for (let i = 0; i < P.length && n < 10; i += 3) { const px = o[0] + R[0] * P[i] + R[1] * P[i + 1] + R[2] * P[i + 2] - x[0], py = o[1] + R[3] * P[i] + R[4] * P[i + 1] + R[5] * P[i + 2] - x[1], pz = o[2] + R[6] * P[i] + R[7] * P[i + 1] + R[8] * P[i + 2] - x[2], z = px * a[0] + py * a[1] + pz * a[2] + b.zc; if (z < 0 || z > b.zh) continue; const qx = px - a[0] * (z - b.zc), qy = py - a[1] * (z - b.zc), qz = pz - a[2] * (z - b.zc), rr = Math.sqrt(qx * qx + qy * qy + qz * qz), lim = z > b.zl ? (z > b.zb ? b.r * .55 : b.r) : b.core * (.3 + .7 * z / b.zl); if (rr > lim || rr < 1e-6) continue;
        const up = b.zh - z, ro = lim - rr; let nx, ny, nz, d; if (up < ro && z > b.zl) { nx = a[0]; ny = a[1]; nz = a[2]; d = up; } else { nx = qx / rr; ny = qy / rr; nz = qz / rr; d = ro; } const ce = B.g ? this.cellAt(B, i) : 0, nn = [nx, ny, nz]; this.touch(B, b, ce, -1, px + x[0], py + x[1], pz + x[2], nx, ny, nz, Math.min(d, b.r * .1), this.capOf(B, ce, nn) * Math.max(1, B.list.length ** .5), .45); n++; } }
  }
  // steering. Keys ask for a direction; the top leans that way and its tip digs in. Grip limits the push, and the push is paid for out of the spin.
  drive(I, h) {
    const b = this.T, T = this.map.top, a = b.a, down = b.air < b.r * .12 || b.on > 0, sp = Math.abs(b.sp), E = .5 * b.Ia * b.sp * b.sp, u = Math.hypot(I.x, I.y), ux = u > 1 ? I.x / u : I.x, uy = u > 1 ? I.y / u : I.y, go = I.boost && b.boost > .02 && u > .1; b.boost = Math.max(0, Math.min(1, b.boost + (go ? -h / 2.2 : h / 9))); const strong = Math.min(1, sp / (b.w0 * .3)), top = T.v * (go ? 1.75 : 1) * (.35 + .65 * strong);
    let ax = (ux * top - b.v[0]) * (u > .05 ? 2.6 : .9), ay = (uy * top - b.v[1]) * (u > .05 ? 2.6 : .9); const lim = T.grip * G * (go ? 1.7 : 1) * (.25 + .75 * strong), l = Math.hypot(ax, ay); if (l > lim) { ax *= lim / l; ay *= lim / l; } this.acc = [ax, ay];
    if (down) { b.v[0] += ax * h; b.v[1] += ay * h; const P = b.m * (ax * b.v[0] + ay * b.v[1]); if (P > 0 && sp > 1e-3) this.spinE(-P * h * .6); this.dig = b.m * Math.hypot(ax, ay) * .3 + b.m * G; } else this.dig = 0;
    // a motor in the hub keeps winding it back up, with a fixed power
    if (this.motor && E < .5 * b.Ia * b.w0 * b.w0) this.spinE(this.motor * T.wind * .5 * b.Ia * b.w0 * b.w0 * h * (b.down ? 0 : 1));
    if (go && sp < b.w0 * 1.15) this.spinE(.05 * b.Ia * b.w0 * b.w0 * h);
    // balance: hold the axis near a lean into the turn. The torque has to work through the gyroscope, so with little spin there is little control
    const k = T.lean / Math.max(lim, 1e-6), tx = ax * k, ty = ay * k, n = 1 / Math.sqrt(1 + tx * tx + ty * ty), w = [tx * n - a[0], ty * n - a[1], n - a[2]], r = T.hold; let dx = w[0] * r, dy = w[1] * r, dz = w[2] * r; const Ls = b.Ia * b.sp, cap = T.auth * b.m * G * b.r * (.15 + .85 * strong) * Math.min(1, sp / (b.w0 * .16)); let mx = Ls * (a[1] * dz - a[2] * dy), my = Ls * (a[2] * dx - a[0] * dz), mz = Ls * (a[0] * dy - a[1] * dx);
    // damping of the slow swing left over from knocks
    const wx = b.w[0] - a[0] * b.sp, wy = b.w[1] - a[1] * b.sp, wz = b.w[2] - a[2] * b.sp, kd = b.It * T.hold * 1.2; mx -= wx * kd; my -= wy * kd; mz -= wz * kd; const ml = Math.hypot(mx, my, mz); if (ml > cap) { mx *= cap / ml; my *= cap / ml; mz *= cap / ml; } b.L[0] += mx * h; b.L[1] += my * h; b.L[2] += mz * h;
    // the ground pushes up at the tip, off to one side once it leans
    if (I.hop && down && !this.hopped) { b.v[2] += Math.sqrt(2 * G * T.hop); this.hopped = true; this.ev.push([7, b.x[0], b.x[1], 0, 1, 0, 0, 0, 0]); } if (!I.hop) this.hopped = false; if (I.reset) this.reset(false); this.frame();
  }
  spinE(dE) { const b = this.T, s = b.sp || 1e-6, E = Math.max(0, .5 * b.Ia * s * s + dE), n = Math.sqrt(2 * E / b.Ia) * Math.sign(s), d = b.Ia * (n - s); b.L[0] += b.a[0] * d; b.L[1] += b.a[1] * d; b.L[2] += b.a[2] * d; b.sp = n; }
  // ---------- solve ----------
  solve() {
    const C = this.C, h = this.h, n = this.nc, cor = 1.5 * Math.sqrt(this.unit), slop = this.unit * .006, Z = this.zero ||= new Body(-9); Z.im = 0; Z.K.fill(0); Z.v = [0, 0, 0]; Z.w = [0, 0, 0]; for (const i of [0, 1, 2]) Z.x[i] = 0;
    for (let i = 0; i < n; i++) {
      const a = this.cA[i], b = this.cB[i] || Z, fa = a.top || !a.still ? 1 : 0, fb = b !== Z && (b.top || !b.still) ? 1 : 0, nx = C.nx[i], ny = C.ny[i], nz = C.nz[i], rx = C.px[i] - a.x[0], ry = C.py[i] - a.x[1], rz = C.pz[i] - a.x[2], sx = C.px[i] - b.x[0], sy = C.py[i] - b.x[1], sz = C.pz[i] - b.x[2];
      const m = em(a, rx, ry, rz, nx, ny, nz, fa) + em(b, sx, sy, sz, nx, ny, nz, fb); C.mn[i] = m > 0 ? 1 / m : 0; this.rel(i, a, b, fa, fb); const u = this.rv, vn = u[0] * nx + u[1] * ny + u[2] * nz; let tx = u[0] - vn * nx, ty = u[1] - vn * ny, tz = u[2] - vn * nz, l = Math.sqrt(tx * tx + ty * ty + tz * tz); if (l < 1e-6) { if (Math.abs(nx) > .7) { tx = -ny; ty = nx; tz = 0; } else { tx = 0; ty = -nz; tz = ny; } l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; }
      tx /= l; ty /= l; tz /= l; C.t1x[i] = tx; C.t1y[i] = ty; C.t1z[i] = tz; const mt = em(a, rx, ry, rz, tx, ty, tz, fa) + em(b, sx, sy, sz, tx, ty, tz, fb); C.mt[i] = mt > 0 ? 1 / mt : 0; C.vn0[i] = vn; C.bias[i] = Math.min(cor, .15 * Math.max(0, C.d[i] - slop) / h) + (vn < -1 * Math.sqrt(this.unit) ? -vn * C.e[i] : 0);
    }
    for (let it = 0; it < 7; it++) for (let q = 0; q < n; q++) {
      const i = it & 1 ? n - 1 - q : q, a = this.cA[i], b = this.cB[i] || Z, fa = a.top || !a.still ? 1 : 0, fb = b !== Z && (b.top || !b.still) ? 1 : 0; if (!fa && !fb) continue; this.rel(i, a, b, fa, fb); const u = this.rv, nx = C.nx[i], ny = C.ny[i], nz = C.nz[i]; let dl = (C.bias[i] - (u[0] * nx + u[1] * ny + u[2] * nz)) * C.mn[i]; const l0 = C.l[i]; let l = l0 + dl; if (l < 0) l = 0; if (l > C.max[i]) l = C.max[i]; dl = l - l0; C.l[i] = l;
      const tx = C.t1x[i], ty = C.t1y[i], tz = C.t1z[i]; let dt = -(u[0] * tx + u[1] * ty + u[2] * tz) * C.mt[i]; const t0 = C.lt1[i], lm = C.mu[i] * l; let t = t0 + dt; if (t > lm) t = lm; if (t < -lm) t = -lm; dt = t - t0; C.lt1[i] = t; const jx = nx * dl + tx * dt, jy = ny * dl + ty * dt, jz = nz * dl + tz * dt; if (fa) this.push(a, C.px[i], C.py[i], C.pz[i], jx, jy, jz); if (fb) this.push(b, C.px[i], C.py[i], C.pz[i], -jx, -jy, -jz);
    }
  }
  rel(i, a, b, fa, fb) { const C = this.C, r = this.rv ||= [0, 0, 0]; r[0] = r[1] = r[2] = 0; if (fa) { const x = C.px[i] - a.x[0], y = C.py[i] - a.x[1], z = C.pz[i] - a.x[2], v = a.v, w = a.w; r[0] = v[0] + w[1] * z - w[2] * y; r[1] = v[1] + w[2] * x - w[0] * z; r[2] = v[2] + w[0] * y - w[1] * x; } if (fb) { const x = C.px[i] - b.x[0], y = C.py[i] - b.x[1], z = C.pz[i] - b.x[2], v = b.v, w = b.w; r[0] -= v[0] + w[1] * z - w[2] * y; r[1] -= v[1] + w[2] * x - w[0] * z; r[2] -= v[2] + w[0] * y - w[1] * x; } }
  push(b, px, py, pz, jx, jy, jz) { const x = px - b.x[0], y = py - b.x[1], z = pz - b.x[2], cx = y * jz - z * jy, cy = z * jx - x * jz, cz = x * jy - y * jx, K = b.K, m = b.im; b.v[0] += jx * m; b.v[1] += jy * m; b.v[2] += jz * m; b.w[0] += K[0] * cx + K[1] * cy + K[2] * cz; b.w[1] += K[3] * cx + K[4] * cy + K[5] * cz; b.w[2] += K[6] * cx + K[7] * cy + K[8] * cz; if (b.top) { b.L[0] += cx; b.L[1] += cy; b.L[2] += cz; } }
  // what gave way: work done on each cell pushed past its strength
  damage() {
    const C = this.C, h = this.h, T = this.T; T.on = Math.max(0, (T.on || 0) - 1); for (let i = 0; i < this.nc; i++) {
      const l = C.l[i]; if (l <= 0) continue; const a = this.cA[i], b = this.cB[i]; if (a.top && C.nz[i] > .5) T.on = 6; const hit = l >= C.max[i] * .999; if (!a.top) { a.Jn += l; a.jl.push(i); } if (b && !b.top) { b.Jn += l; b.jl.push(i); }
      const vn = -C.vn0[i]; if (b && b.fixed && b.g && C.nz[i] > .5 && !a.top) this.cX[this.cb[i]] = Math.max(this.cX[this.cb[i]], l / h * .8), b.load = true;
      if (l > this.quiet(a, b) && vn > .6 * Math.sqrt(this.unit)) this.ring(i, l, vn, a, b);
      if (!hit) continue; for (const [B, c, o, sg] of [[a, this.ca[i], b, 1], [b, this.cb[i], a, -1]]) {
        if (!B || B.top) continue; if (B.anchor) { if (l >= B.anchor * h * .99) { this.wake(B); this.ev.push([5, C.px[i], C.py[i], C.pz[i], B.kind, 0, 0, 0, 0]); } else continue; }
        const nn = [C.nx[i], C.ny[i], C.nz[i]], w = l * Math.max(vn, .2); if (!B.g) { if (l < B.capL * h * .99) continue; B.wd += w; if (B.wd > B.capT) this.breakProp(B, o, i); continue; } if (!this.cAl[c] || l < this.capOf(B, c, nn) * h * .95) continue;
        const mt = this.mt(c), need = this.capOf(B, c, nn) * mt.crush * Math.min(B.c[0], B.c[2]); this.cOv[c] += w / need * (B.fixed ? 1 : 1); this.work += w; if (this.cOv[c] > 1) { let v = [0, 0, 0]; if (o && o.top) { this.rel(i, a, b, 1, 0); const u = this.rv, k = .32 + .2 * this.rnd(); v = [u[0] * k, u[1] * k, u[2] * k + Math.abs(vn) * .06]; if (B.fixed) this.rock(B, -u[0], -u[1], this.cM[c] * .35); const J = this.cM[c] * .1; this.push(o, C.px[i], C.py[i], C.pz[i], -u[0] * J, -u[1] * J, -u[2] * J); } else if (!B.fixed) v = [0, 0, 0]; this.crush(c, B, v[0], v[1], v[2], o && o.top ? 1 : 0); if (!(o && o.top) && B.list.length > 24) this.storey(B, c, nn); }
      }
    }
  }
  // a corner stood in for its share of the floor, so when it goes, that share of the floor goes with it
  storey(b, c, n) {
    const R = b.R, u = [0, 1, 2].map(i => Math.abs(n[0] * R[i] + n[1] * R[3 + i] + n[2] * R[6 + i])), ax = u[2] > .6 ? 2 : u[0] > u[1] ? 0 : 1, lv = this.cI[c * 3 + ax], I = this.cI; let k = Math.min(14, Math.pow(b.list.length, .667) / 11), a = 0; const L = b.list, s = (this.rnd() * L.length) | 0;
    const near = []; for (let q = 0; q < L.length; q++) { const e = L[(q + s) % L.length]; if (this.cAl[e] && I[e * 3 + ax] === lv && this.cBody[e] === b.id) near.push([Math.abs(I[e * 3] - I[c * 3]) + Math.abs(I[e * 3 + 1] - I[c * 3 + 1]) + Math.abs(I[e * 3 + 2] - I[c * 3 + 2]), e]); } near.sort((p, q) => p[0] - q[0]); for (; a < near.length && k > 0; a++, k--) if (k >= 1 || this.rnd() < k) { if (this.awake.length < this.maxAwake * .55 && this.rnd() < .3) this.split(b, [near[a][1]]); else this.crush(near[a][1], b, 0, 0, 0); }
  }
  // a standing building sways when it is struck, at the slow beat its height gives it
  rock(b, vx, vy, m) { if (!b.sw) { const H = b.nz * b.c[2]; b.sw = [0, 0, 0, 0]; b.sf = Math.min(9, 46 / H) * 6.283; b.sm = b.list.reduce((a, c) => a + this.cM[c], 0); b.sH = H; b.q0 = [...b.q]; const R = b.R, w = b.nx * b.c[0] / 2, l = b.ny * b.c[1] / 2; b.pv = [b.o[0] + R[0] * w + R[1] * l, b.o[1] + R[3] * w + R[4] * l]; this.sway.push(b); } const k = 9 * m / b.sm / b.sH, L = .35; b.sw[2] = Math.max(-L, Math.min(L, b.sw[2] - vx * k)); b.sw[3] = Math.max(-L, Math.min(L, b.sw[3] - vy * k)); }
  rocking(h) { for (const b of this.sway) { const s = b.sw, w = b.sf; for (let i = 0; i < 2; i++) { s[2 + i] += (-w * w * s[i] - 2 * .06 * w * s[2 + i]) * h; s[i] = Math.max(-.012, Math.min(.012, s[i] + s[2 + i] * h)); } } }
  quiet(a, b) { const m = a.top ? (b && !b.fixed ? Math.min(b.m, a.m) : a.m * .02) : a.m; return m * .5 * Math.sqrt(this.unit); }
  ring(i, l, vn, a, b) { if (this.ev.length > 400) return; const C = this.C, k = a.top || (b && b.top) ? 1 : 0, o = a.top ? b : a; this.ev.push([2, C.px[i], C.py[i], C.pz[i], l, vn, k, !o ? -1 : o.g ? -2 - o.st : o.kind, o ? o.m : 0]); }
  breakProp(b, o, i) {
    if (b.gone) return; const K = b.K, C = this.C; if (K.brk === 'dent') { b.dent = (b.dent || 0) + 1; b.wd = 0; b.capT *= 1.6; this.ev.push([6, ...b.x, b.kind, ...b.v, 0]); if (b.dent < (K.hits || 4)) return; }
    this.ev.push([6, ...b.x, b.kind, ...b.v, 1]); this.massGone += b.m; if (K.rub) for (let q = 0; q < K.rub[1]; q++) { const s = b.c, r = K.rub[2] * (.6 + .8 * this.rnd()), k = K.rub[0], un = Math.sqrt(this.unit), h = k === 4 ? [r * 2.6, r * .4, r * .3] : k === 1 ? [r * 1.7, r * 1.1, r * .12] : k === 5 ? [r * 1.5, r, r * .3] : [r, r * .8, r * .7]; this.rub([6, 7, 6, 6, 4, 5][k], b.x[0] + (this.rnd() - .5) * s[0], b.x[1] + (this.rnd() - .5) * s[1], b.x[2] + (this.rnd() - .5) * s[2], b.v[0] + (this.rnd() - .5) * 3 * un, b.v[1] + (this.rnd() - .5) * 3 * un, b.v[2] + this.rnd() * 2 * un, ...h, b.q, 4 / un); } this.kill(b);
  }
  // A lump in mid-crash bends. Work out what each cut plane has to carry to keep both halves moving together, and break it at the worst one if it can't.
  snap(b) {
    const n = b.list.length; if (n < 3 || !b.jl.length || b.Jn < b.m * .35 * Math.sqrt(this.unit)) return; const C = this.C, h = this.h, s = b.c, R = b.R, I = this.cI, D = [b.nx, b.ny, b.nz], i0 = [b.i0, b.j0, b.k0]; const F = [0, 0, 0], T = [0, 0, 0], loc = b.jl.map(i => { const sg = this.cA[i] === b ? 1 : -1, l = C.l[i] * sg, t = C.lt1[i] * sg, jx = C.nx[i] * l + C.t1x[i] * t, jy = C.ny[i] * l + C.t1y[i] * t, jz = C.nz[i] * l + C.t1z[i] * t, x = C.px[i] - b.x[0], y = C.py[i] - b.x[1], z = C.pz[i] - b.x[2]; const J = [R[0] * jx + R[3] * jy + R[6] * jz, R[1] * jx + R[4] * jy + R[7] * jz, R[2] * jx + R[5] * jy + R[8] * jz], P = [R[0] * x + R[3] * y + R[6] * z, R[1] * x + R[4] * y + R[7] * z, R[2] * x + R[5] * y + R[8] * z]; for (let q = 0; q < 3; q++) F[q] += J[q]; T[0] += P[1] * J[2] - P[2] * J[1]; T[1] += P[2] * J[0] - P[0] * J[2]; T[2] += P[0] * J[1] - P[1] * J[0]; return [J, P]; });
    const j = b.J, dv = F.map(q => q * b.im), dw = [j[0] * T[0] + j[3] * T[1] + j[4] * T[2], j[3] * T[0] + j[1] * T[1] + j[5] * T[2], j[4] * T[0] + j[5] * T[1] + j[2] * T[2]]; let best = 1, cut = null; const cap0 = this.cV[b.list[0]], mt = this.mt(b.list[0]);
    for (let ax = 0; ax < 3; ax++) {
      const d = D[ax]; if (d < 2) continue; const fx = new Float64Array(d * 6), cnt = new Int32Array(d), cs = new Float64Array(d); for (const c of b.list) { const k = I[c * 3 + ax] - i0[ax], m = this.cM[c], x = (I[c * 3] + .5) * s[0] - b.cl[0], y = (I[c * 3 + 1] + .5) * s[1] - b.cl[1], z = (I[c * 3 + 2] + .5) * s[2] - b.cl[2], a = m * (dv[0] + dw[1] * z - dw[2] * y), e = m * (dv[1] + dw[2] * x - dw[0] * z), f = m * (dv[2] + dw[0] * y - dw[1] * x); fx[k * 6] -= a; fx[k * 6 + 1] -= e; fx[k * 6 + 2] -= f; fx[k * 6 + 3] -= y * f - z * e; fx[k * 6 + 4] -= z * a - x * f; fx[k * 6 + 5] -= x * e - y * a; cnt[k]++; cs[k] += this.cV[c]; }
      for (const [J, P] of loc) { const k = Math.max(0, Math.min(d - 1, Math.floor((P[ax] + b.cl[ax]) / s[ax]) - i0[ax])); fx[k * 6] += J[0]; fx[k * 6 + 1] += J[1]; fx[k * 6 + 2] += J[2]; fx[k * 6 + 3] += P[1] * J[2] - P[2] * J[1]; fx[k * 6 + 4] += P[2] * J[0] - P[0] * J[2]; fx[k * 6 + 5] += P[0] * J[1] - P[1] * J[0]; }
      const S = [0, 0, 0, 0, 0, 0], u = (ax + 1) % 3, v = (ax + 2) % 3; for (let k = 0; k < d - 1; k++) { for (let q = 0; q < 6; q++) S[q] += fx[k * 6 + q]; const nb = Math.min(cnt[k], cnt[k + 1]); if (!nb) continue; const at = (k + 1 + i0[ax]) * s[ax] - b.cl[ax], Mu = S[3 + u] + at * S[v], Mv = S[3 + v] - at * S[u], cap = Math.min(cs[k] / cnt[k], cs[k + 1] / cnt[k + 1]) * h, wid = Math.max(s[u], s[v]) * Math.sqrt(nb), M = Math.hypot(Mu, Mv), pull = Math.max(0, -S[ax]), sh = Math.hypot(S[u], S[v]); let r = (M / (wid * .17 * nb + 1e-9) + pull / nb) / (cap * mt.ten) + sh / nb / (cap * Math.max(mt.lat, .1)); const lay = 1 + 4 * (1 - Math.abs(R[8])); r *= lay; if (r > best) { best = r; cut = [ax, k + 1 + i0[ax]]; } }
    }
    if (!cut) return; const up = b.list.filter(c => I[c * 3 + cut[0]] + (this.rnd() < .16 ? -1 : 0) >= cut[1]); if (!up.length || up.length === n) return; this.ev.push([3, ...b.x, Math.sqrt(n), 0, 0, 0, this.map.structs[b.st].snd || 0]); if (best > 2 && n < 200) for (const c of up) if (I[c * 3 + cut[0]] === cut[1] && this.rnd() < .22) this.crush(c, b, 0, 0, 0); this.split(b, up.filter(c => this.cAl[c]));
  }
  // ---------- one step ----------
  step(I) {
    const h = this.h, T = this.T; this.n++; this.t += h; if (this.free0) while (this.free0.length && this.free0[0][1] < this.n) this.free.push(this.free0.shift()[0]);
    this.drive(I, h); T.v[2] -= G * h; for (const b of this.awake) { b.v[2] -= G * h; const k = 1 - .02 * h; b.w[0] *= k; b.w[1] *= k; b.w[2] *= k; }
    this.collide(); this.solve(); this.damage(); for (const b of [...this.awake]) if (b.g && b.used) this.snap(b);
    this.mendAll(); this.stir();
    // move
    { const b = T; for (let i = 0; i < 3; i++) b.x[i] += b.v[i] * h; const L = b.L, l = Math.hypot(...L) + 1e-12, la = L[0] * b.a[0] + L[1] * b.a[1] + L[2] * b.a[2], w = l / b.It * h, u = [L[0] / l, L[1] / l, L[2] / l], a = b.a, c = Math.cos(w), s = Math.sin(w), d = u[0] * a[0] + u[1] * a[1] + u[2] * a[2]; b.a = [a[0] * c + (u[1] * a[2] - u[2] * a[1]) * s + u[0] * d * (1 - c), a[1] * c + (u[2] * a[0] - u[0] * a[2]) * s + u[1] * d * (1 - c), a[2] * c + (u[0] * a[1] - u[1] * a[0]) * s + u[2] * d * (1 - c)]; b.ph = (b.ph + la / b.Ia * h) % (Math.PI * 2); const e = this.half * .97 - b.r; for (let i = 0; i < 2; i++) if (Math.abs(b.x[i]) > e) { b.x[i] = Math.sign(b.x[i]) * e; b.v[i] *= -.4; } this.frame(); b.down = b.a[2] < .55 ? b.down + h : 0; if (b.x[2] < -2 * b.r || !Number.isFinite(b.x[0] + b.L[0])) { b.x = [0, 0, 0]; this.reset(true); } this.plough(); }
    const W = this.awake, calm = W.length > this.maxAwake * .7 ? 5 : 1, wl = .1 / Math.sqrt(this.unit); let k = 0; for (const b of W) { if (!b.used) continue; const v = b.v, w = b.w, v2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], w2 = w[0] * w[0] + w[1] * w[1] + w[2] * w[2], cap = 90 * Math.sqrt(this.unit / 4) + 25; if (v2 > cap * cap) { const q = cap / Math.sqrt(v2); v[0] *= q; v[1] *= q; v[2] *= q; } for (let i = 0; i < 3; i++) b.x[i] += v[i] * h; turn(b, h); b.rot(); b.iner(); if (v2 < .02 * this.unit * calm && w2 < wl * calm) { b.rest += h; if (b.jl.length) { v[0] *= .9; v[1] *= .9; w[0] *= .9; w[1] *= .9; w[2] *= .9; } } else b.rest = 0; const R = (b.g ? .5 : .35) * (W.length > this.maxAwake * .7 ? .3 : 1); if (b.rest > R * Math.sqrt(this.unit / 4) + .2 || Math.abs(b.x[0]) > this.half * 1.25 || Math.abs(b.x[1]) > this.half * 1.25) { b.still = true; b.v.fill(0); b.w.fill(0); b.box(); this.binAdd(b); this.moveEnd(b); continue; } W[k++] = b; } W.length = k;
    const every = Math.max(1, Math.round(.05 * Math.sqrt(this.unit / 4) / h)); if (this.n % every === 0) for (const b of this.fixedList ||= this.bodies.filter(b => b.fixed)) if (b.load && b.used) this.settle(b, every * h); this.mendAll(); this.rocking(h); this.rubble(h);
  }
  mendAll() { const D = this.dirty; for (let i = 0; i < D.length; i++) { D[i].dirty = false; this.mend(D[i]); } D.length = 0; }
  moveEnd(b) { (this.ended ||= []).push(b.id); }
  mend(b) {
    if (!b.used) return; b.list = b.list.filter(c => this.cAl[c] && this.cBody[c] === b.id); if (!b.list.length) { this.kill(b); const i = this.awake.indexOf(b); if (i >= 0) this.awake.splice(i, 1); return; } b.pts = null;
    if (b.fixed) { b.load = true; b.calm = 0; return; } const l = b.list, mark = this.mk ||= new Uint8Array(this.nCells); for (const c of l) mark[c] = 1; const st = [l[0]]; mark[l[0]] = 0; let n = 1; const { nx, ny, nz, g } = b; while (st.length) { const c = st.pop(), i = this.cI[c * 3] - b.i0, j = this.cI[c * 3 + 1] - b.j0, k = this.cI[c * 3 + 2] - b.k0, at = i + nx * (j + ny * k), t = z => { const e = g[z]; if (e >= 0 && mark[e]) { mark[e] = 0; n++; st.push(e); } }; if (i > 0) t(at - 1); if (i < nx - 1) t(at + 1); if (j > 0) t(at - nx); if (j < ny - 1) t(at + nx); if (k > 0) t(at - nx * ny); if (k < nz - 1) t(at + nx * ny); }
    if (n < l.length) { const rest = l.filter(c => mark[c]); for (const c of l) mark[c] = 0; this.split(b, rest); if (!b.list.length) return; } else for (const c of l) mark[c] = 0;
    const o = [...b.x], c0 = [...b.cl]; this.shape(b); const R = b.R, d = [b.cl[0] - c0[0], b.cl[1] - c0[1], b.cl[2] - c0[2]], r = [0, 1, 2].map(i => R[i * 3] * d[0] + R[i * 3 + 1] * d[1] + R[i * 3 + 2] * d[2]), w = b.w; for (let i = 0; i < 3; i++) b.x[i] = o[i] + r[i]; b.v[0] += w[1] * r[2] - w[2] * r[1]; b.v[1] += w[2] * r[0] - w[0] * r[2]; b.v[2] += w[0] * r[1] - w[1] * r[0]; b.rot(); b.iner(); if (b.still) { this.binDel(b); b.box(); this.binAdd(b); this.wake(b); }
  }
  // ---------- loose rubble ----------
  pool(n) { this.rn = n; const f = k => new Float32Array(n * k); this.rP = f(3); this.rV = f(3); this.rQ = f(4); this.rW = f(3); this.rH = f(3); this.rR = f(1); this.rT = f(1); this.rK = new Uint8Array(n); this.rS = new Uint8Array(n); this.rI = f(5); this.ri = 0; this.rNew = []; this.live = 0; }
  // state 0 empty, 1 moving, 2 lying still. Runs out of room: the oldest that lie still go first.
  rub(kind, x, y, z, vx, vy, vz, hx, hy, hz, q, spin, c = -1, u = 0, v = 0, su = 1) {
    let i = this.ri; for (let k = 0; k < 40 && this.rS[i]; k++) i = (i + 1) % this.rn; if (this.rS[i]) { i = this.ri; for (let k = 0; k < 60 && this.rS[i] === 1; k++) i = (i + 1) % this.rn; } this.ri = (i + 1) % this.rn; const p = i * 3, o = i * 4; this.rP[p] = x; this.rP[p + 1] = y; this.rP[p + 2] = z; this.rV[p] = vx; this.rV[p + 1] = vy; this.rV[p + 2] = vz; this.rH[p] = hx; this.rH[p + 1] = hy; this.rH[p + 2] = hz; for (let k = 0; k < 4; k++) this.rQ[o + k] = q[k]; for (let k = 0; k < 3; k++) this.rW[p + k] = (this.rnd() - .5) * 2 * spin; this.rR[i] = Math.sqrt(hx * hx + hy * hy + hz * hz); this.rT[i] = 0; this.rK[i] = kind; this.rS[i] = 1; this.rI.set([c, u, v, su, this.rnd()], i * 5); this.rNew.push(i);
  }
  pile(x, y, v) { const g = this.gs, n = this.gn, i = Math.floor((x + this.half) / g), j = Math.floor((y + this.half) / g); if (i < 1 || j < 1 || i >= n - 1 || j >= n - 1) return; const H = this.H; let a = j * n + i, d = v / (g * g); for (let q = 0; q < 6; q++) { let lo = a; for (const e of [a - 1, a + 1, a - n, a + n]) if (H[e] < H[lo] - .55 * g) lo = e; if (lo === a) break; a = lo; } H[a] = Math.min(H[a] + d * .6, this.unit * 1.6); for (const e of [a - 1, a + 1, a - n, a + n]) if (e > 0 && e < H.length) H[e] = Math.min(H[e] + d * .1, this.unit * 1.6); if (H[a] > this.hmax) this.hmax = H[a]; this.hd2 = true; }
  // driving over a pile spreads it and knocks it loose again
  plough() { const b = this.T, g = this.gs, n = this.gn, r = b.r * .75, H = this.H; if (b.air > b.r * .5) return; const i0 = Math.max(1, Math.floor((b.x[0] - r + this.half) / g)), i1 = Math.min(n - 2, Math.floor((b.x[0] + r + this.half) / g)), j0 = Math.max(1, Math.floor((b.x[1] - r + this.half) / g)), j1 = Math.min(n - 2, Math.floor((b.x[1] + r + this.half) / g)); const k = 1 - Math.min(.9, 5 * this.h * (1 + Math.hypot(b.v[0], b.v[1]) / b.r)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const a = j * n + i; if (H[a] > .02 * g) { H[a] *= k; this.hd2 = true; } } }
  rubble(h) {
    const P = this.rP, V = this.rV, Q = this.rQ, O = this.rW, H = this.rH, S = this.rS, T = this.T, r2 = (T.r * 1.02) ** 2, un = Math.sqrt(this.unit), drag = .012 / un, top = this.hmax; let live = 0;
    for (let i = 0; i < this.rn; i++) {
      const s = S[i]; if (!s) continue; const p = i * 3; let x = P[p], y = P[p + 1], z = P[p + 2]; const dx = x - T.x[0], dy = y - T.x[1], d2 = dx * dx + dy * dy, r = this.rR[i], hx = H[p], hy = H[p + 1], hz = H[p + 2], thin = Math.min(hy, hz);
      if (d2 < r2) { const a = T.a, dz = z - T.x[2], zz = dx * a[0] + dy * a[1] + dz * a[2] + T.zc; if (zz > T.zl - thin * 1.5 && zz < T.zb + thin * 1.5) { const qx = dx - a[0] * (zz - T.zc), qy = dy - a[1] * (zz - T.zc), l = Math.sqrt(qx * qx + qy * qy) + 1e-6; if (l > T.r * .55) { const w = T.sp * l, nx = qx / l, ny = qy / l; V[p] = T.v[0] - ny * w * .34 + nx * w * .14; V[p + 1] = T.v[1] + nx * w * .34 + ny * w * .14; V[p + 2] = Math.abs(w) * .08 * this.rnd() + 1.2 * un; for (let k = 0; k < 3; k++) O[p + k] = (this.rnd() - .5) * 9 / un; const k = T.r * 1.03; P[p] = T.x[0] + nx * k; P[p + 1] = T.x[1] + ny * k; S[i] = 1; this.rT[i] = 0; this.spinE(-.5 * 2000 * Math.min(8 * hx * hy * hz, .6 * this.unit ** 3 * .02) * w * w * .12); continue; } V[p + 2] = Math.max(V[p + 2], 0); } }
      if (s === 2) { if ((i + this.n) % 97 === 0 && z + thin < this.ground(x, y) - .12 * this.unit) { S[i] = 0; this.rNew.push(i); } continue; } live++; const sp = Math.sqrt(V[p] * V[p] + V[p + 1] * V[p + 1] + V[p + 2] * V[p + 2]), k = 1 - Math.min(.5, drag * h * sp / (thin + .03)); V[p] *= k; V[p + 1] *= k; V[p + 2] = V[p + 2] * k - G * h; x += V[p] * h; y += V[p + 1] * h; z += V[p + 2] * h;
      // turn it
      const o = i * 4, wx = O[p] * h * .5, wy = O[p + 1] * h * .5, wz = O[p + 2] * h * .5; let q0 = Q[o], q1 = Q[o + 1], q2 = Q[o + 2], q3 = Q[o + 3]; const a0 = q0 - wx * q1 - wy * q2 - wz * q3, a1 = q1 + wx * q0 + wy * q3 - wz * q2, a2 = q2 + wy * q0 + wz * q1 - wx * q3, a3 = q3 + wz * q0 + wx * q2 - wy * q1, n = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2 + a3 * a3); q0 = Q[o] = a0 * n; q1 = Q[o + 1] = a1 * n; q2 = Q[o + 2] = a2 * n; q3 = Q[o + 3] = a3 * n;
      // each corner that is in the ground pushes back: sharp, dull, with friction, so slabs slap down flat and sticks roll
      let hit = 0; if (z - r < top + .001) {
        const R0 = 1 - 2 * (q2 * q2 + q3 * q3), R1 = 2 * (q1 * q2 - q0 * q3), R2 = 2 * (q1 * q3 + q0 * q2), R3 = 2 * (q1 * q2 + q0 * q3), R4 = 1 - 2 * (q1 * q1 + q3 * q3), R5 = 2 * (q2 * q3 - q0 * q1), R6 = 2 * (q1 * q3 - q0 * q2), R7 = 2 * (q2 * q3 + q0 * q1), R8 = 1 - 2 * (q1 * q1 + q2 * q2), ix = 3 / (hy * hy + hz * hz), iy = 3 / (hx * hx + hz * hz), iz = 3 / (hx * hx + hy * hy); let up = 0;
        for (let c = 0; c < 8; c++) { const lx = c & 1 ? hx : -hx, ly = c & 2 ? hy : -hy, lz = c & 4 ? hz : -hz, cz = R6 * lx + R7 * ly + R8 * lz; if (z + cz > top) continue; const cx = R0 * lx + R1 * ly + R2 * lz, cy = R3 * lx + R4 * ly + R5 * lz, g = this.ground(x + cx, y + cy), d = g - z - cz; if (d <= 0) continue; hit++; if (d > up) up = d;
          const ux = V[p] + O[p + 1] * cz - O[p + 2] * cy, uy = V[p + 1] + O[p + 2] * cx - O[p] * cz, uz = V[p + 2] + O[p] * cy - O[p + 1] * cx; const J = (jx, jy, jz) => { V[p] += jx; V[p + 1] += jy; V[p + 2] += jz; const tx = cy * jz - cz * jy, ty = cz * jx - cx * jz, tz = cx * jy - cy * jx, a = (R0 * tx + R3 * ty + R6 * tz) * ix, b = (R1 * tx + R4 * ty + R7 * tz) * iy, e = (R2 * tx + R5 * ty + R8 * tz) * iz; O[p] += R0 * a + R1 * b + R2 * e; O[p + 1] += R3 * a + R4 * b + R5 * e; O[p + 2] += R6 * a + R7 * b + R8 * e; };
          if (uz < 0) { const ax = R0 * cy - R3 * cx, bx = R1 * cy - R4 * cx, ex = R2 * cy - R5 * cx, m = 1 / (1 + ax * ax * ix + bx * bx * iy + ex * ex * iz), j = -uz * m * (uz < -2 * un ? 1.18 : 1); const ut = Math.sqrt(ux * ux + uy * uy) + 1e-9, f = Math.min(.62 * j, ut * m * .8) / ut; J(-ux * f, -uy * f, j); } }
        if (hit) { z += Math.min(up, .25 * un * h * 60) * .4; const e = Math.max(0, 1 - 3.4 * h / un); O[p] *= e; O[p + 1] *= e; O[p + 2] *= e; V[p] *= 1 - 1.2 * h / un; V[p + 1] *= 1 - 1.2 * h / un; }
        const w2 = O[p] * O[p] + O[p + 1] * O[p + 1] + O[p + 2] * O[p + 2], v2 = V[p] * V[p] + V[p + 1] * V[p + 1] + V[p + 2] * V[p + 2]; if (hit && v2 < .2 * this.unit * .25 && w2 * r * r < .3 * this.unit * .25) { this.rT[i] += h; if (this.rT[i] > .28 * un * .5) { S[i] = 2; V[p] = V[p + 1] = V[p + 2] = O[p] = O[p + 1] = O[p + 2] = 0; const b4 = this.ground(x, y); this.pile(x, y, 8 * hx * hy * hz * .85); z += (this.ground(x, y) - b4) * .8; } } else this.rT[i] = Math.max(0, this.rT[i] - h * .5); }
      // walls still standing stop it
      if (!hit && (i + this.n) % 2 === 0 && (Math.abs(V[p]) + Math.abs(V[p + 1]) > 1 * un)) { const b = this.wallAt(x, y, z); if (b) { const n = this.hn, vn = V[p] * n[0] + V[p + 1] * n[1] + V[p + 2] * n[2]; if (vn < 0) { V[p] -= 1.25 * vn * n[0]; V[p + 1] -= 1.25 * vn * n[1]; V[p + 2] -= 1.25 * vn * n[2]; } x += n[0] * Math.min(this.hd, thin); y += n[1] * Math.min(this.hd, thin); z += n[2] * Math.min(this.hd, thin); } }
      if (Math.abs(x) > this.half * 1.3 || Math.abs(y) > this.half * 1.3) { S[i] = 0; this.rNew.push(i); }
      P[p] = x; P[p + 1] = y; P[p + 2] = z;
    }
    this.live = live;
  }
  wallAt(x, y, z) { const s = this.bs, n = this.bn, h = n / 2, i = Math.floor(x / s + h), j = Math.floor(y / s + h); if (i < 0 || j < 0 || i >= n || j >= n) return null; for (const b of this.bin[j * n + i]) if (b.g && x > b.lo[0] && x < b.hi[0] && y > b.lo[1] && y < b.hi[1] && z > b.lo[2] && z < b.hi[2] && this.inside(b, x, y, z) >= 0) return b; return null; }
}
