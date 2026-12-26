// Runs a battle ahead of the picture and records it. Playback, scrubbing, slow motion and sound all read the recording.
import * as dm from './dmath.js';
import { build, launcherRpm } from './parts.js';
import { Sim, makeArena, openers, rng, RATE } from './physics.js';
export const HD = 6, BF = 19, Z4 = [0, 0, 0, 0], SF = 10;                              // floats per body per frame; per top per stats row (50 Hz)
const pack = f => { const v = Math.sqrt(Math.min(1, Math.abs(f) / 5000)) * 32767; return (f < 0 ? -v : v) | 0; };
export class Baker {
  constructor(cfg) {
    const { specs, arena, env = {}, launch = {}, seed = 1 } = cfg; this.cfg = cfg; this.defs = specs.map(s => build(s)); this.ar = makeArena(arena);
    this.sim = new Sim(this.defs, this.ar, { ...env, seed, record: true, worn: cfg.worn }); const r = rng(seed * 7919 + 13); this.end = null; this.limit = cfg.limit || 900; this.still = 0; this.done = false; this.acc = [0, 0, 0];
    openers(specs.length, this.ar, r, launch).forEach((o, i) => this.sim.launch(i, { ...o, rpm: (launch.equal ? o.rpm : launcherRpm(this.defs[i], o.rpm, launch.kind)) * (specs[i].power ?? 1) }));
    this.next = 0; this.snext = 0; this.wear = specs.map(() => -1); this.wt = -1;
  }
  chunk(dur = 0.1) {
    const s = this.sim, T0 = s.t, F = [], St = [], nb = s.bodies.length, nc = s.av.length, A = Array.from({ length: nc }, () => new Float32Array(Math.round(dur * RATE))); let n = 0, na = 0;
    while (s.t < T0 + dur - 1e-9 && s.bodies.length === nb && !this.done) {
      if (s.n >= this.next) { this.rec(F, nb); n++; this.next = s.n + (s.near2 ? 8 : 48); }
      if (s.n >= this.snext) { for (let i = 0; i < s.tops; i++) { const b = s.bodies[i]; St.push(s.t, b.spin, dm.acos(Math.max(-1, Math.min(1, b.s[21]))), ...b.loss, b.lockPhi, b.hits, b.alive ? 1 : 0); } this.snext = s.n + 480; }
      s.step(); s.near2 = s.hitF > 0 || s.wallF > 0 ? 40 : Math.max(0, (s.near2 || 0) - 1);
      if (na < A[0].length) { for (let q = 0; q < nc; q++) A[q][na] = s.av[q]; na++; }
      if ((s.n & 255) === 0 && s.over) {                      // play on until nothing moves
        this.still = this.rest() ? this.still + 1 : 0; if (this.still > 94) { this.done = true; this.why = 'rest'; }       // one full second at rest
        // a powered floor never lets them stop: end once every top has been down for 12 s
        if (s.spinFloor && s.bodies.every(b => !b.alive) && s.t > Math.max(...s.bodies.slice(0, s.tops).map(b => b.finT)) + 12) { this.done = true; this.why = 'driven'; }
      }
      if (s.t >= this.limit) { this.done = true; this.why = 'cap'; }
    }
    this.rec(F, nb); n++;
    const c = { t0: T0, t1: s.t, nb, n, F: new Float32Array(F), S: new Float32Array(St), A: this.sound(A, na), na, ev: s.events.splice(0), done: this.done, end: this.why, over: s.over, meta: s.bodies.slice(0, nb).map(b => ({ owner: b.owner, piece: b.piece ?? null, ...(b.hub ? { hub: 1 } : null), ...(b.ring ? { frag: { pts: b.def.pts, zlo: b.def.zlo, zhi: b.def.zhi, zc: b.def.zc, cx: 0, cy: 0, Rm: b.def.Rm } } : null) })) };
    // blade outlines as they get battered, twice a second at most
    if (s.t - this.wt > 0.4 || c.done) { this.wt = s.t; c.W = []; for (let i = 0; i < s.tops; i++) { const b = s.bodies[i]; if (b.dent - this.wear[i] > 3e-8) { this.wear[i] = b.dent; c.W.push({ i, t: T0 ? s.t : 0, R: Float32Array.from(b.c.R), mean: b.dent, max: b.dentMax, burr: b.burr, chips: b.chips, chipM: b.chipM, warm: b.warm, snaps: b.snaps, cr: b.cr ? Math.max(...b.cr) : 0, off: Math.hypot(b.def.cx, b.def.cy), tr: b.trM, tip: b.tipV }); } } }
    if (c.done) c.state = s.bodies.slice(0, s.tops).map(b => s.wornState(b)); if (c.done && !s.over) c.over = { winner: -1, how: 'Time', t: s.t }; return c;
  }
  // Square-root companded, and silent stretches dropped. The floor and rattle channels keep only what differs from the resting load.
  sound(A, n) { return A.map((a, q) => { if (q > this.sim.tops) { const S = this.fl ||= []; let l = S[q] ?? a[0]; for (let i = 0; i < n; i++) { l += (a[i] - l) * 0.004; a[i] -= l; } S[q] = l; } let m = 0; for (let i = 0; i < n; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } if (m < 0.15) return null; const o = new Int16Array(n); for (let i = 0; i < n; i++) o[i] = pack(a[i]); return o; }); }
  rest() {                                                  // relative to the floor under it: slower than 2 mm/s and 1 rpm
    const w = this.sim.spinFloor; for (const b of this.sim.bodies) { if (!b.active) continue; const q = b.s, on = q[2] > 0 ? w : 0; if (dm.hypot(q[3] + on * q[1], q[4] - on * q[0], q[5]) > 0.002 || dm.hypot(q[22], q[23], q[24] - on) > 0.1) return false; } return true;
  }
  rec(F, nb) { const s = this.sim, B = s.bodies; { const l = s.ls; F.push(s.t, s.su[0], s.su[1], l && !l.off ? l.z : 0, l ? l.a : 0, l ? l.b : 0); } for (let i = 0; i < nb; i++) { const b = B[i], q = b.s; F.push(q[0], q[1], q[2], q[3], q[4], q[5], q[9], q[10], q[11], q[12], b.spin, b.active ? 1 : 0, b.tipP[3]); const j = b.jt, o = b.mf || Z4; if (j) F.push(j.x[0] + o[0], j.x[1] + o[1], j.x[2], j.x[3] + o[2], j.x[4] + o[3], b.tw - b.slip); else F.push(0, 0, 0, 0, 0, 0); } }
}
