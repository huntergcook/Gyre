// Headless experiments. Pure functions: used by worker.js in the page and by the node scripts.
import { build, clone, METALS, launcherRpm, PRESETS } from './parts.js';
import { solveModes } from './modes.js';
import { hot, Sim, makeArena, openers, rng, contactModel, RATE, MODEL, jointE } from './physics.js';
const TAU = Math.PI * 2;
export const FREE = { rho: (x, y, o) => { o[0] = Math.hypot(x, y) + 1e-9; o[1] = x / o[0]; o[2] = y / o[0]; o[3] = 1; }, floor: (x, y, o) => { o[0] = o[1] = o[2] = 0; }, wall: null, outR: 99, steep2: 1e9, R: 1 };

// One whole battle. launch: {rpm, tilt, equal} equal=true gives both tops the same rpm instead of the same launcher.
export function battle({ specs, arena, env = {}, launch = {}, seed = 1, limit = 240, trace = 0 }) {
  const defs = specs.map(s => build(s)), ar = makeArena(arena), s = new Sim(defs, ar, { ...env, seed }), r = rng(seed * 7919 + 13);
  openers(defs.length, ar, r, launch).forEach((o, i) => s.launch(i, { ...o, rpm: (launch.equal ? o.rpm : launcherRpm(defs[i], o.rpm, launch.kind)) * (specs[i].power ?? 1) }));
  let peak = 0, vmax = 0; const log = [];
  while (!s.over && s.t < limit) { s.run(1200); for (const e of s.events) if (e.type === 'hit' && e.peak > peak) peak = e.peak; s.events.length = 0; if (trace) log.push(s.bodies.slice(0, defs.length).map(b => b.spin)); }
  return { winner: s.over ? s.over.winner : -1, how: s.over ? s.over.how : 'Time', t: s.t, peak, tops: s.bodies.slice(0, defs.length).map(b => ({ hits: b.hits, peak: b.peakHit, loss: [...b.loss], spin: b.spin, fin: b.fin })), log };
}

// One top alone in an empty dish: seconds until it falls. Used to match the model to a real top on your table.
export function solo({ spec, arena, env = {}, rpm, limit = 900 }) { const d = build(spec), ar = makeArena(arena), s = new Sim([d], ar, { ...env, bursts: false }); s.launch(0, { rpm, tilt: 1, x: 0.01, y: 0, z: 0.004 }); while (s.bodies[0].alive && s.t < limit) s.run(4800); return { t: s.bodies[0].finT || s.t, how: s.bodies[0].fin }; }

// Two tops meet once in free space at a set closing speed and offset. Averages over spin phase.
export function impact({ a, b, v = 1, offset = 0, rpm = 9000, n = 32, fid = 2, env = {}, wave = false }) {
  const da = build(a), db = build(b), acc = { dv: 0, spinA: 0, spinB: 0, loss: 0, peak: 0, ms: 0, up: 0, out: 0 }; let best = null, m = 0;
  for (let k = 0; k < n; k++) {
    const s = new Sim([da, db], FREE, { ...env, g: 0, rho: 0, bursts: false, fid, record: wave }), gap = (da.Rm + db.Rm) / 2 + 0.0015, zA = da.zc - (da.zlo + da.zhi) / 2, zB = db.zc - (db.zlo + db.zhi) / 2;
    s.launch(0, { rpm: launcherRpm(da, rpm), x: -gap, y: offset * 1e-3, z: 1 - da.zc + zA, vx: v / 2, phase: k / n * TAU * 1.618 });
    s.launch(1, { rpm: launcherRpm(db, rpm), x: gap, y: 0, z: 1 - db.zc + zB, vx: -v / 2, phase: k / n * TAU * 2.414 });
    const e0 = s.energy(), w = s.bodies.map(q => Math.abs(q.spin)); let last = 0, hit = 0;
    while (s.t < 0.06) { s.step(); for (const e of s.events) if (e.type === 'hit') { last = s.t; if (e.peak > hit) hit = e.peak; if (!best || e.peak > best.peak) best = e; } s.events.length = 0; if (last && s.t - last > 0.006) break; }
    if (!last) continue; m++; const A = s.bodies[0], B = s.bodies[1];
    acc.spinA += (w[0] - Math.abs(A.spin)) * 9.549; acc.spinB += (w[1] - Math.abs(B.spin)) * 9.549; acc.loss += e0 - s.energy(); acc.peak += hit;
    acc.dv += Math.hypot(B.s[3] + v / 2, B.s[4]); acc.up += B.s[5]; acc.out += Math.hypot(A.s[3] - v / 2, A.s[4]);
  }
  for (const k in acc) acc[k] /= m || 1; return { ...acc, n: m, best };
}

