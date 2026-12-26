// Rigid-body engine for spinning tops. Runs in the page, in a Worker and in Node.
//
// * Fixed 1/24000 s step, so a 0.3 ms metal-on-metal hit is resolved over ~8 steps instead of being faked
//   as an instantaneous impulse, and the contact force can be played straight through the speakers.
// * Kick-drift splitting. The drift uses the exact torque-free motion of a symmetric top
//   (precess about L at |L|/It, spin about the axis at L.a(1/Ia-1/It)), so gyroscopics have no integration error.
// * Tip friction couples sliding and drilling (Contensou / Zhuravlev, first-order Pade).
//   That is what makes a fast top skate and a flat tip drive itself round the bowl.
import * as dm from './dmath.js';
import { N, TIPS, fragment } from './parts.js';
import { solveModes } from './modes.js';
export const RATE = 24000, DT = 1 / RATE;
const TAU = Math.PI * 2, K8 = 8 / (3 * Math.PI);
const AIR_NU = 1.5e-5;

// state layout
const X = 0, V = 3, L = 6, Q = 9, E1 = 13, E2 = 16, A = 19, W = 22, F = 25, T = 28;
const fl = new Float64Array(3), rh = new Float64Array(4), rq = new Float64Array(4), ci = new Int32Array(2), c = new Float64Array(16);

function atan2f(y, x) {
  const ax = Math.abs(x), ay = Math.abs(y), mx = ax > ay ? ax : ay; if (mx === 0) return 0;
  const a = (ax < ay ? ax : ay) / mx, s = a * a;
  let r = ((-0.0464964749 * s + 0.15931422) * s - 0.327622764) * s * a + a;
  if (ay > ax) r = 1.57079637 - r; if (x < 0) r = Math.PI - r; return y < 0 ? -r : r;
}
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function frame(s) {
  const w = s[Q], x = s[Q + 1], y = s[Q + 2], z = s[Q + 3];
  s[E1] = 1 - 2 * (y * y + z * z); s[E1 + 1] = 2 * (x * y + w * z); s[E1 + 2] = 2 * (x * z - w * y);
  s[E2] = 2 * (x * y - w * z); s[E2 + 1] = 1 - 2 * (x * x + z * z); s[E2 + 2] = 2 * (y * z + w * x);
  s[A] = 2 * (x * z + w * y); s[A + 1] = 2 * (y * z - w * x); s[A + 2] = 1 - 2 * (x * x + y * y);
}
function omega(b) {
  if (b.d3) return omega3(b);
  const s = b.s, k = (s[L] * s[A] + s[L + 1] * s[A + 1] + s[L + 2] * s[A + 2]) * (b.iIa - b.iIt), i = b.iIt;
  s[W] = s[L] * i + s[A] * k; s[W + 1] = s[L + 1] * i + s[A + 1] * k; s[W + 2] = s[L + 2] * i + s[A + 2] * k;
}
function omega3(b) {                                      // two-lobed blades: Ix != Iy
  const s = b.s, k = (s[L] * s[A] + s[L + 1] * s[A + 1] + s[L + 2] * s[A + 2]) * (b.iIa - b.iIt), i = b.iIt; dRot(b);
  for (let j = 0; j < 3; j++) s[W + j] = s[L + j] * i + s[A + j] * k + c[8 + j];
}
function dRot(b) {                                        // extra angular velocity from the unequal transverse axes -> c[8..10]
  const s = b.s, C = b.cp, S = b.sp;
  const x = C * s[E1] + S * s[E2], y = C * s[E1 + 1] + S * s[E2 + 1], z = C * s[E1 + 2] + S * s[E2 + 2], u = C * s[E2] - S * s[E1], v = C * s[E2 + 1] - S * s[E1 + 1], w = C * s[E2 + 2] - S * s[E1 + 2];
  const p = b.d3 * (s[L] * x + s[L + 1] * y + s[L + 2] * z), q = -b.d3 * (s[L] * u + s[L + 1] * v + s[L + 2] * w);
  c[8] = p * x + q * u; c[9] = p * y + q * v; c[10] = p * z + q * w;
}
// Half step of the unequal-inertia part, as two exact rotations about the principal axes; order reversed on the second half.
function triax(b, dt, rev) { turn(b, rev ? 1 : 0, dt); turn(b, rev ? 0 : 1, dt); }
function turn(b, k, dt) {
  const s = b.s; frame(s); const C = k ? -b.sp : b.cp, S = k ? b.cp : b.sp, x = C * s[E1] + S * s[E2], y = C * s[E1 + 1] + S * s[E2 + 1], z = C * s[E1 + 2] + S * s[E2 + 2];
  const h = 0.25 * dt * (k ? -b.d3 : b.d3) * (s[L] * x + s[L + 1] * y + s[L + 2] * z), n = 1 / Math.sqrt(1 + h * h), g = h * n;
  qmul(s, n, g * x, g * y, g * z, s[Q], s[Q + 1], s[Q + 2], s[Q + 3]);
}
function qmul(o, aw, ax, ay, az, bw, bx, by, bz) {
  o[Q] = aw * bw - ax * bx - ay * by - az * bz; o[Q + 1] = aw * bx + ax * bw + ay * bz - az * by;
  o[Q + 2] = aw * by - ax * bz + ay * bw + az * bx; o[Q + 3] = aw * bz + ax * by - ay * bx + az * bw;
}

export function makeBody(def0, id) {
  const def = { ...def0 };                                 // own copy: chips and cracks change mass and balance
  // dI = half the difference of the in-plane second moments; principal axis 1 has the smaller inertia
  const dI = def.dI || 0, i1 = 1 / (def.It - dI), i2 = 1 / (def.It + dI), as = dI > 0.004 * def.It;
  const b = {
    d3: as ? (i1 - i2) / 2 : 0, cp: dm.cos(def.psi || 0), sp: dm.sin(def.psi || 0),
    def, id, s: new Float64Array(31), iIa: 1 / def.Ia, iIt: as ? (i1 + i2) / 2 : 1 / def.It, im: 1 / def.m,
    alive: true, active: true, owner: id, lockPhi: 0, slip: 0, clicks: 0, bladeT: 0, downT: 0, spin: 0, tilt: 0, grounded: 0, onRail: 0, railT: 0,
    c: def.c && { ...def.c, R: def.c.R.slice(), nx: def.c.nx.slice(), ny: def.c.ny.slice() }, hard: new Float32Array(N), dent: 0, dentMax: 0, Rm: def.Rm, burr: 0, chipM: 0, chips: 0, tw: 0, tww: 0, tipV: 0, warm: 0, cr: null, shed: [], snaps: 0, trM: 0,
    loss: new Float64Array(4),               // joules lost to: floor, air, hits, walls
    dealt: 0, hits: 0, peakHit: 0, fin: null, finT: 0, tipP: new Float64Array(4), aud: 0, ro: new Float64Array(4), coreT: 0,
  };
  b.slab = [b, ...(def.slabs || []).map(q => ({ s: b.s, def: { ...q }, c: q.c, Rm: q.c.max + 1e-5, low: q.part !== 'trim', kind: q.part }))]; return b;
}

