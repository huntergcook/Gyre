// Plays back a recording. Looks like a Sim to the renderer: .bodies, .g, .spinFloor
import { build } from './parts.js'; import { BF, SF, HD } from './baker.js';
const Q = 9;
export class Player {
  constructor(cfg, arena) { this.cfg = cfg; this.defs = cfg.specs.map(s => build(s)); this.ch = []; this.ev = []; this.t = 0; this.len = 0; this.done = false; this.over = null; this.g = cfg.env?.g ?? 9.81; this.spinFloor = arena.floorW || 0; this.bodies = []; this.stats = []; this.tops = cfg.specs.length; this.evi = 0; this.broke = {}; this.wear = cfg.specs.map(() => []); }
  worn(i) { let o = null; for (const w of this.wear[i]) { if (w.t > this.t) break; o = w; } return o; }
  push(c) { if (c.W) for (const w of c.W) this.wear[w.i].push(w); this.ch.push(c); this.len = c.t1; for (const e of c.ev) { this.ev.push(e); if (e.type === 'shatter') this.broke[e.a] = e.t; } if (c.S.length) this.stats.push(c.S); if (c.done) { this.done = true; this.state = c.state; this.end = c.end; } if (c.over) this.over = c.over; }
  // where round the blade top q was last struck, as a fraction of a turn
  lastHit(q, t) { const E = this.ev; let i = this._hi ?? 0; if (i >= E.length || (E[i] && E[i].t > t)) i = 0; while (i < E.length && E[i].t <= t) i++; this._hi = Math.max(0, i - 1); for (let k = i - 1, n = 0; k >= 0 && n < 60; k--, n++) { const e = E[k]; if (e.type === 'hit' && (e.a === q || e.b === q)) return e.a === q ? e.ia : e.ib; } return null; }
  find(t) { const C = this.ch; let a = 0, b = C.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (C[m].t0 <= t) a = m; else b = m - 1; } return a; }
  seek(t) { this.t = Math.max(0, Math.min(t, this.len)); this.evi = 0; while (this.evi < this.ev.length && this.ev[this.evi].t < this.t) this.evi++; this.sample(); }
  sample(t = this.t) {
    const c = this.ch[this.find(t)]; if (!c) return; const st = HD + c.nb * BF, F = c.F; let a = 0, b = c.n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (F[m * st] <= t) a = m; else b = m - 1; }
    const o = a * st, p = Math.min(c.n - 1, a + 1) * st, t0 = F[o], h = F[p] - t0, dt = t - t0, k = h > 0 ? Math.min(1, dt / h) : 0;
    if ((this.lid = [F[o + 3] + (F[p + 3] - F[o + 3]) * k, F[o + 4] + (F[p + 4] - F[o + 4]) * k, F[o + 5] + (F[p + 5] - F[o + 5]) * k], this.table = [F[o + 1] + (F[p + 1] - F[o + 1]) * k, F[o + 2] + (F[p + 2] - F[o + 2]) * k], this.bodies.length !== c.nb)) { this.bodies.length = Math.min(this.bodies.length, c.nb); for (let i = this.bodies.length; i < c.nb; i++) this.bodies.push({ s: new Float64Array(31) }); for (let i = 0; i < c.nb; i++) { const m = c.meta[i], d = this.defs[m.owner], y = this.bodies[i]; y.owner = m.owner; y.piece = m.piece; y.frag = m.frag || null; y.hub = !!m.hub; y.def = m.frag || (m.hub ? d.hub : m.piece == null ? d : d.pieces[m.piece]); y.id = i; } }
    for (let i = 0; i < c.nb; i++) {
      const u = o + HD + i * BF, v = p + HD + i * BF, y = this.bodies[i], s = y.s; for (let j = 0; j < 3; j++) { s[j] = F[u + j] + (F[v + j] - F[u + j]) * k; s[3 + j] = F[u + 3 + j]; }
      // blend the axis, then add the spin accumulated since the stored frame
      const sp = y.spin = F[u + 10], q = F.subarray(u + 6, u + 10), a = sp * dt / 2, cz = Math.cos(a), sz = Math.sin(a), w = q[0] * cz - q[3] * sz, x = q[1] * cz + q[2] * sz, yy = q[2] * cz - q[1] * sz, z = q[3] * cz + q[0] * sz, n = 1 / Math.hypot(w, x, yy, z);
      s[Q] = w * n; s[Q + 1] = x * n; s[Q + 2] = yy * n; s[Q + 3] = z * n; s[19] = 2 * (x * z + w * yy) * n * n; s[20] = 2 * (yy * z - w * x) * n * n; s[21] = 1 - 2 * (x * x + yy * yy) * n * n; y.active = F[u + 11] > .5; y.slip = F[u + 12]; const j = y.j ||= new Float64Array(6); for (let e = 0; e < 6; e++) j[e] = F[u + 13 + e] + (F[v + 13 + e] - F[u + 13 + e]) * k;      // where the core sits in its clearance
    }
  }
  stat(t) { const S = this.stats; if (!S.length) return null; let a = 0, b = S.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (S[m][0] <= t) a = m; else b = m - 1; } const c = S[a], w = SF * this.tops; let r = 0; for (let i = 0; i < c.length; i += w) if (c[i] <= t) r = i; return Array.from({ length: this.tops }, (_, i) => { const k = r + i * SF; return { t: c[k], spin: c[k + 1], tilt: c[k + 2], loss: [c[k + 3], c[k + 4], c[k + 5], c[k + 6]], lock: c[k + 7], hits: c[k + 8], alive: c[k + 9] > .5 }; }); }
  // force on one sound channel, resampled from 24 kHz: linear between samples, averaged when playing faster than recorded
  audio(q, t0, n, step, out) {
    let ci = this.find(Math.max(0, t0)), any = false; const hop = Math.max(1, Math.min(16, Math.round(step * 24000)));
    for (let i = 0; i < n; i++) {
      const t = t0 + i * step; while (ci < this.ch.length - 1 && this.ch[ci].t1 <= t) ci++; const c = this.ch[ci], A = c && c.A[q]; if (!A || t < 0) { out[i] = 0; continue; }
      const x = (t - c.t0) * 24000, j = Math.max(0, x | 0), f = x - j; if (j >= A.length) { out[i] = 0; continue; } any = true;
      if (hop > 1) { let s = 0; for (let k = 0; k < hop && j + k < A.length; k++) { const v = A[j + k] / 32767; s += v * Math.abs(v); } out[i] = s / Math.sqrt(hop) * 5000; }
      else { const u = A[j] / 32767, v = A[Math.min(A.length - 1, j + 1)] / 32767; out[i] = (u * Math.abs(u) * (1 - f) + v * Math.abs(v) * f) * 5000; }
    } return any;
  }
}