// ---- validation -----------------------------------------------------------
export function validate(id) { return CHECKS[id](); }
const S = i => clone(PRESETS[i]), row = (name, theory, got, unit, note, tol = 0.03) => ({ name, theory, got, unit, note, err: Math.abs(got - theory) / (Math.abs(theory) || 1), pass: Math.abs(got - theory) <= tol * (Math.abs(theory) || 1) });
const wrap = k => k > Math.PI ? k - TAU : k < -Math.PI ? k + TAU : k;
export const CHECKS = {
  flexing() {                                               // no friction, no denting, no damping: closing energy = rebound energy + ringing
    const sp = S(2); sp.blade.metal = 'lead'; sp.blade.depth = 1e-3; const d = build(sp), D = { ...d, mat: { ...d.mat, sy: 1e5 } }, s = new Sim([D, D], FREE, { g: 0, rho: 0, mu: 1e-9, fid: 4, flaws: 0, model: { loss: 0.9999, jointE: 1 } }); s.launch(0, { rpm: 0, x: -0.026, y: 0, z: 1, vx: 1 }); s.launch(1, { rpm: 0, x: 0.026, y: 0, z: 1, vx: -1 }); for (const b of s.bodies) if (b.md) b.md.z = 0; const e0 = s.energy() - s.bodies.reduce((a, b) => a + b.def.m * 0, 0); s.run(2400);
    return row('Energy shared with a ringing blade and its loose core', e0 * 1e3, (s.energy() + s.bodies.reduce((a, b) => a + (b.md?.E || 0) + (b.jt ? jointE(b) : 0), 0)) * 1e3, 'mJ', 'Head-on elastic hit: motion, vibration and loose parts, before and after', 0.02);
  },
  ringing() {                                               // reference: 20,448-unknown quadratic solid elements, same outline and metal
    const m = solveModes(S(2).blade, 1); return row('Lowest ringing tone, Halo in zinc', 5.06, m[0].f / 1e3, 'kHz', '3D solid finite-element model of the same shape', 0.05);
  },
  breaking() {                                              // a tooth leaves with the velocity it had: nothing is gained or lost
    const d = build(S(4)), s = new Sim([d], FREE, { g: 0, rho: 0, flaws: 0 }); s.launch(0, { rpm: 9000, tilt: 5, x: 0, y: 0, z: 1, vx: 0.4 }); s.run(100); const b = s.bodies[0], q = b.s, D = b.def, r = 0.022, th = 1.1, dm = 2e-3, zb = (D.zlo + D.zhi) / 2 - D.zc, P0 = D.m * q[3], c = [r * Math.cos(th) - D.cx, r * Math.sin(th) - D.cy, zb], R = [0, 1, 2].map(i => q[13 + i] * c[0] + q[16 + i] * c[1] + q[19 + i] * c[2]), v = q[3] + q[23] * R[2] - q[24] * R[1];
    s.lose(b, dm, r, th); return row('Momentum when a tooth breaks off', P0 * 1e3, (D.m * q[3] + dm * v) * 1e3, 'g m/s', 'Top plus tooth, before and after', 1e-6);
  },
  nutation() {
    const d = build(S(1)), s = new Sim([d], FREE, { g: 0, rho: 0 }); s.launch(0, { rpm: 9000, x: 0, y: 0, z: 1 }); const q = s.bodies[0].s; q[6] += 0.3 * q[8]; s.run(1);
    const Lm = Math.hypot(q[6], q[7], q[8]), u = [q[6] / Lm, q[7] / Lm, q[8] / Lm]; let e = [u[2], 0, -u[0]]; const l = Math.hypot(...e); e = e.map(v => v / l); const f = [u[1] * e[2], u[2] * e[0] - u[0] * e[2], -u[1] * e[0]];
    let a = 0, p = null; for (let i = 0; i < 12000; i++) { s.step(); const w = Math.atan2(q[19] * f[0] + q[20] * f[1] + q[21] * f[2], q[19] * e[0] + q[20] * e[1] + q[21] * e[2]); if (p !== null) a += wrap(w - p); p = w; }
    return row('Free nutation rate', Lm / d.It, Math.abs(a) / (11999 / RATE), 'rad/s', 'Exact solution |L| / It for a torque-free symmetric rotor', 0.001);
  },
  euler() {                                                 // triaxial body: energy and |L| both constant
    const d = build(S(5)), s = new Sim([d], FREE, { g: 0, rho: 0 }); s.launch(0, { rpm: 9000, x: 0, y: 0, z: 1 }); const q = s.bodies[0].s; q[6] += 0.4 * q[8]; s.run(1); const e0 = s.energy(); let lo = e0, hi = e0; for (let i = 0; i < 2000; i++) { s.run(12); const e = s.energy(); if (e < lo) lo = e; if (e > hi) hi = e; }
    return row('Two-lobe rotor, energy held over 1 s', 1, 1 - (hi - lo) / e0, '', 'Unequal transverse inertia, torque free (Euler equations)', 0.002);
  },
  precession() {
    const d = build(S(2)), s = new Sim([d], FREE, { flaws: 0, rho: 0, mu: 0 }), q = s.bodies[0].s, w = 6000 * TAU / 60, l = d.zc - 0.0007; s.launch(0, { rpm: 6000, tilt: 8, x: 0, y: 0, z: 0 }); s.run(4800);
    let a = 0, p = Math.atan2(q[20], q[19]); for (let i = 0; i < 3000; i++) { s.run(24); const n = Math.atan2(q[20], q[19]); a += wrap(n - p); p = n; }
    const mgl = d.m * 9.81 * l, c = Math.cos(8 * Math.PI / 180), J = d.It, H = d.Ia * w, exact = (H - Math.sqrt(H * H - 4 * J * mgl * c)) / (2 * J * c);
    return row('Gravity precession', exact, Math.abs(a) / 3, 'rad/s', 'Slow root of It W^2 cos t - Ia w W + m g l = 0', 0.02);
  },
  sleeping() {
    const d = build(S(2)), l = d.zc - 0.0007, th = 2 * Math.sqrt(d.m * 9.81 * l * d.It) / d.Ia * 60 / TAU;
    const falls = rpm => { const s = new Sim([d], FREE, { rho: 0, mu: 0, flaws: 0 }); s.launch(0, { rpm, tilt: 0.05, x: 0, y: 0, z: 0 }); let m = 1; for (let i = 0; i < 500; i++) { s.run(120); m = Math.min(m, s.bodies[0].s[21]); } return Math.acos(m) > 0.02; };
    let a = th * 0.5, b = th * 1.5; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (falls(m)) a = m; else b = m; }
    return row('Topple threshold', th, (a + b) / 2, 'rpm', 'Sleeping-top criterion w = 2 sqrt(m g l It) / Ia, for a perfectly balanced top', 0.05);
  },
  bounce() {
    const sp = S(2); sp.blade.depth = 1e-3; const d = build(sp), s = new Sim([d, d], FREE, { g: 0, rho: 0, mu: 1e-9, fid: 4, model: { loss: 0.999, flex: 0, play: 0 } }), M = contactModel(d.mat, d.mat, { ...MODEL, loss: 0.999 }), h = (d.zlo + d.zhi) / 2 - d.zc;
    s.launch(0, { rpm: 0, x: -0.026, y: 0, z: 1, vx: 1 }); s.launch(1, { rpm: 0, x: 0.026, y: 0, z: 1, vx: -1 }); s.run(2400); const e = (s.bodies[1].s[3] - s.bodies[0].s[3]) / 2, wy = s.bodies[1].s[23], r = (s.bodies[1].s[3] + Math.abs(wy * h) - (s.bodies[0].s[3] - Math.abs(wy * h))) / 2;
    return row('Rebound of yielding metal', M.e, r, '', 'e = sqrt(1 - C plastic / C total), mounting loss switched off', 0.02);
  },
  wall() {
    const sp = S(0); sp.blade.depth = 1e-4; const d = build(sp), ar = makeArena({ shape: 'square', floor: 'flat', pockets: 0, wall: 60, depth: 1e-6 }), s = new Sim([d], ar, { g: 0, rho: 0, fid: 2 }), b = s.bodies[0];
    s.launch(0, { rpm: 10000, x: 0, y: 0.07, z: 0.01, vy: 1 }); while (b.s[4] >= -1e-9 && s.t < 0.3) s.step(); s.run(300);
    return row('Sideways kick from a wall', hot(Math.sqrt(0.16 * d.mu), 10000 * TAU / 60 * d.Rm) * (1 - b.s[4]), Math.abs(b.s[3]), 'm/s', 'Impulse theory: mu (1 + e) v for a spinning disc', 0.03);
  },
  momentum() {
    const s = new Sim([build(S(0)), build(S(4))], FREE, { g: 0, rho: 0, bursts: false }); s.launch(0, { rpm: 9000, x: -0.03, y: 0.004, z: 1, vx: 1 }); s.launch(1, { rpm: 8000, x: 0.03, y: 0, z: 1, vx: -1 });
    const L = () => s.bodies.reduce((a, b) => a + b.s[8] + b.def.m * (b.s[0] * b.s[4] - b.s[1] * b.s[3]), 0), a = L(); s.run(2400);
    return row('Angular momentum through a clash', a * 1e3, L() * 1e3, 'mN m s', 'Orbital plus spin, about a fixed point', 1e-6);
  },
  hardening() {                                             // same spot, same speed, twice: the second hit must not dent
    const sp = S(2); sp.blade.depth = 1e-3; const d = build(sp), s = new Sim([d, d], FREE, { g: 0, rho: 0, mu: 1e-9, fid: 4, model: { loss: 0.999, flex: 0, play: 0 } }), hit = () => { s.launch(0, { rpm: 0, x: -0.026, y: 0, z: 1, vx: 1 }); s.launch(1, { rpm: 0, x: 0.026, y: 0, z: 1, vx: -1 }); s.run(2400); const h = (d.zlo + d.zhi) / 2 - d.zc, [a, b] = s.bodies; return (b.s[3] - a.s[3]) / 2 + Math.abs(b.s[23] * h); };
    hit(); return row('Second hit on the same spot', 0.999, hit(), '', 'Work-hardened metal stays elastic below its last peak force', 0.03);
  },
  orbit() {
    const ar = makeArena({ shape: 'round', floor: 'ridge', pockets: 0, wall: 40, depth: 1 }), d = build(S(2)), s = new Sim([d], ar, { flaws: 0, rho: 0, mu: 0 }), b = s.bodies[0]; s.launch(0, { rpm: 9000, tilt: 0, x: 0.03, y: 0, z: 0 }); let up = [], p = 0.03;
    while (up.length < 5 && s.t < 20) { s.step(); if (p < 0 && b.s[0] >= 0) up.push(s.t); p = b.s[0]; } const k = 0.05 / 0.06;
    return row('Frictionless swing across the dish', 2 * Math.PI / Math.sqrt(9.81 * k), (up.at(-1) - up[0]) / (up.length - 1), 's', 'T = 2 pi sqrt(1 / (g h\'\')), small amplitude', 0.02);
  },
  drive() {
    const sp = S(0); const d = build(sp), s = new Sim([d], FREE, { flaws: 0, rho: 0 }), b = s.bodies[0]; s.launch(0, { rpm: 9000, tilt: 9, x: 0, y: 0, z: 0 }); s.run(1200); const v0 = Math.hypot(b.s[3], b.s[4]); s.run(2400); const v1 = Math.hypot(b.s[3], b.s[4]);
    const w = b.spin, rd = d.tipRings[0].rd, sn = Math.sin(9 * Math.PI / 180), f = sn / Math.sqrt(sn * sn + MODEL.seat ** 2), pr = rd * (1 - f) + 3e-4, vs = w * rd * f, a = d.tipRings[0].mu * 9.81 * vs / (vs + 8 / (3 * Math.PI) * pr * w);
    return row('Thrust of a flat tip leaning 9 degrees', a, (v1 - v0) / 0.1, 'm/s^2', 'mu g with sliding shared against drilling (Contensou)', 0.06);
  },
  ledger() {                                                // a real battle: energy in = energy left + everything itemised as lost
    const ar = makeArena('delta'), sp = [S(0), S(3)]      // railed but no pockets: a top that left would take its energy with it
      , D = sp.map(x => build(x)), s = new Sim(D, ar, { bursts: false, model: { Ms: 0 } }), r = rng(28 * 7919 + 13); openers(2, ar, r).forEach((o, i) => s.launch(i, { ...o, rpm: launcherRpm(D[i], o.rpm) })); const e0 = s.energy(); s.run(RATE * 6);
    const lost = s.bodies.reduce((a, b) => a + b.loss[0] + b.loss[1] + b.loss[2] + b.loss[3], 0); return row('Energy ledger, 6 s of real battle', e0 - s.energy(), lost, 'J', 'Friction, air, clashes and walls must add up to what is missing', 0.02);
  },
  equalise() {                                              // two rubbing discs, opposite spins: rim speeds must meet
    const mk = sp => { const q = S(3); q.blade.depth = 1e-3; q.spin = sp; return build(q); }, A = mk(1), B = mk(1), s = new Sim([A, B], FREE, { flaws: 0, g: 0, rho: 0, bursts: false }), [a, b] = s.bodies; const x = A.Rm - 2e-5;
    s.launch(0, { rpm: 6000, x: -x, y: 0, z: 1 }); s.launch(1, { rpm: 3000, x: x, y: 0, z: 1 }); const h = a.s[8] - b.s[8];
    for (let i = 0; i < RATE / 20; i++) { s.step(); for (const [o, g] of [[a, -1], [b, 1]]) { o.s[6] = o.s[7] = 0; o.s[0] = g * x; o.s[1] = 0; o.s[3] = o.s[4] = o.s[5] = 0; } }
    return row('Clutched rims settle at', 1500, (a.spin - b.spin) / 2 * 30 / Math.PI, 'rpm', 'Fixed axles: equal and opposite rim impulses conserve w1 - w2', 0.03);
  },
  drag() {
    const d = build(S(2)), s = new Sim([d], FREE, { g: 0 }), b = s.bodies[0]; s.launch(0, { rpm: 10000, x: 0, y: 0, z: 1 }); const w0 = b.spin; s.run(RATE * 5);
    // integrate the same torque law independently with RK4
    const R = d.Rm, f = w => -0.5 * 1.2 * w * w * R ** 5 * ((1.935 + 1.85 * d.G ** 0.1) / Math.sqrt(w * R * R / 1.5e-5) + d.dragK) / d.Ia; let w = w0, h = 0.01; for (let i = 0; i < 500; i++) { const a = f(w), c = f(w + h / 2 * a), e = f(w + h / 2 * c), g = f(w + h * e); w += h / 6 * (a + 2 * c + 2 * e + g); }
    return row('Air drag, speed after 5 s', w * 9.549, b.spin * 9.549, 'rpm', 'von Karman disc skin friction plus lobe form drag, against RK4', 0.001);
  },
};
export const CHECK_IDS = Object.keys(CHECKS);