// Metal rubbing plastic fast softens its surface, so friction falls with speed towards 0.14 and no lower (Rabinowicz, Suh and Carignan 1978).
// The 5 m/s at which half the drop has happened is an estimate.
// ---- blades that bend ----
// The lowest vibration shapes of the actual blade (24 beam slices) take part in every hit. Each mode is an oscillator with unit mass:
// the contact force pushes it, its motion moves the rim at the contact, and whatever is still ringing when the blades part is energy the bounce has lost.
const NM = 24, ga = new Float64Array(6), gb = new Float64Array(6), RING = { lead: 0.03, gold: 0.006, copper: 0.0035, magnesium: 0.004, zinc: 0.002 };
function flexSet(d) {
  const M = solveModes(d.spec.blade, d.spec.spin, null, 12, NM).filter(m => m.f < 26000).slice(0, 10), n = M.length; if (!n) return null; const o = { n, on: 0, w: new Float64Array(n), z: (RING[d.spec.blade.metal] || 0.0015) + 0.0007, S: new Float64Array(n * NM * 3), q: new Float64Array(n), v: new Float64Array(n), f: new Float64Array(n), i: 0, t: 0, dt: 0, C: new Float64Array(n * 3) };
  M.forEach((m, k) => { o.w[k] = TAU * m.f; for (let i = 0; i < NM; i++) { o.S[(k * NM + i) * 3] = m.rad[i]; o.S[(k * NM + i) * 3 + 1] = m.tan[i]; o.S[(k * NM + i) * 3 + 2] = m.ax[i]; } }); return o;
}
function flexAt(b, ci, g) {                                 // rim displacement and velocity at contour sample ci, in world axes
  const m = b.md, s = b.s, x = ci / N * NM, i = Math.floor(x), u = x - i, a = i % NM, e = (i + 1) % NM; m.a = a; m.e = e; m.u = u; m.c = b.c.cs[ci]; m.k = b.c.si[ci]; let r = 0, t = 0, z = 0, vr = 0, vt = 0, vz = 0;
  if (m.on) for (let k = 0; k < m.n; k++) { const p = (k * NM + a) * 3, q = (k * NM + e) * 3, S = m.S, R = S[p] * (1 - u) + S[q] * u, T = S[p + 1] * (1 - u) + S[q + 1] * u, Z = S[p + 2] * (1 - u) + S[q + 2] * u; r += R * m.q[k]; t += T * m.q[k]; z += Z * m.q[k]; vr += R * m.v[k]; vt += T * m.v[k]; vz += Z * m.v[k]; }
  const x1 = r * m.c - t * m.k, y1 = r * m.k + t * m.c, x2 = vr * m.c - vt * m.k, y2 = vr * m.k + vt * m.c; for (let k = 0; k < 3; k++) { g[k] = x1 * s[E1 + k] + y1 * s[E2 + k] + z * s[A + k]; g[3 + k] = x2 * s[E1 + k] + y2 * s[E2 + k] + vz * s[A + k]; }
}
function flexPush(b, fx, fy, fz) {
  const m = b.md, s = b.s, x = fx * s[E1] + fy * s[E1 + 1] + fz * s[E1 + 2], y = fx * s[E2] + fy * s[E2 + 1] + fz * s[E2 + 2], z = fx * s[A] + fy * s[A + 1] + fz * s[A + 2], r = x * m.c + y * m.k, t = y * m.c - x * m.k, u = m.u, S = m.S; m.on = 1;
  for (let k = 0; k < m.n; k++) { const p = (k * NM + m.a) * 3, q = (k * NM + m.e) * 3; m.f[k] += r * (S[p] * (1 - u) + S[q] * u) + t * (S[p + 1] * (1 - u) + S[q + 1] * u) + z * (S[p + 2] * (1 - u) + S[q + 2] * u); }
}
function flexStep(m, dt) {                                  // kick, then exact damped rotation, so any step size is stable
  if (m.dt !== dt) { m.dt = dt; for (let k = 0; k < m.n; k++) { const a = m.w[k] * dt, e = dm.exp(-m.z * a); m.C[k * 3] = dm.cos(a) * e; m.C[k * 3 + 1] = dm.sin(a) * e; } } let E = 0;
  for (let k = 0; k < m.n; k++) { const w = m.w[k], c = m.C[k * 3], s = m.C[k * 3 + 1], v = m.v[k] + m.f[k] * dt, q = m.q[k]; m.q[k] = c * q + s * v / w; m.v[k] = c * v - s * w * q; m.f[k] = 0; E += m.v[k] * m.v[k] + w * w * m.q[k] * m.q[k]; } m.E = E / 2; if (E < 1e-10) { m.on = 0; m.q.fill(0); m.v.fill(0); m.E = 0; }
}
// ---- parts that are not glued together ----
// The blade, the core under it, the tip in the core and the plastic on top are separate pieces with a few tenths of a millimetre of clearance.
// A hit shoves the blade; everything else is left behind for an instant, then clatters back and forth across its gap until friction and the spin settle it.
// Joint 0 (core in blade) has five freedoms: sideways, up and down, and rocking. It acts back on the hit, because a blade gives way before its core follows.
// Joints 1 (tip in core) and 2 (plastic on blade) ride along. Clearances, bounce and stiffness are typical of moulded toys, not measured.
export const LOOSE = { side: 0.16e-3, up: 0.20e-3, tip: 0.12e-3, trim: 0.14e-3 };
function jointSet(d, k) {
  if (!d.pieces || !(k > 0)) return null; const [p, q] = d.pieces, mb = p.m, mc = q.m, mt = (d.spec ? TIPS[d.spec.tip].m : 2.2) * 1e-3, tr = d.trimM || 0, L = 0.0085, mu = mb * mc / (mb + mc), Im = p.It * q.It / (p.It + q.It);
  return { k, mb, mc, mt, tr, L, mu, Im, fb: mc / (mb + mc), ft: q.It / (p.It + q.It), wk: (p.Ia - p.It) / p.It, zb: p.zc - d.zc, zq: q.zc - d.zc, K0: 3.2e6, K1: 1.7e6, K2: 1.3e6, x: new Float64Array(5), v: new Float64Array(5), y: new Float64Array(3), u: new Float64Array(3), w: new Float64Array(3), o: new Float64Array(3), fB: new Float64Array(5), fC: new Float64Array(5), A: 0, B: 0, E: 0, hit: 0 };
}
// force on the blade (part 0) or on the core (part 1), turned into the top's own axes
function jointPush(b, part, px, py, pz, fx, fy, fz) {
  const j = b.jt, s = b.s, f = part ? j.fC : j.fB, X1 = fx * s[E1] + fy * s[E1 + 1] + fz * s[E1 + 2], Y1 = fx * s[E2] + fy * s[E2 + 1] + fz * s[E2 + 2], Z1 = fx * s[A] + fy * s[A + 1] + fz * s[A + 2];
  const dx = px - s[X], dy = py - s[X + 1], dz = pz - s[X + 2], x = dx * s[E1] + dy * s[E1 + 1] + dz * s[E1 + 2], y = dx * s[E2] + dy * s[E2 + 1] + dz * s[E2 + 2], z = dx * s[A] + dy * s[A + 1] + dz * s[A + 2] - (part ? j.zq : j.zb);
  f[0] += X1; f[1] += Y1; f[2] += Z1; f[3] += y * Z1 - z * Y1; f[4] += z * X1 - x * Z1;
}
function jointAt(b, px, py, pz, g) {                          // how far, and how fast, the blade has moved ahead of the top as a whole, at a point on its rim
  const j = b.jt, s = b.s, dx = px - s[X], dy = py - s[X + 1], dz = pz - s[X + 2], x = dx * s[E1] + dy * s[E1 + 1] + dz * s[E1 + 2], y = dx * s[E2] + dy * s[E2 + 1] + dz * s[E2 + 2], q = j.x, v = j.v, m = -j.fb, t = -j.ft;
  const a = m * q[0], c1 = m * q[1], e = m * q[2] + t * (q[3] * y - q[4] * x), a2 = m * v[0], c2 = m * v[1], e2 = m * v[2] + t * (v[3] * y - v[4] * x); for (let k = 0; k < 3; k++) { g[k] += a * s[E1 + k] + c1 * s[E2 + k] + e * s[A + k]; g[3 + k] += a2 * s[E1 + k] + c2 * s[E2 + k] + e2 * s[A + k]; }
}
const jf = new Float64Array(3);
// a small piece (state x, v) in a cup `gap` wide and `gap` high: pushed by a, held by a stiff wall that gives back part of the speed
function cup(x, v, ax, ay, az, W, gap, K, m, zt, mu, h, pre) {
  const q = Math.sqrt(x[0] * x[0] + x[1] * x[1]) + 1e-12, nx = x[0] / q, ny = x[1] / q, vr = v[0] * nx + v[1] * ny, vt = v[1] * nx - v[0] * ny, c0 = 2 * zt * Math.sqrt(K * m); let f = 0, ft = 0, fz = 0;
  if (q > gap) { f = K * (q - gap) + c0 * vr; if (f < 0) f = 0; ft = Math.min(mu * f, 0.3 * m * Math.abs(vt) / h) * (vt > 0 ? 1 : -1); } if (x[2] > gap) fz = Math.max(0, K * (x[2] - gap) + c0 * v[2]); else if (x[2] < 0) fz = Math.min(0, K * x[2] + c0 * v[2]);
  jf[0] = -f * nx + ft * ny; jf[1] = -f * ny - ft * nx; jf[2] = -fz;
  v[0] += (ax + jf[0] / m + W * W * x[0] + 2 * W * v[1]) * h; v[1] += (ay + jf[1] / m + W * W * x[1] - 2 * W * v[0]) * h; v[2] += (az + jf[2] / m - pre / m) * h; for (let k = 0; k < 3; k++) x[k] += v[k] * h; return f + Math.abs(fz);
}
function jointStep(b, dt) {
  const j = b.jt, W = b.spin, n = dt > 2e-5 ? 6 : 1, h = dt / n, x = j.x, v = j.v, B = j.fB, C = j.fC, gs = LOOSE.side * j.k, gu = LOOSE.up * j.k, c0 = 2 * j.z * Math.sqrt(j.K0 * j.mu); let sa = 0, sb = 0;
  const a0 = C[0] / j.mc - B[0] / j.mb, a1 = C[1] / j.mc - B[1] / j.mb, a2 = C[2] / j.mc - B[2] / j.mb, It = b.def.pieces[0].It, Iq = b.def.pieces[1].It, a3 = C[3] / Iq - B[3] / It, a4 = C[4] / Iq - B[4] / It;
  for (let k = 0; k < n; k++) {
    const q = Math.sqrt(x[0] * x[0] + x[1] * x[1]) + 1e-12, nx = x[0] / q, ny = x[1] / q, vr = v[0] * nx + v[1] * ny, vt = v[1] * nx - v[0] * ny; let f = 0, ft = 0;
    if (q > gs) { f = j.K0 * (q - gs) + c0 * vr; if (f < 0) f = 0; ft = Math.min(j.fr * f, 0.3 * j.mu * Math.abs(vt) / h) * (vt > 0 ? 1 : -1); }
    // rocking: the seat is a ring of radius L with a floor and a ceiling; whichever side reaches first carries the load
    const th = Math.sqrt(x[3] * x[3] + x[4] * x[4]) + 1e-12, px = x[3] / th, py = x[4] / th, vh = v[3] * px + v[4] * py, up = x[2] + th * j.L - gu, dn = th * j.L - x[2]; let f1 = 0, f2 = 0;
    if (up > 0) f1 = Math.max(0, 0.6 * (j.K0 * up + c0 * (v[2] + vh * j.L))); if (dn > 0) f2 = Math.max(0, 0.6 * (j.K0 * dn + c0 * (vh * j.L - v[2])));
    const fx = -f * nx + ft * ny, fy = -f * ny - ft * nx, fz = f2 - f1, M = -(f1 + f2) * j.L; sa += f + f1 + f2;
    // rubbing round the seat stops the core whirling in it; without this a wobble at the spin rate builds up for ever
    const vg = v[4] * px - v[3] * py, Mt = -Math.min(j.fr * (f1 + f2) * j.L, 0.3 * j.Im * Math.abs(vg) / h) * (vg > 0 ? 1 : -1), gy = W * (1 - j.wk), v3 = v[3];
    v[0] += (a0 + fx / j.mu + W * W * x[0] + 2 * W * v[1]) * h; v[1] += (a1 + fy / j.mu + W * W * x[1] - 2 * W * v[0]) * h; v[2] += (a2 + (fz + j.pre) / j.mu) * h;      // pre: the lock's spring holds the core up against the blade
    v[3] += (a3 + (M * px - Mt * py) / j.Im - W * W * j.wk * x[3] + gy * v[4]) * h; v[4] += (a4 + (M * py + Mt * px) / j.Im - W * W * j.wk * x[4] - gy * v3) * h; for (let i = 0; i < 5; i++) x[i] += v[i] * h;
    // what the tip and the plastic feel: the piece that carries them being jerked about
    const mc = j.mc - j.mt; sb += cup(j.y, j.u, C[0] / j.mt - fx / mc, C[1] / j.mt - fy / mc, C[2] / j.mt - fz / mc, W, LOOSE.tip * j.k, j.K1, j.mt * mc / j.mc, j.z2, j.fr, h, 0);
    if (j.tr) { const mr = j.tr * (j.mb - j.tr) / j.mb; sb += cup(j.w, j.o, -(B[0] - fx) / j.mb, -(B[1] - fy) / j.mb, -(B[2] - fz) / j.mb, W, LOOSE.trim * j.k, j.K2, mr, j.z2, j.fr, h, 0.15); }
  }
  B.fill(0); C.fill(0); j.A += sa / n; j.B += sb / n; const e = Math.min(1, dt / 3e-4), mf = b.mf;      // where the tip has ended up, in the blade's own axes: seat of the core in the blade, of the tip in the core, and what assembly left crooked
  if (mf) { const o = b.ro, c = 1 - j.fb; o[0] += (c * x[0] + j.y[0] + mf[0] - o[0]) * e; o[1] += (c * x[1] + j.y[1] + mf[1] - o[1]) * e; o[2] += ((1 - j.ft) * x[3] + mf[2] - o[2]) * e; o[3] += ((1 - j.ft) * x[4] + mf[3] - o[3]) * e; }
}
const jointE = b => { const j = b.jt, x = j.x, v = j.v, q = Math.max(0, Math.sqrt(x[0] * x[0] + x[1] * x[1]) - LOOSE.side * j.k), t = Math.sqrt(x[3] * x[3] + x[4] * x[4]) * j.L, up = Math.max(0, x[2] + t - LOOSE.up * j.k), dn = Math.max(0, t - x[2]); return 0.5 * (j.mu * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + j.Im * (v[3] * v[3] + v[4] * v[4]) + j.K0 * (q * q + 0.6 * (up * up + dn * dn))); };
export { jointE };
export const hot = (m, v) => m > 0.14 ? 0.14 + (m - 0.14) / (1 + v * 0.2) : m;
const p15 = x => x * Math.sqrt(x);
let UID = 0;
// Assumptions the geometry can't supply. All are exposed in the page so their influence can be tested.
// friction multiplier and patchiness of what is on the floor. Estimates.
export const FILMS = { clean: [1, 0], dusty: [.78, .25], damp: [1.18, .10], oiled: [.32, .22] };
export const FILM_NAMES = { clean: 'Clean', dusty: 'Dusty', damp: 'Humid and tacky', oiled: 'Oily' };
export const MODEL = {
  ks: 3e6,      // N/m, stiffness of one blade on its plastic core
  loss: 0.88,   // restitution of that mounting alone. What the blades lose to ringing is worked out separately (flex)
  play: 1,      // how loosely the parts fit: 0 is glued, 1 is a new toy, 2 to 3 is well used
  flex: 1,      // blades bend and ring under the hit. 0 makes them rigid
  seat: 0.12,   // rad, lean at which a flat tip's load has walked out to its edge. Fitted to filmed attacker speeds
  grip: 1,      // tip friction multiplier
  rail: 1,      // stiffness of the rail teeth, times 60 kN/m
  Ms: 0.8,      // kg, stadium (published weights run 550 to 810 g). 0 bolts it down
  kt: 1.4e-4,   // mm3 per N m, acetal tip on a plastic floor. Published: 1.4e-5 on steel, 1.5e-3 on itself. This is the middle on a log scale
  Ew: 2.3e9,    // Pa, wall panel (polycarbonate). 0 makes the wall rigid apart from kw
  kw: 1e5,      // N/m, wall panel stiffness
  wear: 0.3,    // mm, flat left on a plastic tip by its first landing: sqrt(F / (3 pi sy)) at about 100 N
  rc: 3,        // mm, crown radius where two blades touch
};
// Two blades in contact are springs in series: both mountings, the elastic (Hertz) bodies and the plastically
// yielding asperity. Yielding at mean pressure 2.8*sy over a crown of radius R gives F = 2 pi R (2.8 sy) d, a linear
// spring whose stored energy is never returned. For a fresh surface that predicts e^2 = e_mount^2 * (1 - C_plastic / C_total).
// The engine integrates the actual loading loop: load along the series stiffness, unload along the elastic part only.
// Metal already pressed to a force F0 stays elastic up to F0 (work hardening), so repeat hits on one spot bounce harder.
// Strength at impact speed: Johnson-Cook, sy (1 + C ln(rate)). Contacts run near 10^4 per second, so ln(rate) is about 9.2.
const RATE_LN = 9.2, syd = m => m.sy * (1 + (m.C || 0) * RATE_LN);
export function contactModel(m1, m2, o = MODEL) {
  const Es = 1e9 / ((1 - dm.ip(m1.nu, 2)) / m1.E + (1 - dm.ip(m2.nu, 2)) / m2.E), Rc = o.rc * 1e-3 / 2;
  const y1 = syd(m1), y2 = syd(m2), py = 2.8e6 * Math.min(y1, y2), Cs = 2 / o.ks, Cp = 1 / (2 * Math.PI * Rc * py);
  const Fr = 600, d = dm.pow(Fr / (4 / 3 * Es * Math.sqrt(Rc)), 2 / 3), Ch = Math.min(d, 0.0006) / Fr;   // Hertz, linearised at 600 N
  const kel = 1 / (Cs + Ch), Ct = Cs + Cp + Ch, l2 = (m1.loss || 1) * (m2.loss || 1), el = l2 > 1 ? Math.min(l2, 0.97 / o.loss) : l2, e = Math.max(0.05, o.loss * el * Math.sqrt(1 - Cp / Ct));
  return { k: 1 / Ct, kel, kp: 1 / Cp, zm: zeta(o.loss * el), soft: y1 === y2 ? 0 : y1 < y2 ? 1 : 2, pc: Math.min(py, Es / 10), eff: Math.sqrt(m1.k * m1.rho * m1.cp) + Math.sqrt(m2.k * m2.rho * m2.cp), dT: Math.max(15, Math.min(m1.Tm, m2.Tm) - 293), al: Math.max(m1.k / (m1.rho * m1.cp), m2.k / (m2.rho * m2.cp)), e, Cp, Cs, Ch, py, dent: F => F * Cp };
}
// Damping ratio that yields restitution e for a spring-dashpot that cannot pull (Schwager & Poschel 2007)
export function zeta(e) {
  const f = z => { const w = Math.sqrt(1 - z * z); return dm.exp(-(z / w) * (z < Math.SQRT1_2 ? Math.PI - dm.atan2(2 * z * w, 1 - 2 * z * z) : dm.atan2(2 * z * w, 2 * z * z - 1))); };
  let a = 0, b = 0.995; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) > e) a = m; else b = m; } return (a + b) / 2;
}
const C6 = [1, 0.5, -0.5, -1, -0.5, 0.5], S6 = [0, 0.8660254037844386, 0.8660254037844386, 0, -0.8660254037844386, -0.8660254037844386], mb = new Float64Array(30);
const RP = [262, 118, 2.5e-5, -91, 205, 3.2e-5, 77, -112, 4.5e-5];      // three ripples, 22 to 46 mm long
export class Sim {
  constructor(defs, arena, opt = {}) {
    this.arena = arena; this.g = opt.g ?? 9.81; this.rho = opt.rho ?? 1.2; this.muK = opt.mu ?? 1; this.lockK = opt.lock ?? 1;
    this.spinFloor = opt.floorRpm != null ? opt.floorRpm * TAU / 60 : (arena.floorW || 0);
    this.t = 0; this.n = 0; this.events = []; this.over = null; this.floorAng = 0;
    this.tops = defs.length; this.bodies = defs.map((d, i) => makeBody(d, i)); this.pairs = {};
    this.rand = rng(opt.seed || 1); this.av = new Float64Array(this.tops * 3 + 2);              // sound channels: force on each top, on the walls, on the floor
    this.burstsOn = opt.bursts !== false;
    this.model = { ...MODEL, ...(opt.model || {}) }; this.laws = new Map(); this.fid = opt.fid || 1; this.fine = opt.fine || 2; this.record = !!opt.record; this.airK = opt.air || 1; this.film = FILMS[opt.film] || FILMS.clean; this.pol = new Float32Array(48).fill(opt.polish || 0); this.wallModes(); this.seat2 = this.model.seat * this.model.seat; this.ls = arena.lid ? { z: 0, a: 0, b: 0, vz: 0, va: 0, vb: 0, F: 0, A: 0, B: 0, on: 0, clip: [1, 1, 1, 1], off: false } : null; this.su = [0, 0, 0, 0, 0, 0];      // stadium: position, velocity, anchor of its feet
    const fl0 = opt.flaws ?? 1; this.bodies.forEach((b, i) => this.asBuilt(b, fl0, opt.worn && opt.worn[i])); for (const d of defs) for (const q of [d, ...(d.hub ? [d.hub] : []), ...(d.slabs || []), ...(d.pieces || [])]) q.uid = q.uid || ++UID;
  }
  // No two castings are identical: low-order waviness, uneven density, and pores that later seed cracks. Then any damage kept from earlier battles.
  asBuilt(b, k, w) {
    const d = b.def, C = b.c, n = d.lobes || 1; let h = 7; const sp = d.spec; if (sp) for (const ch of (sp.name || '') + (sp.serial || b.id)) h = (h * 31 + ch.charCodeAt(0)) | 0; const r = rng(h ^ 0x5bd1), g = () => { const u = r() + r() + r() + r() - 2; return u * 1.73; };
    if (k > 0 && d.ringM) {
      for (let q = 1; q <= 5; q++) { const a = 3e-5 * k * g() / q, ph = r() * TAU; for (let i = 0; i < N; i++) C.R[i] += a * dm.cos(q * i * TAU / N + ph); } for (let i = 0; i < N; i++) slope(C, i);
      d.cx += 8e-5 * k * g(); d.cy += 8e-5 * k * g(); b.mf = [7e-5 * k * g(), 7e-5 * k * g(), 0.005 * k * g(), 0.005 * k * g()]; b.ro.set(b.mf);
    }
    this.flK = k; if (w && w.bent) b.ro.set(b.mf = w.bent.slice());
    const a0 = d.met && d.met.ft ? dm.ip(d.met.Kc / (1.12 * d.met.ft), 2) / Math.PI : d.met ? (d.base === d.met && d.met.Tm === 654 ? 1.5e-4 : d.met.Kc < 15 ? 3e-5 : 5e-5) : 5e-5; b.cr = Float64Array.from({ length: n }, () => a0 * dm.exp(0.6 * g()) * Math.max(0.2, k)); b.R0 = C.R.slice(); b.Rm = Math.max(...C.R) + 1e-5;
    if (d.ringM && this.model.flex > 0 && sp) b.md = flexSet(d);
    b.fit = (w && w.fit) || 1; if (d.ringM && sp && this.model.play > 0) { b.jt = jointSet(d, this.model.play * b.fit); if (b.jt) Object.assign(b.jt, { z: zeta(this.model.jointE ?? 0.70), z2: zeta(this.model.jointE ?? 0.76), fr: this.model.jointE === 1 ? 0 : 0.25, pre: this.model.jointE === 1 ? 0 : 1.5 }); }
    if (w) { for (let i = 0; i < N; i++) { C.R[i] += (w.dR[i] || 0) * 1e-6; b.hard[i] = w.hard[i] || 0; } for (let i = 0; i < N; i++) slope(C, i); b.Rm = Math.max(...C.R) + 1e-5; w.cr.forEach((v, i) => { if (i < n) b.cr[i] = v; }); b.tipV = w.tipV || 0; b.lme = w.lme || 0; b.dentMax = w.max || 0; b.snaps = w.snaps || 0; b.chips = w.chips || 0; b.chipM = w.chipM || 0; for (const q of w.shed || []) this.lose(b, ...q, true); }
  }
  wornState(b) { return b.broke ? null : { lme: b.lme || 0, bent: b.mf && b.mf.map(v => +v.toFixed(6)), fit: +Math.min(1.7, (b.fit || 1) + 0.0012 * Math.min(40, b.hits)).toFixed(4), dR: Array.from(b.c.R, (v, i) => Math.round((v - b.R0[i]) * 1e6)), hard: Array.from(b.hard, v => Math.round(v)), cr: Array.from(b.cr), tipV: b.tipV, shed: b.shed, max: b.dentMax, snaps: b.snaps, chips: b.chips, chipM: b.chipM }; }
  // Remove mass dm at polar position (r, th) on the blade: mass, inertia and centre of mass all move, so a damaged top runs out of balance.
  lose(b, dmass, r, th, quiet) {
    const d = b.def, s = b.s, m1 = d.m - dmass, gx = r * dm.cos(th), gy = r * dm.sin(th), zb = (d.zlo + d.zhi) / 2, nx = (d.m * d.cx - dmass * gx) / m1, ny = (d.m * d.cy - dmass * gy) / m1, nz = (d.m * d.zc - dmass * zb) / m1;
    const o = d.m * (d.cx * d.cx + d.cy * d.cy), Ia = d.Ia + o - dmass * r * r - m1 * (nx * nx + ny * ny), It = d.It - dmass * (r * r / 2 + (zb - d.zc) * (zb - d.zc)), dx = nx - d.cx, dy = ny - d.cy, dz = nz - d.zc;
    if (!quiet) { const e = [0, 1, 2].map(i => s[E1 + i] * dx + s[E2 + i] * dy + s[A + i] * dz), w = [s[W], s[W + 1], s[W + 2]]; for (let i = 0; i < 3; i++) { s[X + i] += e[i]; } s[V] += w[1] * e[2] - w[2] * e[1]; s[V + 1] += w[2] * e[0] - w[0] * e[2]; s[V + 2] += w[0] * e[1] - w[1] * e[0]; const wa = w[0] * s[A] + w[1] * s[A + 1] + w[2] * s[A + 2]; for (let i = 0; i < 3; i++) s[L + i] = It * w[i] + (Ia - It) * wa * s[A + i]; }
    d.m = m1; d.Ia = Ia; d.It = It; d.cx = nx; d.cy = ny; d.zc = nz; b.im = 1 / m1; b.iIa = 1 / Ia; b.iIt = 1 / It; if (b.d3) { const q = d.dI || 0; b.d3 = (1 / (It - q) - 1 / (It + q)) / 2; b.iIt = (1 / (It - q) + 1 / (It + q)) / 2; } b.shed.push([dmass, r, th]);
  }
  // launch: {rpm, tilt(deg), dir(deg, lean direction), x,y,z, vx,vy,vz}
  launch(i, o) {
    const b = this.bodies[i], s = b.s, th = (o.tilt || 0) * Math.PI / 360, az = (o.dir || 0) * Math.PI / 180, ph = (o.phase || 0) / 2;
    const sw = dm.cos(th), sx = -dm.sin(th) * dm.sin(az), sy = dm.sin(th) * dm.cos(az);
    qmul(s, sw, sx, sy, 0, dm.cos(ph), 0, 0, dm.sin(ph)); frame(s);
    this.arena.floor(o.x, o.y, fl);
    s[X] = o.x; s[X + 1] = o.y; s[X + 2] = fl[0] + b.def.zc + (o.z ?? 0.004);
    s[V] = o.vx || 0; s[V + 1] = o.vy || 0; s[V + 2] = o.vz || 0;
    const h = o.rpm * TAU / 60 * (b.def.spec ? b.def.spec.spin : 1) * b.def.Ia;
    for (let k = 0; k < 3; k++) s[L + k] = s[A + k] * h; omega(b); b.spin = h / b.def.Ia; b.spin0 = Math.abs(b.spin);
  }
  // apply force f (c[0..2]) at world point (px,py,pz); returns power
  law(a, b) { const ks = a.uid * 4096 + b.uid; let M = this.laws.get(ks); if (!M) this.laws.set(ks, M = contactModel(a.mat, b.mat, this.model)); return M; }
  push(b, px, py, pz, fx, fy, fz) {
    const s = b.s, rx = px - s[X], ry = py - s[X + 1], rz = pz - s[X + 2];
    const tx = ry * fz - rz * fy, ty = rz * fx - rx * fz, tz = rx * fy - ry * fx;
    s[F] += fx; s[F + 1] += fy; s[F + 2] += fz; s[T] += tx; s[T + 1] += ty; s[T + 2] += tz;
    c[15] = tx * s[A] + ty * s[A + 1] + tz * s[A + 2];
    return fx * s[V] + fy * s[V + 1] + fz * s[V + 2] + tx * s[W] + ty * s[W + 1] + tz * s[W + 2];
  }
  floorContact(b) {
    const s = b.s, d = b.def, ar = this.arena, up = s[A + 2] < 0 ? -1 : 1;
    const ox = s[X] - s[E1] * d.cx - s[E2] * d.cy, oy = s[X + 1] - s[E1 + 1] * d.cx - s[E2 + 1] * d.cy, oz = s[X + 2] - s[E1 + 2] * d.cx - s[E2 + 2] * d.cy;
    const w2 = this.spinFloor, wear = this.model.wear * 1e-3; let load = 0;
    const nT = d.tipRings.length, nH = d.hull.length, run = b.mf && this.flK > 0;
    const needHull = nT === 0 || s[A + 2] < 0.988 || s[X] * s[X] + s[X + 1] * s[X + 1] > ar.steep2;
    for (let i = 0, n = needHull ? nT + nH : nT; i < n; i++) {
      const g = i < nT ? d.tipRings[i] : d.hull[i - nT], h = g.z - d.zc;
      // the tip and core run on their own axis, a little beside the blade's and a little crooked to it
      let A0 = s[A], A1 = s[A + 1], A2 = s[A + 2], px = ox + A0 * h, py = oy + A1 * h, pz = oz + A2 * h; const low = i <= nT && run;
      if (low) { const o = b.ro, dz = g.z - d.zlo, u = o[0] + o[3] * dz, v = o[1] - o[2] * dz; px += s[E1] * u + s[E2] * v; py += s[E1 + 1] * u + s[E2 + 1] * v; pz += s[E1 + 2] * u + s[E2 + 2] * v; A0 += o[3] * s[E1] - o[2] * s[E2]; A1 += o[3] * s[E1 + 1] - o[2] * s[E2 + 1]; A2 += o[3] * s[E1 + 2] - o[2] * s[E2 + 2]; const q = 1 / Math.sqrt(A0 * A0 + A1 * A1 + A2 * A2); A0 *= q; A1 *= q; A2 *= q; }
      ar.floor(px, py, fl); if (low) this.ripple(px, py, fl);
      const gz = 1 / Math.sqrt(1 + fl[1] * fl[1] + fl[2] * fl[2]); let nx = -fl[1] * gz, ny = -fl[2] * gz, nz = gz;
      const R0 = g.rim ? d.Rm : g.rd, rf = g.rim ? 0 : g.rf;
      if ((pz - fl[0]) * nz > R0 + rf + 0.001) continue;
      const ca = nx * A0 + ny * A1 + nz * A2;
      let ux = -(nx - ca * A0), uy = -(ny - ca * A1), uz = -(nz - ca * A2);
      const sn = Math.sqrt(ux * ux + uy * uy + uz * uz) + 1e-12; ux /= sn; uy /= sn; uz /= sn;
      const f = sn / Math.sqrt(sn * sn + (i < nT ? this.seat2 : 4e-4));          // pressure centre walks to the edge within ~1 degree of tilt
      let R = R0;
      if (g.rim) { let a = atan2f(ux * s[E2] + uy * s[E2 + 1] + uz * s[E2 + 2], ux * s[E1] + uy * s[E1 + 1] + uz * s[E1 + 2]) / TAU * N; if (a < 0) a += N; R = b.c.R[a | 0] || R; }
      px += ux * R * f - nx * rf; py += uy * R * f - ny * rf; pz += uz * R * f - nz * rf;
      if (R0 > 0.003) { ar.floor(px, py, fl); if (low) this.ripple(px, py, fl); const q = 1 / Math.sqrt(1 + fl[1] * fl[1] + fl[2] * fl[2]); nx = -fl[1] * q; ny = -fl[2] * q; nz = q; }
      let dep = (fl[0] - pz) * nz; if (dep <= 0 || dep > 0.012) continue;      // deeper than this means beside the stadium, not on it
      if (dep > 0.003) dep = 0.003;
      const rx = px - s[X], ry = py - s[X + 1], rz = pz - s[X + 2];
      let vx = s[V] + s[W + 1] * rz - s[W + 2] * ry, vy = s[V + 1] + s[W + 2] * rx - s[W] * rz, vz = s[V + 2] + s[W] * ry - s[W + 1] * rx;
      const vn = vx * nx + vy * ny + vz * nz;
      const soft = g.E && g.E < 1e8, k = soft ? 4e4 : 1.2e5;
      let Fn = k * dep - 2 * (soft ? 0.5 : 0.32) * Math.sqrt(k * d.m) * vn; if (Fn <= 0) continue; if (Fn > 900) Fn = 900;
      const an = s[W] * nx + s[W + 1] * ny + s[W + 2] * nz;
      if (g.free) {                                       // bearing: remove axial spin from the slip
        const sp = s[W] * s[A] + s[W + 1] * s[A + 1] + s[W + 2] * s[A + 2];
        vx -= sp * (s[A + 1] * rz - s[A + 2] * ry); vy -= sp * (s[A + 2] * rx - s[A] * rz); vz -= sp * (s[A] * ry - s[A + 1] * rx);
      }
      vx += w2 * py; vy -= w2 * px;                       // turntable floor
      const vd = vx * nx + vy * ny + vz * nz; vx -= vd * nx; vy -= vd * ny; vz -= vd * nz;
      const vt = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const flat = i < nT && !soft ? Math.sqrt(Math.sqrt(wear * wear * wear * wear + 1.273 * rf * b.tipV)) : 0, hz = g.E ? dm.cbrt(0.75 * Fn * (rf + 1e-4) / g.E) + flat : 2e-4, pr = g.rim ? 2e-4 : R0 * (1 - f) + hz;
      const wn = Math.abs(an - w2), mu = (i < nT ? g.mu * this.model.grip : hot(g.mu, vt)) * this.muK * this.floorMu(px, py, i < nT ? Fn * (vt + (g.free ? 0 : 0.67 * pr * wn)) * this.dt : 0);
      if (i < nT) b.tipV += this.model.kt * 1e-9 * Fn * (vt + (g.free ? 0 : 0.67 * pr * wn)) * this.dt;      // Archard wear flattens the tip
      let cf = mu * Fn / (vt + K8 * pr * (g.free ? 0 : wn) + 1.5e-3); const lim = 0.25 / (this.dt * (b.im + (rx * rx + ry * ry + rz * rz) * b.iIt)); if (cf > lim) cf = lim;
      let tx, ty, tz, mz;
      if (g.free) {                                       // friction acts on the tip; only its lever about the CoM reaches the body, no axial part
        const fx = -cf * vx, fy = -cf * vy, fz = -cf * vz;
        this.push(b, px, py, pz, fx, fy, fz); const k2 = c[15];
        s[T] -= k2 * s[A]; s[T + 1] -= k2 * s[A + 1]; s[T + 2] -= k2 * s[A + 2];
        const br = 0.004 * Fn * 0.0015 * (b.spin > 0 ? -1 : 1); s[T] += br * s[A]; s[T + 1] += br * s[A + 1]; s[T + 2] += br * s[A + 2];
        b.loss[0] -= (fx * s[V] + fy * s[V + 1] + fz * s[V + 2] + br * b.spin) * this.dt;
        b.loss[0] -= this.dt * this.push(b, px, py, pz, Fn * nx, Fn * ny, Fn * nz);
      } else {
        b.loss[0] -= this.dt * this.push(b, px, py, pz, -cf * vx, -cf * vy, -cf * vz);
        b.loss[0] -= this.dt * this.push(b, px, py, pz, Fn * nx, Fn * ny, Fn * nz);
        mz = -mu * Fn * 0.6 * pr * (an - w2) / (wn + 2.95 * vt / (pr + 1e-6) + 0.5);
        s[T] += mz * nx; s[T + 1] += mz * ny; s[T + 2] += mz * nz; b.loss[0] -= mz * an * this.dt;
      }
      // rolling resistance, matters only at the very end
      const wa = s[W] * nx + s[W + 1] * ny + s[W + 2] * nz, qx = s[W] - wa * nx, qy = s[W + 1] - wa * ny, qz = s[W + 2] - wa * nz, rr = -Fn * 6e-5 / (Math.sqrt(qx * qx + qy * qy + qz * qz) + 1);
      s[T] += rr * qx; s[T + 1] += rr * qy; s[T + 2] += rr * qz;
      if (b.jt) jointPush(b, i < nT || i === nT ? 1 : 0, px, py, pz, Fn * nx - cf * vx, Fn * ny - cf * vy, Fn * nz - cf * vz);
      load += Fn; this.av[this.tops + 1] += Fn; if (i >= nT) this.av[b.owner] += Fn;
      if (i < nT) { b.tipP[0] = px; b.tipP[1] = py; b.tipP[2] = pz; b.tipP[3] = vt; }
      else if (vt > 0.8 && Fn > 0.6) { b.scr = (b.scr || 0) + Fn * vt * this.dt; b.sx = px; b.sy = py; b.sz = pz; b.svx = vx; b.svy = vy; }
    }
    b.grounded = load;
    if (ar.rail && d.gear) this.rail(b);
  }
  // A moulded floor is not perfectly true: a few hundredths of a millimetre of sink and warp over a couple of centimetres. Estimated size.
  ripple(x, y, f) { const k = this.flK; for (let i = 0; i < 9; i += 3) { const kx = RP[i], ky = RP[i + 1], a = RP[i + 2] * k, p = kx * x + ky * y + i; f[0] += a * dm.sin(p); const c = a * dm.cos(p); f[1] += c * kx; f[2] += c * ky; } }
  // Friction of the floor at a point: surface film (dust, oil, damp) with patchiness, and polishing where tips have rubbed
  floorMu(x, y, work) {
    const q = this.film, r = Math.min(47, Math.sqrt(x * x + y * y) * 240 | 0), p = this.pol[r] += work; let f = q[0] * (1 - 0.16 * p / (p + 12));
    if (q[1]) f *= 1 + q[1] * dm.sin(x * 83 + 1.3) * dm.sin(y * 71 + 0.4); return f;
  }
  rail(b) {
    const s = b.s, r = this.arena.rail, d = b.def, h = 0.003 - d.zc, px = s[X] + s[A] * h, py = s[X + 1] + s[A + 1] * h, pz = s[X + 2] + s[A + 2] * h;
    if (r.guides.length) { this.arena.floor(px, py, fl); if (pz - fl[0] < r.h + 0.003) { let bd = 0, bx = 0, by = 0, bnx = 0, bny = 0, bk = 0;       // low plain ridges: only the nearest one pushes
      for (const g of r.guides) { const ux = g[2] - g[0], uy = g[3] - g[1]; let t = ((px - g[0]) * ux + (py - g[1]) * uy) / (ux * ux + uy * uy); t = t < 0 ? 0 : t > 1 ? 1 : t; const cx = g[0] + ux * t, cy = g[1] + uy * t, nx = px - cx, ny = py - cy, l = Math.sqrt(nx * nx + ny * ny) + 1e-9, dp = d.gear + 0.001 - l; if (dp > bd && dp < 0.006) { bd = dp; bx = cx; by = cy; bnx = nx / l; bny = ny / l; bk = g[4]; } }
      if (bd > 0) this.solid(b, bx, by, pz, bnx, bny, 0, Math.min(bd, 0.003), 0.1, 0.4, 'g' + b.id + bk); } }
    this.arena.rho(px, py, rh); const g0 = 1 / (rh[3] + 1e-12), ex = rh[1] * g0, ey = rh[2] * g0, dep = d.gear - (r.R - rh[0]) * g0; b.onRail *= 0.9995;
    if (dep <= 0) { b.railArm = true; return; } if (dep > 0.003) b.railArm = false; if (!b.railArm) return;   // tip centre has jumped the rail
    this.arena.floor(px, py, fl); if (pz - fl[0] > r.h + 0.003) return;
    if (r.gap) { const a = dm.atan2(py, px); for (const g of r.gap) { let q = a - g[0]; q -= Math.floor(q / TAU) * TAU; if (q < g[1]) return; } }
    const tx = -ey, ty = ex, qx = px + ex * d.gear, qy = py + ey * d.gear;
    const rx = qx - s[X], ry = qy - s[X + 1], rz = pz - s[X + 2];
    const vx = s[V] + s[W + 1] * rz - s[W + 2] * ry, vy = s[V + 1] + s[W + 2] * rx - s[W] * rz, vn = vx * ex + vy * ey, vt = vx * tx + vy * ty;
    // Teeth: gear and rail are two rows of 0.8 mm teeth every 2.4 mm. Where a tooth meets a gap they sink together, where tooth meets tooth they ride up.
    // The push comes from one stored-energy function of depth and phase, so meshing, skipping and being thrown off all follow from it.
    b.rph = (b.rph || 0) + vt / PITCH * this.dt; b.rph -= Math.floor(b.rph); const h2 = 0.5 * TOOTH, c0 = dm.cos(TAU * b.rph), ov = dep - h2 * (1 + c0); if (ov <= 0) return;
    const sl = h2 * TAU / PITCH * dm.sin(TAU * b.rph), Fn = Math.min(400, Math.max(0, 6e4 * this.model.rail * ov + 25 * (vn + sl * vt))); let ft = -Fn * sl - 0.15 * Fn * vt / (Math.abs(vt) + 0.05);
    b.loss[3] -= this.dt * this.push(b, qx, qy, pz, -Fn * ex + ft * tx, -Fn * ey + ft * ty, 0); if (b.jt) jointPush(b, 1, qx, qy, pz, -Fn * ex + ft * tx, -Fn * ey + ft * ty, 0);
    { const q = Fn + Math.abs(ft); this.av[this.tops] += q; this.av[b.owner] += 0.4 * q; }
    if (Fn > 0.2) { b.onRail = 1; b.railT += this.dt; b.railP = Math.abs(ft * vt); b.rx = qx; b.ry = qy; b.rz = pz; }
  }
  // deepest-point search of one contour against a plane n.p = off (n points out of the arena)
  wallPlane(b, nx, ny, off, top, key) {                // n . p = off is the local tangent plane of the wall
    const s = b.s, d = b.def, ct = b.c, h = (d.zlo + d.zhi) / 2 - d.zc;
    const ox = s[X] + s[A] * h - s[E1] * d.cx - s[E2] * d.cy, oy = s[X + 1] + s[A + 1] * h - s[E1 + 1] * d.cx - s[E2 + 1] * d.cy, oz = s[X + 2] + s[A + 2] * h - s[E1 + 2] * d.cx - s[E2 + 2] * d.cy;
    const o = nx * ox + ny * oy - off, u = nx * s[E1] + ny * s[E1 + 1], v = nx * s[E2] + ny * s[E2 + 1];
    let a0 = dm.atan2(v, u) / TAU * N | 0, best = 0, sw = 0, sx = 0, sy = 0;
    for (let k = -100; k <= 100; k += 2) {
      const i = (a0 + k + 2 * N) % N, x = ct.R[i] * ct.cs[i], y = ct.R[i] * ct.si[i], dep = o + x * u + y * v;
      if (dep > 0) { if (dep > best) best = dep; sw += dep; sx += dep * x; sy += dep * y; }
    }
    if (!sw) return false; sx /= sw; sy /= sw;
    const px = ox + s[E1] * sx + s[E2] * sy, py = oy + s[E1 + 1] * sx + s[E2 + 1] * sy, pz = oz + s[E1 + 2] * sx + s[E2 + 2] * sy;
    if (pz > top + 0.0015) return false;
    this.solid(b, px, py, pz, -nx, -ny, 0, best, 0.16, 0.42, key); return true;
  }
  solid(b, px, py, pz, nx, ny, nz, dep, mu, e, key) {        // contact with something immovable
    if (b.ring) e *= 0.45;      // a splinter lands on a corner, and the corner crumbles: most of the bounce goes into that
    if (!this.entering(key, dep)) return;
    const s = b.s, d = b.def, rx = px - s[X], ry = py - s[X + 1], rz = pz - s[X + 2], k = this.model.kw;               // clamped 2 mm polycarbonate sheet bends: 16 pi D / a^2 is about 1e5 N/m
    let vx = s[V] + s[W + 1] * rz - s[W + 2] * ry, vy = s[V + 1] + s[W + 2] * rx - s[W] * rz, vz = s[V + 2] + s[W] * ry - s[W + 1] * rx;
    const vn = vx * nx + vy * ny + vz * nz, z = zE(e);
    let Fn = k * dep - 2 * z * Math.sqrt(k * d.m) * vn; if (Fn <= 0) Fn = 0; if (Fn > 4000) Fn = 4000;
    vx -= vn * nx; vy -= vn * ny; vz -= vn * nz; const vt = Math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-9;
    const mt = 1 / (b.im + (rx * rx + ry * ry) * b.iIa), m2 = hot(Math.sqrt(mu * d.mu * (d.rubber ? 1.6 : 1)), vt) * this.muK, Ft = Math.min(m2 * Fn, 0.4 * mt * vt / this.dt) / vt;
    b.loss[3] -= this.dt * this.push(b, px, py, pz, Fn * nx - Ft * vx, Fn * ny - Ft * vy, Fn * nz - Ft * vz); b.bladeT += c[15]; if (b.jt) jointPush(b, 0, px, py, pz, Fn * nx - Ft * vx, Fn * ny - Ft * vy, Fn * nz - Ft * vz);
    this.touch(key, b, null, px, py, pz, nx, ny, nz, Fn, Ft * vt * vt, vx, vy, vz, vn); this.wallF += Fn; this.av[b.owner] += Fn; this.av[this.tops] += Fn;
  }
  // The lid: undersides of the dome from inside, its top from outside, and the lip of the opening. rho is the outline coordinate, so it fits any arena shape.
  lidContact(b, L) {
    const s = b.s, d = b.def, ar = this.arena, ls = this.ls; if (ls.off) { b.over = false; return; } const lift = ls.z + ls.a * s[X] + ls.b * s[X + 1]; ar.rho(s[X], s[X + 1], rh); const rc = rh[0], above = s[X + 2] - lift > L.z(Math.min(rc, ar.R)); b.over = above && rc > L.ro;
    if (s[X + 2] + 0.05 < L.zt || rc > ar.R + 0.02) return; const side = above ? -1 : 1;
    if (rc > L.ro - d.Rm) for (let q = 0; q < (d.trimTop ? 4 : 3); q++) {       // upper edge, lower edge, tip, plastic trim: whichever reaches the sheet
      const h = q === 3 ? d.trimTop - d.zc : q === 0 ? d.zhi - d.zc : q === 1 ? d.zlo - d.zc : -d.zc, k = 2 * L.H * rc / (ar.R * ar.R), g0 = 1 / rh[3], ln = 1 / Math.sqrt(1 + k * k * rh[3] * rh[3]);
      const nx = side * k * rh[1] * ln, ny = side * k * rh[2] * ln, nz = side * ln, ca = nx * s[A] + ny * s[A + 1] + nz * s[A + 2]; let ux = nx - ca * s[A], uy = ny - ca * s[A + 1], uz = nz - ca * s[A + 2]; const sn = Math.sqrt(ux * ux + uy * uy + uz * uz); if (sn < 1e-6) continue; ux /= sn; uy /= sn; uz /= sn;
      let R = q === 3 ? d.trimR || 0.012 : 0.001; if (q < 2) { let i = atan2f(ux * s[E2] + uy * s[E2 + 1] + uz * s[E2 + 2], ux * s[E1] + uy * s[E1 + 1] + uz * s[E1 + 2]) / TAU * N; if (i < 0) i += N; R = b.c.R[i | 0] || d.Rm; }
      const px = s[X] + s[A] * h + ux * R, py = s[X + 1] + s[A + 1] * h + uy * R, pz = s[X + 2] + s[A + 2] * h + uz * R; ar.rho(px, py, rq); if (rq[0] < L.ro || rq[0] > ar.R + 0.004) continue;
      const kk = 2 * L.H * rq[0] / (ar.R * ar.R), l2 = 1 / Math.sqrt(1 + kk * kk * rq[3] * rq[3]), dep = side * (pz - lift - L.z(rq[0])) * l2; if (dep > 0 && dep < 0.012) this.solid(b, px, py, pz, -side * kk * rq[1] * l2, -side * kk * rq[2] * l2, -side * l2, Math.min(dep, 0.003), 0.16, 0.5, 'd' + b.id + q);
      ar.rho(s[X], s[X + 1], rh);
    }
    if (rc > 1e-4 && rc + d.Rm * 1.1 > L.ro && rc < L.ro + d.Rm) { // lip of the opening: nearest point of the ring, tested against the blade's side
      const f = L.ro / rc, qx = s[X] * f - s[X], qy = s[X + 1] * f - s[X + 1], qz = L.zo + lift - s[X + 2], h = qx * s[A] + qy * s[A + 1] + qz * s[A + 2]; if (h < d.zlo - d.zc - 0.001 || h > d.zhi - d.zc + 0.001) return;
      const rx = qx - h * s[A], ry = qy - h * s[A + 1], rz = qz - h * s[A + 2], r = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-9; let i = atan2f(rx * s[E2] + ry * s[E2 + 1] + rz * s[E2 + 2], rx * s[E1] + ry * s[E1 + 1] + rz * s[E1 + 2]) / TAU * N; if (i < 0) i += N; const dep = (b.c.R[i | 0] || d.Rm) - r, lo = h - d.zlo + d.zc + 0.001, hi = d.zhi - d.zc + 0.001 - h, ax = Math.min(lo, hi); if (dep <= 0 || r < 0.008) return;
      const kq = 'q' + b.id; let m = this.lipm ||= {}; if (!(this.n - (m[kq + 'n'] ?? -9) <= 1)) m[kq] = dep <= ax ? 0 : lo < hi ? 1 : -1; m[kq + 'n'] = this.n;      // first touch decides: side of the blade, underside or top face
      const f0 = m[kq]; if (f0 === 0) { const a = b.c.nx[i | 0] || rx / r, e = b.c.ny[i | 0] || 0, cr = Math.max(0.2, (a * (rx * s[E1] + ry * s[E1 + 1] + rz * s[E1 + 2]) + e * (rx * s[E2] + ry * s[E2 + 1] + rz * s[E2 + 2])) / r); this.solid(b, s[X] + qx, s[X + 1] + qy, s[X + 2] + qz, -(a * s[E1] + e * s[E2]), -(a * s[E1 + 1] + e * s[E2 + 1]), -(a * s[E1 + 2] + e * s[E2 + 2]), Math.min(dep * cr, 0.003), 0.16, 0.42, kq); }      // true outline normal, so notches don't pump energy
      else this.solid(b, s[X] + qx, s[X + 1] + qy, s[X + 2] + qz, f0 * s[A], f0 * s[A + 1], f0 * s[A + 2], Math.min(f0 > 0 ? lo : hi, 0.003), 0.16, 0.15, kq);
    }
  }
  // The lid is a loose 0.22 kg cap sitting on the wall: it can lift and tip. Four clips hold it until each has been stretched 1.5 mm, then that one lets go.
  stepLid() {
    const l = this.ls, dt = this.dt, M = 0.22, R = this.arena.R, I = 0.5 * M * R * R * 0.6; let Fz = l.F - M * this.g, A = l.A, B = l.B, rest = true;
    for (let k = 0; k < 8; k++) { const x = R * C8[k], y = R * C8[(k + 6) & 7], h = l.z + l.a * x + l.b * y, v = l.vz + l.va * x + l.vb * y; let f = 0; if (h < 0) f = Math.max(0, -3e4 * h - 30 * v); else if ((k & 1) && l.clip[k >> 1]) { if (h > 0.0015) { l.clip[k >> 1] = 0; } else f = -this.arena.lid.clip * h / 0.0015 - 2 * v; } Fz += f; A += f * x; B += f * y; this.av[this.tops] += f > 0 ? f * 0.4 : 0; }
    l.vz += Fz / M * dt; l.va += A / I * dt; l.vb += B / I * dt; l.z += l.vz * dt; l.a += l.va * dt; l.b += l.vb * dt; const e = l.vz * l.vz + (l.va * l.va + l.vb * l.vb) * R * R; if (!l.F && e < 1e-8 && l.z < 2e-5) { l.on = 0; l.vz = l.va = l.vb = 0; } l.F = l.A = l.B = 0;
    if (l.z > 0.03 || Math.abs(l.a) + Math.abs(l.b) > 0.3) { l.off = true; this.events.push({ type: 'lid', t: this.t, a: 0, v: [l.vz, l.va, l.vb], q: [l.z, l.a, l.b], p: [0, 0, this.arena.lid.zo] }); }
  }
  kerb(b, nx, ny, off, lip) {                              // low edge that stops the tip, not the blade
    const s = b.s, h = 0.0025 - b.def.zc, px = s[X] + s[A] * h, py = s[X + 1] + s[A + 1] * h, pz = s[X + 2] + s[A + 2] * h, dep = nx * px + ny * py + 0.004 - off;
    if (dep > 0 && dep < 0.004 && pz - 0.0025 < lip) this.solid(b, px + nx * 0.004, py + ny * 0.004, pz, -nx, -ny, 0, Math.min(dep, 0.002), 0.16, 0.35, 'l' + b.id);
  }
  skirt(b) {                                               // outside of the stadium, for tops that have fallen beside it
    const s = b.s, ar = this.arena, Rs = ar.R + (ar.open ? 0.002 : 0.006); ar.rho(s[X], s[X + 1], rh); const g = 1 / rh[3], nx = rh[1] * g, ny = rh[2] * g, dep = b.def.Rm - (rh[0] - Rs) * g;
    if (dep <= 0) return; const vn = s[V] * nx + s[V + 1] * ny, f = Math.max(0, 2e4 * Math.min(dep, 0.004) - 12 * vn);
    b.loss[3] -= this.dt * this.push(b, s[X] - nx * b.def.Rm, s[X + 1] - ny * b.def.Rm, s[X + 2], f * nx, f * ny, 0);
  }
  walls(b) {
    const s = b.s, ar = this.arena, w = ar.wall, d = b.def; if (s[X + 2] < -0.012) { this.skirt(b); return; }
    if (ar.lid) { const f0 = s[F + 2], x0 = s[X], y0 = s[X + 1]; this.lidContact(b, ar.lid); const f = f0 - s[F + 2], l = this.ls; if (f) { l.F += f; l.A += f * x0; l.B += f * y0; l.on = 1; } if (b.over) return; }
    if (!w) { if (!ar.kerb) return; ar.rho(s[X], s[X + 1], rh); if (rh[0] < ar.R - 0.03 || rh[0] > ar.R + 0.004) return; const g = 1 / rh[3], nx = rh[1] * g, ny = rh[2] * g; this.kerb(b, nx, ny, nx * s[X] + ny * s[X + 1] + (ar.R - rh[0]) * g, ar.kerb); return; }
    ar.rho(s[X], s[X + 1], rh); const rc = rh[0]; if (rc + d.Rm * rh[3] * 1.15 < w.R || rc > w.R * 1.2) return;
    const g0 = 1 / (rh[3] + 1e-12); ar.rho(s[X] + rh[1] * g0 * d.Rm, s[X + 1] + rh[2] * g0 * d.Rm, rh);      // tangent plane where the rim is about to touch
    const g = 1 / rh[3], nx = rh[1] * g, ny = rh[2] * g, off = nx * (s[X] + nx * d.Rm) + ny * (s[X + 1] + ny * d.Rm) + (w.R - rh[0]) * g; let open = false;
    if (ar.gap) {
      const a = dm.atan2(s[X + 1], s[X]);
      for (let k = 0; k < ar.gap.length; k++) {
        const gp = ar.gap[k]; let q = a - gp[0]; q -= Math.floor(q / TAU) * TAU; if (q < gp[1]) open = true;
        for (let e = 0; e < 2; e++) {                     // rounded posts at the mouth of each pocket
          const P = ar.posts[k * 2 + e], dx = P[0] - s[X], dy = P[1] - s[X + 1], dd = Math.sqrt(dx * dx + dy * dy);
          if (dd > d.Rm + 0.004 || s[X + 2] - d.zc + d.zlo > w.top) continue;
          let i = atan2f(dx * s[E2] + dy * s[E2 + 1], dx * s[E1] + dy * s[E1 + 1]) / TAU * N; if (i < 0) i += N; const R = b.c.R[i | 0], dep = R + 0.004 - dd;
          if (dep > 0) this.solid(b, s[X] + dx / dd * R, s[X + 1] + dy / dd * R, s[X + 2] + ((d.zlo + d.zhi) / 2 - d.zc), -dx / dd, -dy / dd, 0, Math.min(dep, 0.003), 0.16, 0.42, 'p' + b.id + k + e);
        }
      }
      if (open && rc > w.R - 0.03) this.kerb(b, nx, ny, off, w.lip);
    }
    if (!open && rc < w.R + 0.01) {
      let o = off, a = 0; if (this.wm) { a = dm.atan2(ny, nx); const y = this.wallAt(a), f = this.wphi(b); o += y * f; }
      const F0 = this.wallF; this.wallPlane(b, nx, ny, o, w.top, 'w' + b.id); if (this.wm && this.wallF > F0) this.pushWall(a, (this.wallF - F0) * this.wphi(b));
    }
  }
  // The wall is a 2 mm polycarbonate strip fixed at its foot. It carries cantilever-strip modes cos(n a), sin(n a) that travel round as ripples.
  //   w_n^2 = (D / rho h) ((1.875 / H)^4 + k^4 + 2 k^2 / H^2 x 0.7),  k = n / R,  modal mass = rho h H (2 pi R) / 4 (halved again for n > 0)
  wallModes() {
    const w = this.arena.wall; this.wm = null; this.wq = 0; if (!w || !(this.model.Ew > 0)) return; const h = 0.002, H = Math.max(0.012, w.top - (w.foot ?? w.top - 0.04)), D = this.model.Ew * h * h * h / 10.4, rh_ = 1200 * h, m0 = rh_ * H * TAU * w.R / 4; this.wH = H; this.wm = [];
    for (let n = 0; n < 12; n++) { const k = n / w.R, W2 = D / rh_ * (dm.ip(1.875 / H, 4) + dm.ip(k, 4) + 1.4 * k * k / (H * H)); this.wm.push({ n, w2: W2, c: 0.05 * Math.sqrt(W2), im: 1 / (n ? m0 / 2 : m0), a: 0, b: 0, va: 0, vb: 0, fa: 0, fb: 0 }); }
  }
  wphi(b) { const w = this.arena.wall, z = Math.max(0, Math.min(1, (b.s[X + 2] - b.def.zc + (b.def.zlo + b.def.zhi) / 2 - (w.top - this.wH)) / this.wH)); return z * z * (3 - z) / 2; }        // cantilever shape, 1 at the top edge
  wallAt(a) { let y = 0; for (const m of this.wm) y += m.a * dm.cos(m.n * a) + m.b * dm.sin(m.n * a); return y; }
  pushWall(a, F) { this.wq = 1; for (const m of this.wm) { m.fa += F * dm.cos(m.n * a); m.fb += F * dm.sin(m.n * a); } }
  stepWall() { const dt = this.dt; let e = 0; for (const m of this.wm) { m.va += (m.fa * m.im - m.w2 * m.a - m.c * m.va) * dt; m.vb += (m.fb * m.im - m.w2 * m.b - m.c * m.vb) * dt; m.a += m.va * dt; m.b += m.vb * dt; m.fa = m.fb = 0; e += m.a * m.a + m.b * m.b + (m.va * m.va + m.vb * m.vb) / m.w2; } this.wq = e; if (e < 1e-14) { this.wq = 0; for (const m of this.wm) m.a = m.b = m.va = m.vb = 0; } }
  // sample contour a inside contour b; accumulates into c[0..8]: sum w, x,y,z, normal(3), max depth
  probe(a, b, sign) {
    const s = a.s, q = b.s, d = a.def, e = b.def, C = a.c, D = b.c;
    const dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], dz = q[X + 2] - s[X + 2], dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    // direction to b in a's frame, and the angular window that can possibly touch
    const lx = dx * s[E1] + dy * s[E1 + 1] + dz * s[E1 + 2], ly = dx * s[E2] + dy * s[E2 + 1] + dz * s[E2 + 2];
    let cg = (dist * dist + a.Rm * a.Rm - b.Rm * b.Rm) / (2 * dist * a.Rm); cg = cg > 1 ? 1 : cg < 0.2 ? 0.2 : cg;
    const win = Math.min(N / 2 - 2, (dm.acos(cg) / TAU * N | 0) + 6), a0 = (atan2f(ly, lx) / TAU * N + 2 * N) | 0;
    const ha = (d.zhi - d.zlo) / 2, hb = (e.zhi - e.zlo) / 2, zmB = (e.zhi + e.zlo) / 2 - e.zc;
    const ux = s[E1] * q[E1] + s[E1 + 1] * q[E1 + 1] + s[E1 + 2] * q[E1 + 2], uy = s[E1] * q[E2] + s[E1 + 1] * q[E2 + 1] + s[E1 + 2] * q[E2 + 2], uz = s[E1] * q[A] + s[E1 + 1] * q[A + 1] + s[E1 + 2] * q[A + 2];
    const vx = s[E2] * q[E1] + s[E2 + 1] * q[E1 + 1] + s[E2 + 2] * q[E1 + 2], vy = s[E2] * q[E2] + s[E2 + 1] * q[E2 + 1] + s[E2 + 2] * q[E2 + 2], vz = s[E2] * q[A] + s[E2 + 1] * q[A + 1] + s[E2 + 2] * q[A + 2];
    const wx = s[A] * q[E1] + s[A + 1] * q[E1 + 1] + s[A + 2] * q[E1 + 2], wy = s[A] * q[E2] + s[A + 1] * q[E2 + 1] + s[A + 2] * q[E2 + 2], wz = s[A] * q[A] + s[A + 1] * q[A + 1] + s[A + 2] * q[A + 2];
    const bx = -(dx * q[E1] + dy * q[E1 + 1] + dz * q[E1 + 2]), by = -(dx * q[E2] + dy * q[E2 + 1] + dz * q[E2 + 2]), bz = -(dx * q[A] + dy * q[A + 1] + dz * q[A + 2]);
    const rows = wz > 0.995 && Math.abs(bz) < 0.0012 && !a.low && !b.low && a.kind !== 'trim' && b.kind !== 'trim' ? 1 : 3;
    for (let r = 0; r < rows; r++) {
      const zz = (d.zhi + d.zlo) / 2 - d.zc + (rows === 1 ? 0 : (r - 1) * ha * 0.92);
      const ox = bx + wx * zz - ux * d.cx - vx * d.cy + e.cx, oy = by + wy * zz - uy * d.cx - vy * d.cy + e.cy, oz = bz + wz * zz - uz * d.cx - vz * d.cy - zmB;
      for (let k = -win; k <= win; k += this.fine) {
        const i = (a0 + k + N) % N, Rr = C.R[i], x = Rr * C.cs[i], y = Rr * C.si[i];
        const pz = oz + x * uz + y * vz, over = hb - (pz < 0 ? -pz : pz); if (over <= 0) continue;
        const px = ox + x * ux + y * vx, py = oy + x * uy + y * vy, r2 = px * px + py * py; if (r2 > b.Rm * b.Rm) continue;
        let j = atan2f(py, px) / TAU * N; if (j < 0) j += N; j |= 0; if (j >= N) j = 0;
        const rad = Math.sqrt(r2), dep = D.R[j] - rad; if (dep <= 0) continue;
        let nx = D.nx[j], ny = D.ny[j], nz = e.bevel - d.bevel, dd = dep * (px * nx + py * ny) / (rad + 1e-9);
        if (over < dd * 0.7 && rows > 1) { nx = 0; ny = 0; nz = pz < 0 ? -1 : 1; dd = over; }       // rides over the face instead
        if (dd > c[7]) { c[7] = dd; if (sign > 0) { ci[0] = i; ci[1] = j; } else { ci[0] = j; ci[1] = i; } }
        c[0] += dd; pzAdd(px - e.cx, py - e.cy, pz + zmB, dd, q);
        c[4] += sign * dd * (nx * q[E1] + ny * q[E2] + nz * q[A]); c[5] += sign * dd * (nx * q[E1 + 1] + ny * q[E2 + 1] + nz * q[A + 1]); c[6] += sign * dd * (nx * q[E1 + 2] + ny * q[E2 + 2] + nz * q[A + 2]);
      }
    }
  }
  // Magnets. Each blade is six small dipoles round its ring, so near and far sides pull differently and tops get tipped and swung, not just tugged.
  //   permanent magnet: moment = Br V / mu0 along its axis (north up or down)
  //   iron and nickel: moment induced along the field, 4 V B / mu0 for a flat ring, up to saturation at 1.6 MA/m
  //   other conductors: eddy currents oppose motion through the field, force = -k sigma V B^2 v. k = 0.15 stands for loops that can't close properly (an estimate)
  magnets(a, b) {
    const m1 = a.def.met, m2 = b.def.met, s = a.s, q = b.s, dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], dz = q[X + 2] - s[X + 2]; if (dx * dx + dy * dy + dz * dz > 0.03) return; const both = m1.Br && m2.Br, D = 6, dt = this.dt;
    for (const [M, O, mm, mo] of both ? [[a, b, m1, m2]] : m1.Br ? [[a, b, m1, m2]] : [[b, a, m2, m1]]) {
      const u = M.s, w = O.s, V1 = M.def.ringM / mm.rho / D, V2 = O.def.ringM / mo.rho / D, r1 = (M.def.Rm + M.def.rin) / 2, r2 = (O.def.Rm + O.def.rin) / 2, p1 = mm.Br * V1 / 1.2566e-6 * (M.def.spec.blade.pole || 1), p2 = both ? mo.Br * V2 / 1.2566e-6 * (O.def.spec.blade.pole || 1) : 0, zm = (M.def.zlo + M.def.zhi) / 2 - M.def.zc, zo = (O.def.zlo + O.def.zhi) / 2 - O.def.zc;
      const ax = u[A] * p1, ay = u[A + 1] * p1, az = u[A + 2] * p1, dvx = w[V] - u[V], dvy = w[V + 1] - u[V + 1], dvz = w[V + 2] - u[V + 2];
      for (let j = 0; j < D; j++) {
        const c2 = C6[j] * r2, s2 = S6[j] * r2, ox = w[E1] * c2 + w[E2] * s2 + w[A] * zo, oy = w[E1 + 1] * c2 + w[E2 + 1] * s2 + w[A + 1] * zo, oz = w[E1 + 2] * c2 + w[E2 + 2] * s2 + w[A + 2] * zo, X2 = w[X] + ox, Y2 = w[X + 1] + oy, Z2 = w[X + 2] + oz; let bx = 0, by = 0, bz = 0;
        for (let i = 0; i < D; i++) { const c1 = C6[i] * r1, s1 = S6[i] * r1, px = u[X] + u[E1] * c1 + u[E2] * s1 + u[A] * zm; const rx = X2 - px, ry = Y2 - (u[X + 1] + u[E1 + 1] * c1 + u[E2 + 1] * s1 + u[A + 1] * zm), rz = Z2 - (u[X + 2] + u[E1 + 2] * c1 + u[E2 + 2] * s1 + u[A + 2] * zm), r2i = 1 / (rx * rx + ry * ry + rz * rz + 2.5e-5), ri = Math.sqrt(r2i), g = 1e-7 * ri * r2i, md = 3 * (ax * rx + ay * ry + az * rz) * r2i; mb[i * 5] = rx; mb[i * 5 + 1] = ry; mb[i * 5 + 2] = rz; mb[i * 5 + 3] = r2i; mb[i * 5 + 4] = ri; bx += g * (md * rx - ax); by += g * (md * ry - ay); bz += g * (md * rz - az); }
        let mx, my, mz; const B2 = bx * bx + by * by + bz * bz; if (both) { mx = w[A] * p2; my = w[A + 1] * p2; mz = w[A + 2] * p2; } else { const k = mo.iron ? Math.min(4 / 1.2566e-6, 1.6e6 / Math.sqrt(B2 + 1e-12)) * V2 * mo.iron : 0; mx = bx * k; my = by * k; mz = bz * k; }
        if (mx || my || mz) for (let i = 0; i < D; i++) {        // force between two dipoles, applied where each one sits
          const rx = mb[i * 5], ry = mb[i * 5 + 1], rz = mb[i * 5 + 2], r2i = mb[i * 5 + 3], ri = mb[i * 5 + 4], k = 3e-7 * r2i * r2i * ri, m1r = ax * rx + ay * ry + az * rz, m2r = mx * rx + my * ry + mz * rz, mm12 = ax * mx + ay * my + az * mz, h = mm12 - 5 * m1r * m2r * r2i;
          const fx = k * (m1r * mx + m2r * ax + h * rx), fy = k * (m1r * my + m2r * ay + h * ry), fz = k * (m1r * mz + m2r * az + h * rz); O.loss[2] -= this.push(O, X2, Y2, Z2, fx, fy, fz) * dt * 0; this.push(M, X2 - rx, Y2 - ry, Z2 - rz, -fx, -fy, -fz);
        }
        if (both) { const tx = my * bz - mz * by, ty = mz * bx - mx * bz, tz = mx * by - my * bx; w[T] += tx; w[T + 1] += ty; w[T + 2] += tz; u[T] -= tx * 0; }
        else if (mo.sig > 0) { const vx = dvx + w[W + 1] * oz - w[W + 2] * oy, vy = dvy + w[W + 2] * ox - w[W] * oz, vz = dvz + w[W] * oy - w[W + 1] * ox, k = Math.min(0.15 * mo.sig * 1e6 * V2 * B2, 0.05 * O.def.m / dt), P = -this.push(O, X2, Y2, Z2, -k * vx, -k * vy, -k * vz) * dt; O.loss[2] += P; O.warm += k * (vx * vx + vy * vy + vz * vz) * dt / (O.def.ringM * mo.cp); this.push(M, X2, Y2, Z2, k * vx, k * vy, k * vz); }
      }
    }
  }
  // Any part of one top against any part of the other. Blade on blade is handled in full by pair(); everything else is plastic, which only flexes and rubs.
  parts(a, b) {
    if (a.piece != null && a.owner === b.owner && this.n - a.born < 4800) return; const s = a.s, q = b.s, wz = Math.abs(s[A] * q[A] + s[A + 1] * q[A + 1] + s[A + 2] * q[A + 2]), sw = Math.sqrt(Math.max(0, 1 - wz * wz));
    for (let i = 0; i < a.slab.length; i++) for (let j = 0; j < b.slab.length; j++) {
      if (!i && !j) continue; const P = a.slab[i], R = b.slab[j], ma = (P.def.zlo + P.def.zhi) / 2 - a.def.zc, mb = (R.def.zlo + R.def.zhi) / 2 - b.def.zc, ha = (P.def.zhi - P.def.zlo) / 2, hb = (R.def.zhi - R.def.zlo) / 2;
      const dx = q[X] + q[A] * mb - s[X] - s[A] * ma, dy = q[X + 1] + q[A + 1] * mb - s[X + 1] - s[A + 1] * ma, dz = q[X + 2] + q[A + 2] * mb - s[X + 2] - s[A + 2] * ma, h = Math.abs(dx * s[A] + dy * s[A + 1] + dz * s[A + 2]);
      if (h > ha + hb * wz + R.Rm * sw) continue; const l = P.Rm + R.Rm * (wz > 0.999 ? 1 : 1) + hb * sw; if (dx * dx + dy * dy + dz * dz - h * h > l * l) continue;
      for (const [B, S] of [[a, P], [b, R]]) if (S !== B) { const e = S.def; e.zc = B.def.zc; e.cx = B.def.cx; e.cy = B.def.cy; if (S.low && B.ro) { e.cx -= B.ro[0]; e.cy -= B.ro[1]; } }
      for (let k = 0; k < 8; k++) c[k] = 0; this.probe(P, R, 1); this.probe(R, P, -1); if (c[0] > 0) this.bump(a, b, P, R, a.id * 64 + b.id + 10000 * (i * 8 + j + 1));
    }
  }
  bump(a, b, P, R, key) {
    const s = a.s, q = b.s, iw = 1 / c[0], px = c[1] * iw, py = c[2] * iw, pz = c[3] * iw, nl = Math.sqrt(c[4] * c[4] + c[5] * c[5] + c[6] * c[6]); if (nl < 1e-12) return; const nx = c[4] / nl, ny = c[5] / nl, nz = c[6] / nl, dep = Math.min(c[7], 0.003); if (!this.entering(key, c[7])) return;
    const ax = px - s[X], ay = py - s[X + 1], az = pz - s[X + 2], bx = px - q[X], by = py - q[X + 1], bz = pz - q[X + 2];
    let vx = s[V] + s[W + 1] * az - s[W + 2] * ay - (q[V] + q[W + 1] * bz - q[W + 2] * by), vy = s[V + 1] + s[W + 2] * ax - s[W] * az - (q[V + 1] + q[W + 2] * bx - q[W] * bz), vz = s[V + 2] + s[W] * ay - s[W + 1] * ax - (q[V + 2] + q[W] * by - q[W + 1] * bx);
    const vn = vx * nx + vy * ny + vz * nz, inv = (o, x, y, z) => { const tx = y * nz - z * ny, ty = z * nx - x * nz, tz = x * ny - y * nx, ta = tx * o.s[A] + ty * o.s[A + 1] + tz * o.s[A + 2]; return o.im + ta * ta * o.iIa + Math.max(0, tx * tx + ty * ty + tz * tz - ta * ta) * o.iIt; }, mn = 1 / (inv(a, ax, ay, az) + inv(b, bx, by, bz));
    const M = this.law(P.def, R.def), k = M.kel; let t = this.pairs[key]; if (!t) t = this.pairs[key] = blank(false); if (this.n - t.last > 2 || t.last < 0) t.dp = 0;
    // plastic crushes at the contact: elastic up to the yield line, then the dent takes the rest
    let Fe = k * (dep - (t.dp || 0)); const H = 1.3e5; if (Fe > 40 + H * (t.dp || 0)) { t.dp = Math.max(t.dp || 0, (k * dep - 40) / (k + H)); Fe = k * (dep - t.dp); }      // ABS flows at about 40 MPa, and the patch widens as it is pressed in: some 170 N for a 1 mm dent
    let Fn = Math.max(0, Fe) - 2 * zE(0.6) * Math.sqrt(k * mn) * vn; if (Fn <= 0) { t.last = this.n; return; } Fn = Math.min(Fn, 1.25 * Math.max(0, Fe) + 40);
    vx -= vn * nx; vy -= vn * ny; vz -= vn * nz; const vt = Math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-9, mu = hot(Math.sqrt(P.def.mu * R.def.mu), vt) * this.muK, mt = 1 / (a.im + b.im + (ax * ax + ay * ay + az * az) * a.iIa + (bx * bx + by * by + bz * bz) * b.iIa), Ft = Math.min(mu * Fn, 0.3 * mt * vt / this.dt) / vt;
    const fx = Fn * nx - Ft * vx, fy = Fn * ny - Ft * vy, fz = Fn * nz - Ft * vz;
    for (const [o, S, g] of [[a, P, 1], [b, R, -1]]) { const w = this.push(o, px, py, pz, g * fx, g * fy, g * fz) * this.dt; o.loss[2] -= w; if (S.low) o.coreT += c[15]; else o.bladeT += c[15]; if (o.jt) jointPush(o, S.low ? 1 : 0, px, py, pz, g * fx, g * fy, g * fz); this.av[S === o ? o.owner : (S.low ? this.tops : 2 * this.tops) + 2 + o.owner] += Fn; }
    ci[0] = ci[1] = 0; this.touch(key, a, b, px, py, pz, nx, ny, nz, Fn, Ft * vt * vt, vx, vy, vz, vn); this.pairs[key].part = [P.def.part || 'blade', R.def.part || 'blade']; this.hitF += Fn;
  }
  pair(a, b) {
    if (a.piece != null && a.owner === b.owner && this.n - a.born < 4800) return;      // halves of one top start inside each other
    const s = a.s, q = b.s, dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], dz = q[X + 2] - s[X + 2], rr = a.Rm + b.Rm;
    if (dx * dx + dy * dy + dz * dz > rr * rr) return;
    for (let i = 0; i < 8; i++) c[i] = 0;
    this.probe(a, b, 1); this.probe(b, a, -1);            // normal points from b to a
    if (c[0] === 0) return; const fa = a.md, fb = b.md; if (fa) flexAt(a, ci[0], ga); if (fb) flexAt(b, ci[1], gb); const ja = a.jt, jb = b.jt;
    const iw = 1 / c[0], px = c[1] * iw, py = c[2] * iw, pz = c[3] * iw; let nl = Math.sqrt(c[4] * c[4] + c[5] * c[5] + c[6] * c[6]); if (nl < 1e-12) return;
    const nx = c[4] / nl, ny = c[5] / nl, nz = c[6] / nl, dep0 = Math.min(c[7], 0.004); if (!this.entering(a.id * 64 + b.id, dep0)) return;
    if (ja) { if (!fa) ga.fill(0); jointAt(a, px, py, pz, ga); } if (jb) { if (!fb) gb.fill(0); jointAt(b, px, py, pz, gb); }
    // the blades have bent, and shifted on their cores, out of each other's way a little
    const dep = Math.max(0, dep0 - (fa || ja ? ga[0] * nx + ga[1] * ny + ga[2] * nz : 0) + (fb || jb ? gb[0] * nx + gb[1] * ny + gb[2] * nz : 0));
    const ax = px - s[X], ay = py - s[X + 1], az = pz - s[X + 2], bx = px - q[X], by = py - q[X + 1], bz = pz - q[X + 2];
    let vx = s[V] + s[W + 1] * az - s[W + 2] * ay - (q[V] + q[W + 1] * bz - q[W + 2] * by);
    let vy = s[V + 1] + s[W + 2] * ax - s[W] * az - (q[V + 1] + q[W + 2] * bx - q[W] * bz);
    let vz = s[V + 2] + s[W] * ay - s[W + 1] * ax - (q[V + 2] + q[W] * by - q[W + 1] * bx);
    if (fa || ja) { vx += ga[3]; vy += ga[4]; vz += ga[5]; } if (fb || jb) { vx -= gb[3]; vy -= gb[4]; vz -= gb[5]; }
    const vn = vx * nx + vy * ny + vz * nz;
    // effective masses along the normal and the tangent, including rotation about each axis
    const an = ax * ny - ay * nx, bn = bx * ny - by * nx, at = ax * nx + ay * ny, bt = bx * nx + by * ny;
    const mn = 1 / (a.im + b.im + an * an * a.iIa + bn * bn * b.iIa + az * az * a.iIt + bz * bz * b.iIt), mt = 1 / (a.im + b.im + at * at * a.iIa + bt * bt * b.iIa);
    const M = this.law(a.def, b.def), key = a.id * 64 + b.id; let t = this.pairs[key];
    if (!t) t = this.pairs[key] = blank(true); if (this.n - t.last > 2 || t.last < 0) { t.dp = 0; t.F0 = 0; t.Wp = 0; }
    // F0: how hard this spot has been hit before (the softer metal decides)
    // hot metal is weaker: strength falls linearly to the melting point (Johnson-Cook, m = 1), using the last step's flash temperature
    if (this.n - t.last > 2) { t.T = 0; t.Tpk = 0; t.sk = 0; } const sf = Math.max(0.12, 1 - t.T / M.dT);      // sf: the sheared skin
    // Heat only soaks sqrt(alpha * time) deep while the patch passes, microns against a yielding zone of ~0.5 mm, so the bulk stays nearly cold
    const sb = 1 - (1 - sf) * t.sk, h0 = sb * (M.soft === 1 ? a.hard[ci[0]] : M.soft === 2 ? b.hard[ci[1]] : Math.min(a.hard[ci[0]], b.hard[ci[1]])), kel = M.kel, kp = M.kp * sb;
    let Fe = kel * (dep - t.dp); const Fy = h0 + kp * t.dp;
    if (Fe > Fy) { const dp = Math.max(t.dp, (kel * dep - h0) / (kel + kp)); Fe = kel * (dep - dp); t.Wp += Fe * (dp - t.dp); t.dp = dp; }
    if (Fe < 0) Fe = 0; let Fn = Fe - 2 * (a.ring || b.ring ? Math.max(M.zm, 0.62) : M.zm) * Math.sqrt(kel * mn) * vn; if (Fn <= 0) { t.last = this.n; return; } if (Fn > 5000) Fn = 5000;
    if (M.soft !== 2) mark(t.va, t.la, ci[0], Fe / sb); if (M.soft !== 1) mark(t.vb, t.lb, ci[1], Fe / sb);      // in cold-metal terms, so heat deepens the dent
    vx -= vn * nx; vy -= vn * ny; vz -= vn * nz; const vt = Math.sqrt(vx * vx + vy * vy + vz * vz) + 1e-9;
    // a softened or melted film shears easily, so friction drops as the interface heats
    const mu = Math.sqrt(a.def.mu * b.def.mu) * this.muK * (0.35 + 0.65 * sf), Ft = Math.min(mu * Fn, 0.4 * mt * vt / this.dt) / vt;
    // Flash temperature (Blok, Jaeger): heat Ft v spread over the real contact patch, conducted into both bodies while the patch passes
    const pa = Math.sqrt(Fn / M.pc), Tf = Math.min(M.dT, (a.warm + b.warm) / 2 + 1.6 * Ft * vt * M.pc / Fn * Math.sqrt(pa * vt) / M.eff); t.sk = Math.min(1, Math.sqrt(2 * M.al / (pa * vt))); t.T += (Tf - t.T) * 0.35; if (t.T > t.Tpk) t.Tpk = t.T;
    if (Fn > t.peak || !t.on) {                           // leaning rims meet on an edge: shorter contact line, load closer to the corner
      const tl = Math.abs((s[A] - q[A]) * nx + (s[A + 1] - q[A + 1]) * ny + (s[A + 2] - q[A + 2]) * nz) + 1e-4, th = Math.min(a.def.zhi - a.def.zlo, b.def.zhi - b.def.zlo); t.h = Math.min(th, (t.dp + Fn * M.Ch) / tl) / 2 + 0.0002;
    }
    const fx = Fn * nx - Ft * vx, fy = Fn * ny - Ft * vy, fz = Fn * nz - Ft * vz;
    if (fa) flexPush(a, fx, fy, fz); if (fb) flexPush(b, -fx, -fy, -fz); if (ja) jointPush(a, 0, px, py, pz, fx, fy, fz); if (jb) jointPush(b, 0, px, py, pz, -fx, -fy, -fz);
    const wa = this.push(a, px, py, pz, fx, fy, fz) * this.dt; a.bladeT += c[15];
    const wb = this.push(b, px, py, pz, -fx, -fy, -fz) * this.dt; b.bladeT += c[15];
    a.loss[2] -= wa; b.loss[2] -= wb; a.dealt -= wb; b.dealt -= wa;
    this.touch(a.id * 64 + b.id, a, b, px, py, pz, nx, ny, nz, Fn, Ft * vt * vt, vx, vy, vz, vn); this.hitF += Fn; this.av[a.owner] += Fn; this.av[b.owner] += Fn;
  }
  // At the end of a touch, press the dents into the softer rim and remember how hard each spot was loaded.
  // Width follows from two rims of about 25 mm pressed together: half-width a = sqrt(2 R d), with R = 12.5 mm between them.
  emboss(b, F, list, kp, share) {
    const C = b.c, da = b.def.Rm * TAU / N; let m = 0, wm = 0;
    const keep = 1 - ((b.def.mat && b.def.mat.heal) || 0);                          // memory metal takes back most of the dent as soon as the load is off
    for (const i of list) {
      const dp = Math.max(0, F[i] - b.hard[i]) / kp, d = dp * share * keep, w = Math.sqrt(2 * 0.0125 * dp) / da, W = Math.min(24, Math.ceil(w)); if (W > wm) wm = W; if (d > m) m = d;
      for (let q = -W - 2; q <= W + 2; q++) { const j = (i + q + 2 * N) % N, u = q / (w + 1e-9), v = d * (1 - u * u); if (v > dn[j]) dn[j] = v; if (F[i] > hd[j]) hd[j] = F[i]; }
    }
    for (const i of list) { F[i] = 0; for (let q = -wm - 2; q <= wm + 2; q++) { const j = (i + q + 2 * N) % N; if (hd[j] > b.hard[j]) b.hard[j] = hd[j]; hd[j] = 0; if (dn[j]) { C.R[j] = Math.max(b.def.c.R[j] - 0.0025, C.R[j] - dn[j]); b.dent += dn[j] / N; dn[j] = 0; } } }
    // Metal is incompressible: about half of what the dent displaces piles up as a burr on either side (the rest goes up and down)
    if (m > 4e-6 && b.def.mat.Kc > 9) {
      let lo = 0, hi = 0; for (const i of list) { let q = i - list[0]; if (q > N / 2) q -= N; if (q < -N / 2) q += N; if (q < lo) lo = q; if (q > hi) hi = q; }
      const hgt = Math.min(0.00012, m * 0.5 * Math.min(1, wm / 6)); for (const [e, g] of [[list[0] + lo - wm, -1], [list[0] + hi + wm, 1]]) for (let q = 0; q < 5; q++) { const j = (e + g * q + 3 * N) % N, r = Math.min(b.def.c.R[j] + 0.00025, C.R[j] + hgt * [.5, 1, .8, .45, .15][q]); if (r > C.R[j]) C.R[j] = r; if (r > b.Rm) b.Rm = r; } if (hgt > b.burr) b.burr = hgt; wm += 5;
    }
    if (m > 2e-6) for (const i of list) for (let q = -wm - 3; q <= wm + 3; q++) slope(C, (i + q + 2 * N) % N);
    list.length = 0; if (m > b.dentMax) b.dentMax = m; return m;
  }
  // Edge chipping of brittle metal: F = 9.3 Kc h^1.5 for a load h from an edge (Chai & Lawn 2007), and only if the
  // crack-tip plastic zone is smaller than h. Otherwise the corner just squashes, which is what steel and lead do.
  // Fatigue. Each hit bends the ring; the crack at that lobe's root sees K = 1.12 s sqrt(pi a), grows by a Paris law scaled by
  // stiffness, with a threshold of 2.5 (E/205) below which nothing grows, and once K passes the toughness the lobe breaks off.
  fatigue(b, t, where) {
    if (b.def.mat.soft) return;      // rubber folds out of the way instead of loading its root
    const d = b.def, m = d.base; if (!b.cr || !d.ringM || b.piece != null && !b.cr) return; const n = d.lobes, sp = d.spec ? d.spec.spin : 1; let u = where; if (sp < 0) u = 1 - u; const k = Math.floor((u - Math.floor(u)) * n) % n, a = b.cr[k]; if (a < 0) return;
    const w = d.wNotch, sig = 6 * 0.24 * t.peak * d.Rm / (d.thick * w * w) * 1e-6, K = 1.12 * sig * Math.sqrt(Math.PI * a) / p15(Math.max(0.08, 1 - a / w)); const x = K * 205 / m.E; b.cr[k] = a + Math.min(0.2 * w, 6.9e-12 * Math.max(0, x * x * x - 15.6)); const Kc = m.Kc * dm.ip(1 - (b.lme || 0), 3) + 0.4 * (b.lme || 0); b.Kmax = Math.max(b.Kmax || 0, K / Kc);
    if (K < Kc) { if (b.cr[k] > 5e-4 && a <= 5e-4) this.events.push({ type: 'crack', t: this.t, a: b.id, p: t.p, ia: where, L: b.cr[k] }); return; }
    if (d.met.brittle || b.lme > 0.5) { this.shatter(b, t, where); return; }
    // the lobe goes, root to tip
    b.cr[k] = -1; const C = b.c, rb = d.rin + w * 0.45, i0 = Math.round(k / n * N), i1 = Math.round((k + 1) / n * N); let ms = 0, gx = 0, gy = 0; const den = d.met.rho * (d.spec?.blade?.fill ?? 0.78) * d.thick, da = TAU / N;
    for (let i = i0; i < i1; i++) { const j = sp > 0 ? i % N : (2 * N - i) % N, e = Math.min(1, Math.min(i - i0, i1 - i) / 9), tgt = C.R[j] + (Math.min(C.R[j], rb * (1 + 0.03 * dm.sin(i * 1.7))) - C.R[j]) * e, q = 0.5 * (C.R[j] * C.R[j] - tgt * tgt) * da * den, rr = (C.R[j] + tgt) / 2; ms += q; gx += q * rr * C.cs[j]; gy += q * rr * C.si[j]; C.R[j] = tgt; b.hard[j] = 0; }
    for (let i = i0 - 2; i < i1 + 2; i++) slope(C, (sp > 0 ? i + N : 2 * N - i) % N); if (ms <= 0) return; const r = Math.sqrt(gx * gx + gy * gy) / ms, th = dm.atan2(gy, gx); this.lose(b, ms, r, th); b.snaps++; b.dent += 1e-4; b.Rm = Math.max(...C.R) + 1e-5;
    this.events.push({ type: 'snap', t: this.t, a: b.id, p: t.p, v: t.v, n: t.nrm, m: ms, h: 0.004, ia: where });
  }
  // Liquid-metal embrittlement: gallium smeared on by a hit soaks into aluminium's grain boundaries and it loses its toughness.
  // Real parts take minutes to hours. Here a few dozen hits do it, so you can watch it happen.
  attack(b, o, t) {
    if (!b.def.ringM || !o.def.ringM || o.def.mat !== o.def.met || o.def.mat.Tm !== 303 || b.def.mat !== b.def.met || !b.def.met.al || t.peak < 60) return; const was = b.lme || 0; b.lme = Math.min(0.97, was + 0.035 + 0.05 * Math.min(1, t.peak / 500));
    if (was < 0.4 && b.lme >= 0.4) this.events.push({ type: 'eaten', t: this.t, a: b.id, p: t.p });
  }
  chip(b, t, where) {
    const m = b.def.mat, h = Math.max(t.h, 5e-4), rp = dm.ip(m.Kc / m.sy, 2) / (2 * Math.PI); if (!(t.h > 0) || m !== b.def.met || m.Kc > 15 || rp > h || t.peak < 9.3e6 * m.Kc * h * Math.sqrt(h)) return;
    const C = b.c, i0 = Math.round(where * N), da = b.def.Rm * TAU / N, w = Math.min(30, 2.5 * h / da), th = b.def.zhi - b.def.zlo, dep = 0.7 * h * Math.min(1, 3 * h / th), W = Math.ceil(w), ms = 2 * h * h * h * m.rho;
    for (let q = -W; q <= W; q++) { const j = (i0 + q + 2 * N) % N, k = Math.max(0, 1 - q * q / (w * w)) * dep; C.R[j] = Math.max(b.def.c.R[j] - 0.003, C.R[j] - k); b.hard[j] = 0; b.dent += k / N; } for (let q = -W - 1; q <= W + 1; q++) slope(C, (i0 + q + 2 * N) % N);
    if (m.brittle && b.cr) for (let k = 0; k < b.cr.length; k++) if (k === Math.floor((b.def.spec.spin < 0 ? 1 - where : where) * b.cr.length) % b.cr.length && b.cr[k] >= 0) b.cr[k] = Math.max(b.cr[k], (m.dice ? 0.12 : 0.35) * h);      // the root of a chip is a ready-made crack
    b.chipM += ms; b.chips++; this.lose(b, ms, C.R[(i0 + N) % N], where * TAU); this.events.push({ type: 'chip', t: this.t, a: b.id, p: t.p, v: t.v, n: t.nrm, m: ms, h, ia: where });
  }
  touch(key, a, b, px, py, pz, nx, ny, nz, Fn, pow, vx, vy, vz, vn) {
    let t = this.pairs[key]; if (!t) t = this.pairs[key] = blank(false); if (!t.on) t.tr = 0;
    if (!t.on) { t.on = true; t.J = 0; t.peak = 0; t.E = 0; t.d = 0; t.wave = this.record && b ? [] : null; t.n0 = this.n; t.a = a.id; t.b = b ? b.id : -1; t.vn = Math.abs(vn); }
    t.J += Fn * this.dt; t.E += pow * this.dt; t.last = this.n; t.d += this.dt; if (t.wave && t.wave.length < 600) t.wave.push(Fn, pow);
    if (Fn > t.peak) { t.peak = Fn; t.p = [px, py, pz]; t.nrm = [nx, ny, nz]; t.v = [vx, vy, vz]; if (b) { t.pa = ci[0] / N; t.pb = ci[1] / N; const s = a.s, q = b.s; t.za = (px - s[X]) * s[A] + (py - s[X + 1]) * s[A + 1] + (pz - s[X + 2]) * s[A + 2] + a.def.zc - a.def.zlo; t.zb = (px - q[X]) * q[A] + (py - q[X + 1]) * q[A + 1] + (pz - q[X + 2]) * q[A + 2] + b.def.zc - b.def.zlo; t.xa = (vx * s[A] + vy * s[A + 1] + vz * s[A + 2]) / 2; t.xb = -(vx * q[A] + vy * q[A + 1] + vz * q[A + 2]) / 2; } }
  }
  flush() {                                               // turn finished touches into events
    for (const k in this.pairs) {
      const t = this.pairs[k]; if (!t.on || (this.n - t.last < 3 && this.n - t.n0 < 72)) continue;
      t.on = false; let dent = 0; if (t.la && this.n - t.last >= 3) { const A = this.bodies[t.a], B = this.bodies[t.b], M = this.law(A.def, B.def); t.da = this.emboss(A, t.va, t.la, M.kp, M.soft ? 1 : 0.5); t.db = this.emboss(B, t.vb, t.lb, M.kp, M.soft ? 1 : 0.5); dent = Math.max(t.da, t.db); t.w = Math.sqrt(t.peak / (Math.PI * M.pc)) * 1e3; if (t.p) {
          this.chip(A, t, t.pa); this.chip(B, t, t.pb); this.attack(A, B, t); this.attack(B, A, t); this.fatigue(A, t, t.pa); this.fatigue(B, t, t.pb);
          for (const q of [A, B]) if (q.def.ringM) q.warm += (t.E + t.Wp) / 2 / (q.def.ringM * q.def.met.cp);
          // adhesive transfer (Archard, k = 1e-3): the softer metal smears onto the harder one
          const so = A.def.mat.sy <= B.def.mat.sy ? A : B, mu = Math.sqrt(A.def.mu * B.def.mu); t.tr = so.def.ringM ? 1e-3 * t.E / mu / (3e6 * so.def.mat.sy) * so.def.mat.rho : 0; so.trM += t.tr; t.trA = so === A ? 1 : 0;
        } }
      if (t.peak < 4) continue; if (this.n - t.last >= 3) { const x = this.bodies[t.a], y = t.b >= 0 ? this.bodies[t.b] : null; if (x.ring && x.active) this.snapPiece(x, t); if (y && y.ring && y.active) this.snapPiece(y, t); }
      const a = this.bodies[t.a], b = t.b >= 0 ? this.bodies[t.b] : null;
      if (b && t.peak > 500 && !t.part && this.flK > 0) for (const q of [a, b]) if (q.mf) for (let i = 0; i < 4; i++) q.mf[i] = Math.max(-1.5e-4 * (i > 1 ? 80 : 1), Math.min(1.5e-4 * (i > 1 ? 80 : 1), q.mf[i] + (this.rand() - 0.5) * (i > 1 ? 4e-4 : 6e-6) * (t.peak / 500 - 0.6)));      // hard knocks leave the plastic seat a touch more crooked
      if (b && t.peak > 40) { a.hits++; b.hits++; if (t.peak > a.peakHit) a.peakHit = t.peak; if (t.peak > b.peakHit) b.peakHit = t.peak; }
      const sl = q => -q.spin * q.def.Rm * t.d * 1e3; this.events.push({ type: b ? 'hit' : 'wall', t: this.t, a: t.a, b: t.b, J: t.J, peak: t.peak, E: t.E, p: t.p, n: t.nrm, v: t.v, ms: t.d * 1e3, wave: t.wave, part: t.part, dent: dent * 1e6, ...(b ? { da: (t.da || 0) * 1e6, db: (t.db || 0) * 1e6, w: t.w || 0.05, za: t.za * 1e3, zb: t.zb * 1e3, sa: sl(a), sb: sl(b), xa: t.xa * t.d * 1e3, xb: t.xb * t.d * 1e3 } : null), tr: (t.tr || 0) * 1e6, trA: t.trA, T: 293 + (t.Tpk || 0), Wp: t.Wp || 0, ia: t.pa, ib: t.pb, metal: b && !t.part ? !(a.def.rubber || b.def.rubber) : false });
    }
  }
  // One 1/24000 s tick. While two blades are within reach of each other the tick is cut into six (144 kHz):
  // same-spin rims close at almost 50 m/s, and a tooth must not travel further than its own edge radius per step.
  step() {
    const B = this.bodies; let near = false;
    for (let i = 0; i < B.length && !near; i++) if (B[i].active) for (let j = i + 1; j < B.length; j++) if (B[j].active && !(B[i].asleep && B[j].asleep)) {
      const s = B[i].s, q = B[j].s, dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], r = B[i].Rm + B[j].Rm + 0.0002; if (dx * dx + dy * dy < r * r) { if ((B[i].ring || B[j].ring) && (s[V] - q[V]) * (s[V] - q[V]) + (s[V + 1] - q[V + 1]) * (s[V + 1] - q[V + 1]) + (s[V + 2] - q[V + 2]) * (s[V + 2] - q[V + 2]) < 0.6 && Math.abs(B[i].spin) + Math.abs(B[j].spin) < 60) continue; near = true; break; }
    }
    if (!near) near = this.nearWall();
    this.hitF = 0; this.wallF = 0; this.av.fill(0); const m = (near ? 6 : 1) * this.fid; this.dt = DT / m;
    for (let k = 0; k < m; k++) this.sub();
    if (m > 1) for (let i = 0; i < this.av.length; i++) this.av[i] /= m;
    this.n++; this.t = this.n * DT; this.floorAng += this.spinFloor * DT;
    if ((this.n & 7) === 0) this.flush();
    if ((this.n & 127) === 0) this.referee(128 * DT);
  }
  nearWall() { if (this.arena.rail) for (const b of this.bodies) if (b.active && b.def.gear) { this.arena.rho(b.s[X], b.s[X + 1], rh); if (Math.abs((this.arena.rail.R - rh[0]) / rh[3] - b.def.gear) < 0.0035) return true; }
    if (this.arena.lid) { const L = this.arena.lid; if (this.ls.on && !this.ls.off) return true; for (const b of this.bodies) if (b.active && b.s[X + 2] + 0.03 > L.zt) return true; }
    const w = this.arena.wall; if (!w) return false;
    for (const b of this.bodies) if (b.active) { this.arena.rho(b.s[X], b.s[X + 1], rh); if (rh[0] + b.def.Rm * rh[3] * 1.1 > w.R) return true; }
    return false;
  }
  // A contact has to begin at the surface. Something already deep on its first step came round a corner, not through the face.
  entering(key, dep) { const t = this.pairs[key]; return dep < 0.0016 || (t && this.n - t.last < 4); }
  sub() {
    const B = this.bodies, dt = this.dt; 
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (!b.active) continue; const s = b.s;
      s[F] = 0; s[F + 1] = 0; s[F + 2] = -b.def.m * this.g; s[T] = 0; s[T + 1] = 0; s[T + 2] = 0; b.bladeT = 0; b.coreT = 0;
      this.floorContact(b); this.walls(b);
    }
    // Wind. A spinning blade drags air round with it; a neighbour sits in that swirl, is pushed sideways and has its near side slowed or helped.
    // Swirl taken as 0.15 of rim speed at the rim, falling as 1/d^2 (an estimate). The push is a few millinewtons at most.
    if (this.rho > 0) for (let i = 0; i < B.length; i++) for (let j = 0; j < B.length; j++) {
      const a = B[i], b = B[j]; if (i === j || !a.active || !b.active || a.spin * a.spin < 1e4) continue; const s = a.s, q = b.s, dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], d2 = dx * dx + dy * dy; if (d2 > 0.0144 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), Ra = a.def.Rm, u = 0.15 * a.spin * Ra * Ra * Ra / d2, f = 0.5 * this.rho * 2 * b.def.Rm * (b.def.zhi - b.def.zlo) * u * Math.abs(u), tq = -0.5 * f * b.def.Rm;
      q[F] -= f * dy / d; q[F + 1] += f * dx / d; q[T] += tq * q[A]; q[T + 1] += tq * q[A + 1]; q[T + 2] += tq * q[A + 2]; b.loss[1] -= (tq * b.spin + f * (dx * q[V + 1] - dy * q[V]) / d) * dt;
    }
    if (this.ls && this.ls.on && !this.ls.off) this.stepLid();
    if (this.wq) this.stepWall();
    if (this.model.Ms > 0) {
      // The stadium is a loose 0.8 kg tray on rubber feet. We ride along in its frame, so its acceleration acts on every top inside.
      const M = this.model.Ms, u = this.su, kf = 4e4, cf = 36, lim = 0.45 * M * this.g; let fx = 0, fy = 0; for (const b of B) if (b.active) { fx -= b.s[F]; fy -= b.s[F + 1]; }
      let tx = -kf * (u[0] - u[4]) - cf * u[2], ty = -kf * (u[1] - u[5]) - cf * u[3]; const tf = Math.sqrt(tx * tx + ty * ty); if (tf > lim) { const q = lim / tf; tx *= q; ty *= q; u[4] = u[0] + (tx + cf * u[2]) / kf; u[5] = u[1] + (ty + cf * u[3]) / kf; }
      const ax = (fx + tx) / M, ay = (fy + ty) / M; u[2] += ax * dt; u[3] += ay * dt; u[0] += u[2] * dt; u[1] += u[3] * dt;
      for (const b of B) if (b.active && b.s[X + 2] > -0.012) { b.s[F] -= b.def.m * ax; b.s[F + 1] -= b.def.m * ay; }
    }
    for (let i = 0; i < this.tops; i++) for (let j = i + 1; j < this.tops; j++) if (B[i].active && B[j].active && ((B[i].def.met.Br || 0) + (B[j].def.met.Br || 0) > 0)) this.magnets(B[i], B[j]);
    for (let i = 0; i < B.length; i++) if (B[i].active) for (let j = i + 1; j < B.length; j++) if (B[j].active) { if (B[i].asleep && B[j].asleep) continue; if (B[i].asleep || B[j].asleep) this.rouse(B[i], B[j]); this.pair(B[i], B[j]); const s = B[i].s, q = B[j].s, dx = q[X] - s[X], dy = q[X + 1] - s[X + 1], dz = q[X + 2] - s[X + 2], l = B[i].Rm + B[j].Rm; if (dx * dx + dy * dy + dz * dz < l * l) this.parts(B[i], B[j]); }
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (!b.active || b.asleep) continue; const s = b.s, d = b.def, im = b.im * dt;
      if (b.md && b.md.on) flexStep(b.md, dt); if (b.jt) { jointStep(b, dt); if (i < this.tops) { this.av[this.tops + 2 + i] += b.jt.A; this.av[this.tops * 2 + 2 + i] += b.jt.B; } b.jt.A = b.jt.B = 0; }
      // air: rotating disc, laminar skin friction plus form drag from the lobes
      const sp = b.spin, as = Math.abs(sp), R = d.Rm;
      if (as > 1) { const Re = as * R * R / AIR_NU, sq = Math.sqrt(Re), G = d.G || 0.5,
        // open air above (von Karman), a rotor-stator gap below (Daily and Nece regimes I and II)
        Cm = (1.935 / sq + Math.max(Math.PI / (G * Re), 1.85 * dm.pow(G, 0.1) / sq) + d.dragK) * this.airK, tq = -0.5 * this.rho * sp * as * R * R * R * R * R * Cm; s[T] += tq * s[A]; s[T + 1] += tq * s[A + 1]; s[T + 2] += tq * s[A + 2]; b.loss[1] -= tq * sp * dt; }
      // a tumbling shard is a small flat plate: about 1.1 dynamic heads on, averaged over its tumbling, half its face
      if (b.ring) { const A2 = d.m / (d.zhi - d.zlo) / (d.mat ? d.mat.rho : 2500) * 0.3 * this.rho * Math.sqrt(s[V] * s[V] + s[V + 1] * s[V + 1] + s[V + 2] * s[V + 2]); s[F] -= A2 * s[V]; s[F + 1] -= A2 * s[V + 1]; s[F + 2] -= A2 * s[V + 2]; }
      s[F] -= s[V] * 2e-4 * this.rho; s[F + 1] -= s[V + 1] * 2e-4 * this.rho; s[F + 2] -= s[V + 2] * 2e-4 * this.rho;
      // lock between blade and core: the core wants to keep turning when the blade is stopped
      if (this.burstsOn && b.id < this.tops && b.alive) {
        const tr = (sp > 0 ? 1 : -1) * (b.coreT * (1 - d.Il * b.iIa) - b.bladeT * d.Il * b.iIa), hold = d.lock * this.lockK * (1 - 0.3 * b.lockPhi);
        // The lock is a ratchet with three clicks. Each click is a ramp: the holding torque climbs to its peak, then the tooth drops into the next notch.
        // Short of the peak it springs back, giving up some of the energy to friction, so only a hard enough twist counts.
        // The core hangs on the blade through a sprung joint with a little play, so a hit makes it rattle at about 1.2 kHz; only torque that gets through can work the lock loose.
        // Twisted the other way it wedges against a solid stop, which gives little back
        const pl = PLAY * Math.max(0.3, this.model.play * b.fit), K = d.Il * 5.6e7, x = b.tw - b.slip; let e = x > pl ? x - pl : x < -pl ? x + pl : 0, Tq = e ? K * e + d.Il * (e < 0 ? 5200 : 1500) * b.tww : 0; const u = b.slip / CLICK, T0 = d.lock * this.lockK, up = T0 * (0.45 + 0.55 * u), dn = 0.35 * T0 * u;
        if (Tq > up) { b.slip += (Tq - up) / (K + 0.55 * T0 / CLICK); Tq = up; if (b.slip >= CLICK) { b.tw -= CLICK; b.slip = 0; b.clicks++; b.lockPhi = b.clicks / 3; this.events.push({ type: 'click', t: this.t, a: b.id, n: b.clicks }); this.av[b.owner] += 260; if (b.clicks >= 3) { this.burst(b); continue; } } }
        else if (b.slip > 0 && Tq < dn) { b.slip = Math.max(0, b.slip - (dn - Tq) / K); if (Tq > 0 || b.slip > 0) Tq = Math.max(Tq, 0); }
        b.tww += (tr - Tq) / d.Il * dt; b.tw += b.tww * dt; if (e) { const q = this.model.play > 0 ? this.tops + 2 + b.owner : b.owner; this.av[q] += Math.min(120, Math.abs(Tq) * 118); }
      }
      s[V] += s[F] * im; s[V + 1] += s[F + 1] * im; s[V + 2] += s[F + 2] * im;
      s[L] += s[T] * dt; s[L + 1] += s[T + 1] * dt; s[L + 2] += s[T + 2] * dt;
      s[X] += s[V] * dt; s[X + 1] += s[V + 1] * dt; s[X + 2] += s[V + 2] * dt;
      if (b.d3) { triax(b, dt); frame(s); }               // half step either side: second order (Strang)
      // exact free rotation of a symmetric top over dt
      const Lm = Math.sqrt(s[L] * s[L] + s[L + 1] * s[L + 1] + s[L + 2] * s[L + 2]) + 1e-15, La = s[L] * s[A] + s[L + 1] * s[A + 1] + s[L + 2] * s[A + 2];
      const h1 = 0.5 * Lm * b.iIt * dt, h2 = 0.5 * La * (b.iIa - b.iIt) * dt, s1 = dm.sin(h1) / Lm, c1 = dm.cos(h1), s2 = dm.sin(h2), c2 = dm.cos(h2);
      const qw = s[Q] * c2 - s[Q + 3] * s2, qx = s[Q + 1] * c2 + s[Q + 2] * s2, qy = s[Q + 2] * c2 - s[Q + 1] * s2, qz = s[Q + 3] * c2 + s[Q] * s2;
      const n2 = 1.5 - 0.5 * (qw * qw + qx * qx + qy * qy + qz * qz);
      qmul(s, c1 * n2, s1 * s[L] * n2, s1 * s[L + 1] * n2, s1 * s[L + 2] * n2, qw, qx, qy, qz);
      if (b.d3) triax(b, dt, true);
      frame(s); omega(b); b.spin = (s[L] * s[A] + s[L + 1] * s[A + 1] + s[L + 2] * s[A + 2]) * b.iIa;
    }
  }
  // A brittle blade has nothing to stop a crack, so it goes to pieces at once. The first crack runs from where it was struck; the others branch off at uneven
  // spacing, more of them in a material that stores more energy than its cracks can use. Every piece leaves at the speed that part of the ring was moving,
  // plus a small shove from the energy let go, and is then a body like any other: it hits walls, floor and tops, and can break again.
  shatter(b, t, where) {
    const s = b.s, d = b.def, sp = d.spec.spin, w = [s[W], s[W + 1], s[W + 2]], n = Math.max(2, (d.met.pcs || 4) + (t.peak > 900 ? 1 : 0) + (this.rand() < 0.4 ? 1 : 0)), a0 = where * TAU; b.broke = true;
    const cut = [0]; for (let i = 0; i < n - 1; i++) cut.push(cut[i] + 0.45 + this.rand()); const all = cut[n - 1] + 0.45 + this.rand(), C = cut.map(v => a0 + v / all * TAU);
    this.events.push({ type: 'shatter', t: this.t, a: b.id, p: [s[X], s[X + 1], s[X + 2]], v: [s[V], s[V + 1], s[V + 2]], w, ax: [s[A], s[A + 1], s[A + 2]], e1: [s[E1], s[E1 + 1], s[E1 + 2]], at: t.p, ia: where, cuts: C.map(v => v / TAU), peak: t.peak, lme: b.lme || 0 });
    this.burst(b, 'Shattered'); const R = b.c.R; for (let i = 0; i < n; i++) this.piece(b, d, R, C[i], i < n - 1 ? C[i + 1] : a0 + TAU, b.id);
  }
  // pieces that have come to rest are held still, though they can be leant on, until something moving comes near
  rouse(a, b) {
    if (a.asleep && b.asleep) return false; const m = a.asleep ? b : a, q = a.asleep ? a : b, s = m.s, o = q.s, dx = s[X] - o[X], dy = s[X + 1] - o[X + 1], r = m.Rm + q.Rm + 0.0004; if (dx * dx + dy * dy > r * r || Math.abs(s[X + 2] - o[X + 2]) > r || s[V] * s[V] + s[V + 1] * s[V + 1] + s[V + 2] * s[V + 2] < 0.0016 && Math.abs(m.spin) < 4) return false; q.asleep = false; q.dozy = 0; return true;
  }
  piece(b, d, R, a0, a1, owner) {
    if (this.bodies.length > 24) return null; const f = fragment(d, R, a0, a1, this.rand), s = b.s, grow = Math.max(1, 6e-4 / f.m); if (grow > 1) { f.m *= grow; f.Ia *= grow; f.It *= grow; f.dI *= grow; }      // crumbs under 0.6 g are given 0.6 g: lighter ones can't be stepped stably
    const I0 = Math.max(1.5e-8, f.m * 1.1e-5); f.Ia = Math.max(f.Ia, I0); if (f.It < I0 * 1.3) f.It = I0 * 1.3; f.dI = Math.min(f.dI, f.It - I0);      // and slivers get at least a pea's resistance to turning
    const p = makeBody(f, this.bodies.length), o = p.s; f.uid = p.def.uid = ++UID; p.owner = owner; p.alive = false; p.piece = 2 + this.bodies.length; p.born = this.n; p.ring = { d, R }; p.R0 = f.c.R; p.warm = 0;
    // where this piece sits in the ring (b may itself be a piece, already turned by nothing: pieces keep the ring's own axes)
    const gx = f.at[0] - (b.ring ? b.def.at[0] : d.cx), gy = f.at[1] - (b.ring ? b.def.at[1] : d.cy), h = f.zc - b.def.zc, rx = s[E1] * gx + s[E2] * gy + s[A] * h, ry = s[E1 + 1] * gx + s[E2 + 1] * gy + s[A + 1] * h, rz = s[E1 + 2] * gx + s[E2 + 2] * gy + s[A + 2] * h, l = Math.sqrt(rx * rx + ry * ry + rz * rz) + 1e-9, k = 0.4 + 0.9 * this.rand();
    for (let i = Q; i < W + 3; i++) o[i] = s[i]; o[X] = s[X] + rx; o[X + 1] = s[X + 1] + ry; o[X + 2] = s[X + 2] + rz + 0.0002;
    o[V] = s[V] + s[W + 1] * rz - s[W + 2] * ry + rx / l * k; o[V + 1] = s[V + 1] + s[W + 2] * rx - s[W] * rz + ry / l * k; o[V + 2] = s[V + 2] + s[W] * ry - s[W + 1] * rx + (this.rand() - 0.3) * 0.8;
    const wx = s[W] + (this.rand() - 0.5) * 90, wy = s[W + 1] + (this.rand() - 0.5) * 90, wz = s[W + 2] + (this.rand() - 0.5) * 60, wa = wx * o[A] + wy * o[A + 1] + wz * o[A + 2]; for (let i = 0; i < 3; i++) o[L + i] = f.It * [wx, wy, wz][i] + (f.Ia - f.It) * wa * o[A + i];
    omega(p); p.spin = wa; this.bodies.push(p); return p;
  }
  // a piece that lands hard enough snaps again across its middle
  snapPiece(b, t) {
    const d = b.def, m = d.mat, w = d.a1 - d.a0, L = d.Rm * 2, I = Math.max(0.003, L * 0.35), sig = 1.5 * t.peak * L / (d.thick * I * I) * 1e-6 / 4; if (w < 0.55 || this.bodies.length > 22 || sig < (m.ft || 1e9) * (0.8 + 0.5 * this.rand())) return;
    const q = b.ring, mid = d.a0 + w * (0.38 + 0.24 * this.rand()); b.active = false; const x = this.piece(b, q.d, q.R, d.a0, mid, b.owner), y = this.piece(b, q.d, q.R, mid, d.a1, b.owner); if (!x || !y) { b.active = !x && !y; }
    for (const p of [x, y]) if (p) p.pieceOf = b.id; this.events.push({ type: 'crackle', t: this.t, a: b.owner, p: t.p, v: [b.s[V], b.s[V + 1], b.s[V + 2]], peak: t.peak });
  }
  burst(b, how = 'Burst') {
    const s = b.s, d = b.def; b.active = false; this.kill(b, how);
    d.pieces.forEach((pd, k) => {
      const hub = !k && b.broke; if (hub) pd = d.hub;                  // blade gone: the plastic it was moulded round is left
      const p = makeBody(pd, this.bodies.length), o = p.s; p.owner = b.id; p.alive = false; if (!k && !hub) { p.cr = b.cr; p.warm = b.warm; } p.R0 = hub ? p.c.R : b.R0; p.piece = k; p.hub = hub; p.born = this.n; if (!k && !hub) { p.c = b.c; p.hard = b.hard; p.Rm = b.Rm; }
      for (let i = Q; i < W + 3; i++) o[i] = s[i];
      const h = pd.zc - d.zc, gx = pd.cx - d.cx, gy = pd.cy - d.cy, rx = s[A] * h + s[E1] * gx + s[E2] * gy, ry = s[A + 1] * h + s[E1 + 1] * gx + s[E2 + 1] * gy, rz = s[A + 2] * h + s[E1 + 2] * gx + s[E2 + 2] * gy;
      const kick = k ? -0.22 : 0.22 * d.pieces[1].m / d.pieces[0].m, side = this.rand() * TAU, sv = k ? 0.5 : 0.5 * d.pieces[1].m / d.pieces[0].m;   // equal and opposite: the spring energy of the lock
      o[X] = s[X] + rx; o[X + 1] = s[X + 1] + ry; o[X + 2] = s[X + 2] + rz + (k ? 0 : 0.0005);
      o[V] = s[V] + s[W + 1] * rz - s[W + 2] * ry + s[A] * kick + dm.cos(side) * sv; o[V + 1] = s[V + 1] + s[W + 2] * rx - s[W] * rz + s[A + 1] * kick + dm.sin(side) * sv; o[V + 2] = s[V + 2] + s[A + 2] * kick + 0.28;
      const wx = s[W] + (this.rand() - 0.5) * 30, wy = s[W + 1] + (this.rand() - 0.5) * 30, wz = s[W + 2], wa = wx * o[A] + wy * o[A + 1] + wz * o[A + 2];
      for (let i = 0; i < 3; i++) o[L + i] = pd.It * [wx, wy, wz][i] + (pd.Ia - pd.It) * wa * o[A + i];
      omega(p); p.spin = wa; this.bodies.push(p);
    });
    this.events.push({ type: 'burst', t: this.t, a: b.id, p: [s[X], s[X + 1], s[X + 2]] });
  }
  kill(b, how) { if (!b.alive) return; b.alive = false; b.fin = how; b.finT = this.t; this.events.push({ type: 'out', how, t: this.t, a: b.id, p: [b.s[X], b.s[X + 1], b.s[X + 2]] }); }
  referee(dt) {
    // last resort: a loose part going faster than anything here could throw it is a numerical accident, so it leaves the battle
    for (const b of this.bodies) if (b.piece != null && b.active) { const s = b.s; if (!(s[V] * s[V] + s[V + 1] * s[V + 1] + s[V + 2] * s[V + 2] < 8100)) { b.active = false; for (let i = V; i < V + 3; i++) s[i] = 0; for (let i = L; i < L + 3; i++) s[i] = 0; for (let i = W; i < W + 3; i++) s[i] = 0; b.spin = 0; for (let i = X; i < X + 3; i++) if (!isFinite(s[i])) s[i] = -1; } }
    for (const b of this.bodies) if (b.ring && b.active && !b.asleep) { const s = b.s, old = this.n - b.born > 9 * RATE, still = s[V] * s[V] + s[V + 1] * s[V + 1] + s[V + 2] * s[V + 2] < (old ? 0.0036 : 0.0009) && s[W] * s[W] + s[W + 1] * s[W + 1] + s[W + 2] * s[W + 2] < (old ? 60 : 6); b.dozy = still ? (b.dozy || 0) + 1 : 0; if (b.dozy > 14) { b.asleep = true; for (let i = V; i < V + 3; i++) s[i] = 0; for (let i = L; i < L + 3; i++) s[i] = 0; for (let i = W; i < W + 3; i++) s[i] = 0; b.spin = 0; } }
    let alive = 0, last = null;
    for (let i = 0; i < this.tops; i++) {
      const b = this.bodies[i], s = b.s; b.tilt = dm.acos(Math.max(-1, Math.min(1, s[A + 2])));
      if (b.alive) {
        this.arena.rho(s[X], s[X + 1], rh);
        if (b.over && s[X + 2] > this.arena.lid.z(Math.min(rh[0], this.arena.R)) + 0.006) this.kill(b, 'Fly out');
        else if (rh[0] > this.arena.outR || s[X + 2] < -0.012) this.kill(b, 'Ring out');
        else { const down = s[A + 2] < 0.62 || Math.abs(b.spin) < 14; b.downT = down ? b.downT + dt : Math.max(0, b.downT - dt); if (b.downT > (s[A + 2] < 0.3 ? 0.15 : 0.45)) this.kill(b, 'Spin out'); }
      }
      if (b.alive) { alive++; last = b; }
    }
    for (const b of this.bodies) if (b.active && b.s[X + 2] < -0.4) b.active = false;
    if (!this.over && this.tops > 1 && alive <= 1) this.over = { winner: last ? last.id : -1, t: this.t, how: this.lastHow() };
    if (!this.over && this.tops === 1 && alive === 0) this.over = { winner: -1, t: this.t, how: this.bodies[0].fin };
  }
  lastHow() { let h = '', t = -1; for (let i = 0; i < this.tops; i++) { const b = this.bodies[i]; if (b.fin && b.finT >= t) { t = b.finT; h = b.fin; } } return h; }
  energy() { let e = 0; for (const b of this.bodies) if (b.active) { const s = b.s; e += 0.5 * b.def.m * (dm.ip(s[V], 2) + dm.ip(s[V + 1], 2) + dm.ip(s[V + 2], 2)) + 0.5 * (s[L] * s[W] + s[L + 1] * s[W + 1] + s[L + 2] * s[W + 2]) + b.def.m * this.g * s[X + 2]; } return e; }
  run(n) { for (let i = 0; i < n; i++) this.step(); }
}
Sim.prototype.dt = DT;
const dn = new Float64Array(N), hd = new Float32Array(N), blank = v => ({ on: false, J: 0, peak: 0, E: 0, n0: 0, last: -9, dp: 0, Wp: 0, ...(v ? { va: new Float32Array(N), vb: new Float32Array(N), la: [], lb: [] } : {}) });
function mark(F, list, i, f) { if (f <= 1 || f <= F[i]) return; if (F[i] === 0) list.push(i); F[i] = f; }
function slope(C, i) { const dr = (C.R[(i + 1) % N] - C.R[(i + N - 1) % N]) / (2 * TAU / N), l = Math.sqrt(C.R[i] * C.R[i] + dr * dr); C.nx[i] = (C.R[i] * C.cs[i] + dr * C.si[i]) / l; C.ny[i] = (C.R[i] * C.si[i] - dr * C.cs[i]) / l; }
const zc_ = new Map(), zE = e => { let z = zc_.get(e); if (z === undefined) zc_.set(e, z = zeta(e)); return z; };
const C8 = Array.from({ length: 8 }, (_, k) => dm.cos(k * TAU / 8));
const PITCH = 0.0024, TOOTH = 0.0008;
const PLAY = 0.010, CLICK = 0.1;                                       // radians: free play in the joint, and travel of one click (three make about 17 degrees)
function pzAdd(x, y, z, w, q) {
  c[1] += w * (q[X] + x * q[E1] + y * q[E2] + z * q[A]); c[2] += w * (q[X + 1] + x * q[E1 + 1] + y * q[E2 + 1] + z * q[A + 1]); c[3] += w * (q[X + 2] + x * q[E1 + 2] + y * q[E2 + 2] + z * q[A + 2]);
}