// step-size study: rms error of post-impact velocities against a much finer run
export function converge({ a, b, fids = [1, 2, 4, 8], ref = 16, n = 16 }) {
  const go = f => { const o = []; for (let k = 0; k < n; k++) { const s = new Sim([build(a), build(b)], FREE, { g: 0, rho: 0, bursts: false, fid: f }), y = (k % 6 - 2.5) * 0.006; s.launch(0, { rpm: 9500, x: -0.028, y, z: 1, vx: 0.8, phase: k * 0.7 }); s.launch(1, { rpm: 9000, x: 0.028, y: 0, z: 1, vx: -0.8, phase: k * 0.31 }); while (!s.events.some(e => e.type === 'hit' && e.peak > 10) && s.t < 0.05) s.step(); s.run(24); const p = s.bodies; o.push(p[0].s[3], p[0].s[4], p[0].spin * 0.024, p[1].spin * 0.024); } return o; };
  const R = go(ref); return fids.map(f => { const o = go(f); let e = 0; o.forEach((v, i) => e += (v - R[i]) ** 2); return { khz: f * 144, rms: Math.sqrt(e / o.length) }; });
}
// Wilson 95% interval for a win rate
export function wilson(k, n) { if (!n) return [0, 0, 1]; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return [p, Math.max(0, c - h), Math.min(1, c + h)]; }