// ---- arenas ---------------------------------------------------------------
// An arena is a floor profile h(rho) swept along an outline. rho(x,y) is a generalised radius whose level sets are
// circles, ovals or rounded polygons, so floor, wall and rail all follow the same shape and stay analytic.
export const SHAPES = {
  round: { name: 'Round' }, oval: { name: 'Oval' }, tri: { name: 'Triangle', n: 3, in: 0.80 }, square: { name: 'Square', n: 4, in: 0.88 }, hex: { name: 'Hexagon', n: 6, in: 0.94 },
};
function outline(id) {
  if (id === 'oval') return (x, y, o) => { const a = 1.18, b = 0.86, u = x / (a * a), v = y / (b * b), r = Math.sqrt(x * u + y * v) + 1e-12; o[0] = r; o[1] = u / r; o[2] = v / r; o[3] = Math.sqrt(u * u + v * v) / r; };
  const S = SHAPES[id]; if (!S.n) return (x, y, o) => { const r = Math.sqrt(x * x + y * y) + 1e-12; o[0] = r; o[1] = x / r; o[2] = y / r; o[3] = 1; };
  // smooth maximum (8-norm) of the distances to n edges
  const n = S.n, C = [], D = [], k = 1 / S.in; for (let i = 0; i < n; i++) { const a = Math.PI / 2 + i * TAU / n; C.push(dm.cos(a) * k); D.push(dm.sin(a) * k); }
  return (x, y, o) => {
    let s = 1e-40, gx = 0, gy = 0;
    for (let i = 0; i < n; i++) { const q = x * C[i] + y * D[i]; if (q > 0) { const q2 = q * q, q4 = q2 * q2, q7 = q4 * q2 * q; s += q7 * q; gx += q7 * C[i]; gy += q7 * D[i]; } }
    const r = Math.sqrt(Math.sqrt(Math.sqrt(s))), f = r / s; o[0] = r; o[1] = gx * f; o[2] = gy * f; o[3] = Math.sqrt(gx * gx + gy * gy) * f + 1e-12;
  };
}
// Floor profiles are piecewise-linear slopes [mm, slope], integrated exactly.
export const FLOORS = {
  bowl:  { name: 'Bowl', note: 'Slopes down to the middle from everywhere, so nobody sits out the fight.', R: 134, k: [[0, 0], [10, .095], [29, .18], [63, .24], [94, .285], [134, .325], [400, .325]] },
  ridge: { name: 'Ridged dish', note: 'Shallow middle, banked ridge, flat shelf outside it.', R: 176, k: [[0, 0], [60, .05], [100, .12], [134, .44], [148, .06], [180, .05], [400, .05]] },
  dish:  { name: 'Smooth dish', note: 'One continuous curve up to the wall.', R: 165, k: [[0, 0], [60, .07], [120, .20], [165, .42], [400, .42]] },
  // Three built to published measurements of real stadiums (battle zone, ridge and exit sizes from fan wikis, ridge heights from calipers). Slopes between those points are judged from photos.
  rail3: { name: 'Tournament dish', note: '36.5 cm across. A 3 mm ridge at 21 cm keeps the centre and the rail apart.', R: 182, k: [[0, 0], [30, .035], [70, .085], [95, .13], [98, .50], [103, .50], [107, .05], [140, .10], [172, .20], [182, .26], [400, .26]] },
  three: { name: 'Classic three-wall dish', note: '34 cm across, 3 cm deep, with a low ridge at 25 cm.', R: 170, k: [[0, 0], [30, .05], [80, .13], [116, .20], [119, .52], [123, .52], [128, .16], [150, .30], [170, .50], [400, .50]] },
  small: { name: 'Compact dish', note: '28 cm across with a ridge at 21 cm, so there is hardly any shelf.', R: 140, k: [[0, 0], [30, .045], [70, .11], [95, .16], [98, .50], [103, .50], [107, .10], [140, .24], [400, .24]] },
  crater:{ name: 'Crater', note: 'A central dome pushes everyone into one trench.', R: 165, k: [[0, 0], [45, -.17], [85, 0], [120, .20], [165, .55], [400, .55]] },
  flat:  { name: 'Near flat', note: 'Almost no pull to the middle.', R: 140, k: [[0, 0], [140, .05], [400, .05]] },
};
export const ARENA_PRESETS = {
  tourney:   { name: 'Tournament', note: 'To scale: 44 cm square, toothed rail, wide middle exit and two corner exits.', shape: 'round', floor: 'rail3', rail: true, pockets: 5, mouth: 1, wall: 42, lid: true, hole: 270, dome: 14, frame: 215, back: 20, tray: 50, depth: 1, rpm: 0 },
  classic:   { name: 'Classic Three', note: 'To scale: three walls, three open gaps, no lid. Ring-outs happen.', shape: 'round', floor: 'three', rail: false, pockets: 6, mouth: 1, wall: 36, depth: 1, rpm: 0 },
  compact:   { name: 'Compact', note: 'To scale: 38 cm square, 28 cm floor, rail and no cover. Things fly out.', shape: 'round', floor: 'small', rail: true, pockets: 5, mouth: .62, wall: 30, frame: 190, back: 36, tray: 74, depth: 1, rpm: 0 },
  basin:     { name: 'The Basin', note: 'Rounded square bowl. The corners keep throwing tops back into the middle.', shape: 'square', floor: 'bowl', rail: false, pockets: 1, mouth: .5, wall: 42, lid: true, depth: 1, rpm: 0 },
  overdrive: { name: 'Overdrive', note: 'Toothed rail that slings geared tips.', shape: 'round', floor: 'bowl', rail: true, pockets: 1, mouth: .5, wall: 42, lid: true, depth: 1, rpm: 0 },
  delta:     { name: 'Delta', note: 'Triangle. Long straights, violent corners.', shape: 'tri', floor: 'ridge', rail: true, pockets: 0, wall: 42, lid: true, depth: 1, rpm: 0 },
  hex:       { name: 'Hex Cage', note: 'Six plates round a bowl.', shape: 'hex', floor: 'bowl', rail: false, pockets: 0, wall: 42, lid: true, depth: 1, rpm: 0 },
  crater:    { name: 'Crater', note: 'A dome in the middle, one shared trench.', shape: 'round', floor: 'crater', rail: false, pockets: 0, wall: 38, lid: true, depth: 1, rpm: 0 },
  velodrome: { name: 'Velodrome', note: 'Oval, railed all the way round.', shape: 'oval', floor: 'bowl', rail: true, pockets: 0, wall: 42, lid: true, depth: 1, rpm: 0 },
  court:     { name: 'Pit', note: 'Triangular bowl, no way out. The most hits of any arena.', shape: 'tri', floor: 'bowl', rail: false, pockets: 0, wall: 42, lid: true, depth: 1, rpm: 0 },
  ring:      { name: 'Round Bowl', note: 'Plain and round. Fast tops circle the wall and wait.', shape: 'round', floor: 'bowl', rail: false, pockets: 1, mouth: .5, wall: 42, lid: true, depth: 1, rpm: 0 },
  turntable: { name: 'Turntable', note: 'The floor turns at 78 rpm.', shape: 'round', floor: 'bowl', rail: false, pockets: 0, wall: 38, lid: true, depth: .8, rpm: 78 },
  oldschool: { name: 'Old School', note: 'No lid, three wide exits. Expect ring-outs.', shape: 'round', floor: 'bowl', rail: true, pockets: 3, wall: 42, depth: 1, rpm: 0 },
  sumo:      { name: 'Sumo Table', note: 'No walls, just a low kerb.', shape: 'round', floor: 'bowl', rail: false, pockets: 0, wall: 0, kerb: 6, depth: 0.7, rpm: 0 },
};
const POCKETS = [[], [[-90, 46]], [[-90, 38], [90, 38]], [[-90, 44], [-28, 26], [-152, 26]], [[-90, 26], [0, 26], [90, 26], [180, 26]], [[-90, 62], [-37, 36], [-143, 36]], [[-90, 52], [30, 52], [150, 52]]];      // the last two: three exits along one side, and three walls with three gaps
export function makeArena(cfg) {
  if (typeof cfg === 'string') cfg = ARENA_PRESETS[cfg]; const F = FLOORS[cfg.floor], K = [], dep = cfg.depth ?? 1; let h = 0;
  F.k.forEach(([r, s], i) => { const x = r * 1e-3, y = s * dep, n = F.k[i + 1]; K.push([x, h, y, n ? (n[1] * dep - y) / ((n[0] - r) * 1e-3) : 0]); if (n) h += (y + n[1] * dep) / 2 * (n[0] - r) * 1e-3; });
  const n = K.length, prof = (r, o) => { let i = 1; while (i < n && r > K[i][0]) i++; const k = K[i - 1], u = r - k[0]; o[0] = k[1] + u * (k[2] + 0.5 * k[3] * u); o[1] = k[2] + k[3] * u; };
  const R = F.R * 1e-3, rho = outline(cfg.shape), t = new Float64Array(4), e = [0, 0], open = !(cfg.wall > 0), tray = cfg.frame ? cfg.tray * 1e-3 : 0.077; prof(R, e); const hR = e[0];
  const gap = !open && cfg.pockets ? POCKETS[cfg.pockets].map(([a, w]) => { const q = w * (cfg.mouth ?? 1); return [(a - q / 2) * deg, q * deg]; }) : null;
  const floor = (x, y, o) => {
    rho(x, y, t); const r = t[0], gx = t[1], gy = t[2];
    if (r > R) {
      if (open) { o[0] = x * x + y * y > 3.1 ? -1 : BENCH; o[1] = o[2] = 0; return; }
      if (gap) {                                          // behind the wall line there is only the pocket floor
        let hole = r > R + 0.003;
        if (!hole) { const a = dm.atan2(y, x); for (const q of gap) { let d = a - q[0]; d -= Math.floor(d / TAU) * TAU; if (d < q[1]) { hole = true; break; } } }
        if (hole) { o[0] = r > R + tray ? (x * x + y * y > 3.1 ? -1 : BENCH) : -0.045; o[1] = o[2] = 0; return; }
      }
    }
    prof(r, o); if (open && !cfg.kerb && r > R - 0.008) { const v = (r - R + 0.008) / 0.008; o[0] -= 0.0012 * v * v * v; o[1] -= 0.0036 * v * v / 0.008; }
    const d = o[1]; o[1] = d * gx; o[2] = d * gy;
  };
  const polar = (a, r) => { rho(dm.cos(a), dm.sin(a), t); return r / t[0]; };       // distance from centre to the outline rho = r along angle a
  const posts = []; if (gap) for (const g of gap) for (let k = 0; k < 2; k++) { const a = g[0] + k * g[1] + (k ? 1 : -1) * 0.004 / R, q = polar(a, R + 0.004); posts.push([dm.cos(a) * q, dm.sin(a) * q]); }
  const railR = { bowl: 0.098, ridge: 0.121, dish: 0.122, crater: 0.118, flat: 0.112, rail3: 0.166, small: 0.126, three: 0.155 }[cfg.floor];
  // A clear dome resting on the wall, with a round launch opening. Height above the wall: H (1 - (rho / R)^2).
  const lid = !open && cfg.lid ? { clip: cfg.clip ?? 25, H: (cfg.dome ?? 34) * 1e-3, ro: Math.min(R * 0.9, (cfg.hole ?? 170) * 5e-4), zt: hR + cfg.wall * 1e-3 } : null; if (lid) lid.z = r => lid.zt + lid.H * (1 - r * r / (R * R)), lid.zo = lid.z(lid.ro);
  const rail = cfg.rail ? { R: railR, h: 0.005, gap: gap ? [[(-90 - (15 + 19 * (cfg.mouth ?? 1))) * deg, (30 + 38 * (cfg.mouth ?? 1)) * deg]] : null, guides: [] } : null;
  // where the rail stops for the main exit, two low dividers run out from its ends to the exit posts, so the outer shelf isn't a racetrack
  if (rail && gap) { const g = rail.gap[0]; for (const [a, k] of [[g[0], 0], [g[0] + g[1], 1]]) { const r = polar(a, railR), P = posts[k]; rail.guides.push([dm.cos(a) * r, dm.sin(a) * r, P[0], P[1], k]); } }
  return {
    lid, cfg, R, tray, prof, rho, floor, gap, posts, polar, open, kerb: open && cfg.kerb ? hR + cfg.kerb * 1e-3 : 0, steep2: 0.0064, hR, outR: open ? R + 0.004 : R + 0.014, floorW: cfg.shape === 'round' ? (cfg.rpm || 0) * TAU / 60 : 0,
    wall: open ? null : { R, top: hR + cfg.wall * 1e-3, lip: hR + 0.008 }, rail,
  };
}
const deg = Math.PI / 180, BENCH = -0.0475;                // the bench top the stadium stands on
// Opening positions: evenly spaced, thrown inwards at an angle, the way two players launch across a stadium.
export const LV = [0.2, 0.3];
export function openers(n, arena, r, opt = {}) {
  // hand scatter: skill 1 is a practised player (about 3% in speed, a degree or two of lean, tens of milliseconds between releases)
  const out = [], base = opt.angle ?? (r() * 360), k = opt.scatter ?? 1, g = () => (r() + r() + r() + r() - 2) * 1.73;
  for (let i = 0; i < n; i++) {
    const a = (base + i * 360 / n + (r() - 0.5) * 24) * deg, rad = Math.min(arena.polar(a, arena.R) * (0.40 + r() * 0.1), arena.lid ? Math.max(0.02, arena.polar(a, arena.lid.ro) - 0.029) : 9);      // with a lid on, launches go in through the opening
    const aim = a + Math.PI + (r() - 0.5) * 1.3 + (opt.swirl ?? 0.75), sp = (LV[0] + r() * LV[1]) * (arena.open ? 0.4 : 1);
    out.push({ x: dm.cos(a) * rad, y: dm.sin(a) * rad, z: 0.022 + r() * 0.012 + Math.abs(g()) * 0.02 * k, vx: dm.cos(aim) * sp, vy: dm.sin(aim) * sp, vz: -0.3, tilt: Math.abs((opt.tilt ?? 1.5) + g() * 0.8 * k), dir: r() * 360, phase: r() * TAU, rpm: (opt.rpm ?? 10000) * (1 + 0.03 * k * g()) });
  }
  return out;
}
