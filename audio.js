// Sound. Nothing here is a recorded sample. The engine's contact forces, one channel per top plus walls and floor,
// shake models of the parts that really radiate:
//   blades   thick-ring bending modes, in and out of plane, from the blade's own metal and section
//   cores    short, heavily damped plastic knocks
//   rattle   the loose pieces: core knocking in the blade, tip in the core, plastic on top. Small and stiff, so high and dry
//   stadium  clamped-plate modes of the 2 mm plastic dish, plus cantilever modes of the wall panels
//   air      lobe chopping and turbulence at the rim
// A blade is heard while it spins, so each bending mode splits into a pair, f +- n * spin rate, which beat together.
import { METALS } from './parts.js';
export const ROOMS = { room: { name: 'Small room', s: 1, t: .16, wet: .55 }, dead: { name: 'Carpeted bedroom', s: .8, t: .06, wet: .3 }, garage: { name: 'Garage', s: 2.2, t: .5, wet: .7 }, hall: { name: 'Tournament hall', s: 5, t: 1.3, wet: .5 }, out: { name: 'Outdoors', s: 1, t: 0, wet: 0 } };      // size, 1/e decay time in s, level
const LOSS = { abs: .05, magnesium: .008, aluminium: .003, titanium: .003, zinc: .004, steel: .0022, brass: .003, copper: .007, lead: .06, carbide: .0015, tungsten: .004, uranium: .008, gold: .012, osmium: .003, zirconium: .003, ferro: .009, rust: .012, glass: .0022, ceramic: .0012, flint: .006, diamond: .0006, ice: .03, chocolate: .14, acrylic: .045, oak: .03, silver: .0035, platinum: .005, nickel: .004, castiron: .012, tin: .02, bell: .0005, bismuth: .006, magnet: .004, gallium: .08, nitinol: .03, glassy: .0008, tempered: .0022, porcelain: .0016, marble: .004, concrete: .02, emery: .009, graphite: .012, sugar: .02, amber: .05, bone: .03, wax: .16, aerogel: .12, cork: .2, carbonf: .012, superball: .1, sorbo: .5 };
// Broken pieces: lowest useful tone (Hz) of a 5 mm chunk and how long it rings (Q). Thick chunks of glass clink like marbles; only thin splinters tinkle.
const BITS = { glass: [4300, 150], tempered: [5200, 90], diamond: [6800, 260], ceramic: [3500, 170], porcelain: [3300, 150], flint: [2500, 45], marble: [1900, 40], concrete: [850, 9], emery: [1400, 16], ice: [2300, 20], sugar: [2900, 26], amber: [1700, 13], acrylic: [1900, 12], bone: [1350, 14], graphite: [1650, 24], bismuth: [2100, 70], magnet: [3000, 55], chocolate: [420, 5], wax: [330, 4], aerogel: [2700, 3], aluminium: [2600, 90] }, RATIO = [1, 1.43, 2.11, 2.83, 3.92, 5.2];
const TAU = 2 * Math.PI, PLATE = [[1, 1], [2.08, .8], [3.41, .9], [3.89, .6], [5, .8], [5.95, .55], [6.82, .7], [8.26, .5], [8.72, .6], [10.4, .5], [12.8, .45], [15.1, .4], [18.6, .33], [23.5, .26]];
export function ringModes(b) {                                // [frequency Hz, circumferential order, weight]
  const m = METALS[b.metal], ro = b.R * 1e-3, ri = b.inner * 1e-3, R = (ro + ri) / 2, w = ro - ri - b.depth * .3e-3, t = b.thick * 1e-3, c = Math.sqrt(m.E * 1e9 / m.rho) * .82, o = [];      // .82: windows cost more stiffness than mass
  for (const n of [2, 3, 4]) for (const [h, ip] of [[w, 1], [t, 0]]) { const k = n * (n * n - 1) / Math.sqrt(n * n + (ip ? 1 : 1 + m.nu)), f = k * h / (Math.sqrt(12) * R * R) * c / TAU / Math.sqrt(1 + 1.1 * (n * n - 1) * (h / R) ** 2); o.push([f, n, (ip ? 1 : .55) / (n - 1)]); }      // last factor: shear and rotary inertia of a thick ring
  return o.sort((a, c) => a[0] - c[0]);
}
class Mode {
  constructor(f, q, g, fs, n = 0) { this.f = f; this.q = q; this.g = g; this.n = n; this.fs = fs; this.y1 = this.y2 = 0; this.set(f, q); }
  set(f, q = this.q, k = 1) { const w = TAU * Math.min(f, this.fs * .46) / this.fs, r = Math.exp(-w / (2 * q)); this.a1 = 2 * r * Math.cos(w); this.a2 = -r * r; this.b = f > this.fs * .45 ? 0 : this.g * k * Math.sin(w); }
  run(x, o, n) { let { y1, y2 } = this; const { a1, a2, b } = this; for (let i = 0; i < n; i++) { const y = a1 * y1 + a2 * y2 + b * x[i]; y2 = y1; y1 = y; o[i] += y; } this.y1 = Math.abs(y1) < 1e-9 ? 0 : y1; this.y2 = Math.abs(y2) < 1e-9 ? 0 : y2; }
}
export class Sound {
  constructor() { this.on = false; this.vol = .8; this.tops = []; this.room = 'room'; this.hrtf = false; this.solved = null; this.rattle = 1; }
  start() {
    if (this.ctx) { this.ctx.resume(); this.on = true; return; }
    try {
      const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.fs = c.sampleRate; const g = this.g = c.createGain(), k = c.createDynamicsCompressor(); k.threshold.value = -10; k.ratio.value = 3; k.attack.value = .002; k.release.value = .12;
      // a small room: a handful of early reflections, then a short decay that loses its highs first
      this.bus = c.createGain(); const rv = c.createConvolver();
      rv.normalize = false; const wet = this.wet = c.createGain(); this.rv = rv; this.setRoom(this.room); { const hs = c.createBiquadFilter(), pk = c.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 4500; pk.type = 'peaking'; pk.frequency.value = 480; pk.Q.value = 1.4; this.lf = [hs, pk]; this.pre = this.bus; this.bus = c.createGain(); this.pre.connect(hs); hs.connect(pk); pk.connect(this.bus); this.lid(this.lidOn); } this.bus.connect(g); this.bus.connect(rv); rv.connect(wet); wet.connect(g); g.gain.value = this.vol; g.connect(k); this.end = k; k.connect(c.destination); this.at = 0; this.on = true; if (this.specs) this.setup(this.specs, this.arena);
    } catch { this.on = false; }
  }
  // age: battles fought, longest crack in metres. Grime and cracks damp the ring, scuffed edges rub louder.
  age(l) { l.forEach((a, i) => { const T = this.tops[i]; if (!T || !a) return; const d = 1 + .035 * Math.min(12, a.n) + 60 * Math.max(0, (a.crack || 0) - 1e-4) ** .5 * .25; T.rough = Math.min(.8, a.n * .06); for (const o of T.ring) { o.held /= d; o.free /= d; } }); }
  // The pull before the battle: a rack of 81 teeth (winder) or a whirring cord drum driving the gear train, speeding up exactly as the launch model says.
  rip(kind, pulls) {
    if (!this.on || !this.ctx) return; const c = this.ctx, fs = this.fs, at = c.currentTime + .02; pulls.forEach((q, j) => {
      const D = q.t + .05, n = Math.round(D * fs), b = c.createBuffer(1, n, fs), d = b.getChannelData(0), teeth = kind === 'winder' ? 81 : 16, w = TAU * (kind === 'winder' ? 2350 : 1500), r = Math.exp(-1 / (fs * .0011)), w2 = TAU * 5200; let ph = 0, e = 0, ph2 = 0, lp = 0;
      for (let i = 0; i < n; i++) { const t = i / fs, u = Math.min(1, t / q.t), v = Math.sin(u * Math.PI / 2) ** 1.2, rate = teeth / q.t * 1.45 * v; const p0 = ph; ph += rate / fs; if (Math.floor(ph) > Math.floor(p0) && t < q.t) e = .55 + .45 * v; e *= r; const N = this.noise[(i * 7 + j * 991) & (this.noise.length - 1)]; lp += (N - lp) * .35; ph2 += v * 620 / fs; const fade = Math.min(1, (D - t) / .03); d[i] = (e * (Math.sin(w * t) * .5 + Math.sin(w2 * t) * .22 + lp * .5) + v * (lp * .10 + .05 * Math.sin(TAU * ph2) + .03 * Math.sin(TAU * 3.2 * ph2))) * fade * .34; }
      const s = c.createBufferSource(), p = c.createStereoPanner(); s.buffer = b; p.pan.value = pulls.length > 1 ? -.6 + 1.2 * j / (pulls.length - 1) : 0; s.connect(p); p.connect(this.pre); s.start(at + j * .018); });
  }
  // A brittle blade going to pieces.
  //   The crack: not one snap but several in a few thousandths of a second, as it branches. Each is a step in force, so bright and very short.
  //   The splinters: a power law of sizes, many small and few big. Each has its own pitch (higher when smaller), flies, lands, and bounces with
  //   shrinking gaps, a few per cent off pitch every time because it lands on a different corner.
  // The big pieces are not in here. They are bodies in the simulation, and are heard hitting things as they happen to.
  breakage(kind, k = 1, seed = 1) {
    const fs = this.fs, [f0, Q] = BITS[kind] || [1800, 30], dice = kind === 'tempered', n = Math.round(fs * (dice ? 1.7 : 1.35)), L = new Float32Array(n), R = new Float32Array(n); let h = seed * 7919 + 17; const r = () => (h = (h * 16807) % 2147483647) / 2147483647, bright = Math.min(1, f0 / 4300);
    const snaps = Math.max(1, Math.round((dice ? 26 : 6) * k)); for (let q = 0; q < snaps; q++) { const at = Math.round(fs * (q ? r() ** 1.5 * (dice ? .022 : .0055) : 0)), tau = (.00018 + .0007 * r()) / (.35 + bright), a = (q ? .25 + .6 * r() : 1) * (dice ? .55 : 1), g = 2 * r() - 1; let lp = 0; for (let i = 0; i < fs * tau * 9 && at + i < n; i++) { const w = 2 * r() - 1; lp += (w - lp) * (.05 + .3 * bright); const v = a * (bright * (w - lp) + (1 - bright) * lp * 3.2) * Math.exp(-i / fs / tau); L[at + i] += v * (1 - .3 * g); R[at + i] += v * (1 + .3 * g); } }
    // the ring's stored bending let go: a short burst of its own tones
    for (let m = 0; m < 5; m++) { const f = Math.min(15500, f0 * RATIO[m] * (.94 + .12 * r())), tau = Math.min(.05, Q / Math.PI / f), w = TAU * f / fs, d = Math.exp(-1 / fs / tau); let e = .22 * k / (1 + m * .5); for (let i = 0; i < n && e > 3e-4; i++, e *= d) { const v = e * Math.sin(w * i); L[i] += v; R[i] += v; } }
    const N = Math.round((dice ? 150 : kind === 'concrete' || kind === 'chocolate' || kind === 'wax' ? 22 : 62) * k); for (let q = 0; q < N; q++) {
      const z = .16 * Math.pow(r() + .012, -.42), size = Math.min(1, dice ? .34 + .1 * r() : z), f = Math.min(15800, f0 * .92 / Math.pow(size, .85)), p = (r() * 2 - 1) * .75, e0 = .3 + .28 * r(); let t = .018 + r() * r() * .42, gap = .06 + .17 * r(), a = .17 * Math.pow(size, 1.1) * (.4 + r());
      for (let b = 0; b < 8 && a > .0035 && t < n / fs - .02; b++) { const at = Math.round(t * fs); for (let m = 0; m < 3; m++) { const g = f * [1, 1.52, 2.34][m] * (.975 + .05 * r()); if (g > 17000) break; const w = TAU * g / fs, tau = Q / Math.PI / g * (.6 + .5 * r()), d = Math.exp(-1 / fs / tau); let e = a / (1 + m * .8); for (let i = 0; at + i < n && e > 6e-4; i++, e *= d) { const v = e * Math.sin(w * i); L[at + i] += v * (1 - p); R[at + i] += v * (1 + p); } } t += gap; gap *= e0; a *= e0 * 1.15; } }
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const g = .8 * Math.sqrt(k) / (pk || 1); for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; } return [L, R];
  }
  shatter(kind, pan = 0, k = 1) {
    if (!this.on || !this.ctx) return; const c = this.ctx, [L, R] = (k === 1 ? this.brk?.[kind] : this.brk?.[kind]?.small[Math.random() * 3 | 0]) || this.breakage(kind, k, 1 + Math.random() * 1e6 | 0), b = c.createBuffer(2, L.length, this.fs); b.copyToChannel(L, 0); b.copyToChannel(R, 1);
    const s = c.createBufferSource(), p = c.createStereoPanner(); s.buffer = b; p.pan.value = Math.max(-1, Math.min(1, pan)); s.connect(p); p.connect(this.pre); s.start();
  }
  setRoom(k) { this.room = k; if (!this.ctx) return; const q = ROOMS[k], fs = this.fs, L = Math.max(64, Math.round(fs * Math.min(2.6, q.t * 3.4 + .03 * q.s))), ir = this.ctx.createBuffer(2, L, fs); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; if (q.t) for (let i = 0; i < L; i++) { const t = i / fs, a = .06 + .8 * Math.exp(-t * 2.2 / q.t); lp += ((Math.random() * 2 - 1) - lp) * a; d[i] = i < fs * .012 * q.s ? 0 : lp * Math.exp(-t / (q.t * .57)) * .16 / Math.sqrt(q.s); } for (const [ms, v] of c ? [[2.1, .42], [6.4, .3], [9.8, -.24], [15.3, .2]] : [[2.6, .4], [5.7, -.32], [11.2, .22], [13.9, .2]]) { const i = Math.round(ms * q.s * fs / 1000); if (i < L) d[i] += v / Math.sqrt(q.s); } } this.rv.buffer = ir; this.wet.gain.value = q.wet; }
  setup(specs, arena) {
    this.specs = specs; this.arena = arena; if (!this.fs) return; const fs = this.fs, rnd = i => { const x = Math.sin(i * 91.7) * 4375.5; return x - Math.floor(x); };
    this.tops = specs.map((s, i) => {
      const b = s.blade, m = METALS[b.metal], eta = (LOSS[b.metal] || .01) + .0014 + (b.rim === 'rubber' ? .10 : b.rim === 'nylon' ? .03 : 0), mass = (b.R ** 2 - b.inner ** 2) * Math.PI * b.thick * m.rho * (b.fill ?? .78) * 1e-9, g = .05 / mass * .62, free = LOSS[b.metal] + .0015, ring = [];
      const sv = this.solved && this.solved[i], add = (f, n, w, sg, sh) => { const o = new Mode(f, 1 / eta, w * g * f / (f + 1800) * .00032, fs, sg * n); o.f0 = f; o.free = 1 / free; o.held = 1 / eta; o.sh = sh; o.k = 1; ring.push(o); };
      if (sv) for (const m of sv) { if (m.f > 17000) continue; const a = m.plane ? m.rad : m.ax; let s2 = 0; for (const v of a) s2 += v * v; const rm = Math.sqrt(s2 / a.length) || 1, sh = Float32Array.from(a, v => Math.min(2, Math.abs(v) / rm)); for (const sg of [-1, 1]) add(m.f, m.n, (m.plane ? 1 : .55) / Math.max(1, m.n - 1) * .6, sg, sh); }
      else ringModes(b).forEach(([f, n, w]) => { for (const sg of [-1, 1]) add(f * (1 + sg * .0035), n, w, sg, null); });
      this.brk ||= {}; if (m.brittle && !this.brk[b.metal]) { this.brk[b.metal] = this.breakage(b.metal, 1, i + 3); this.brk[b.metal].small = [1, 2, 3].map(q => this.breakage(b.metal, .35, q * 31 + i)); }      // worked out before it is needed
      const [bf, bq] = BITS[b.metal] || BITS.aluminium, bits = RATIO.map((k, j) => new Mode(Math.min(16000, bf * k * (.95 + .1 * rnd(i * 5 + j + 70))), bq, .00030 / (1 + j * .5), fs));
      const body = [[1150, 8, .000036], [1980, 10, .000034], [3150, 12, .000034]].map(([f, q, a]) => new Mode(f * (.94 + .12 * rnd(i + 3)), q, a, fs)); // loose parts. Pitches scale as wave speed over size for 2 to 8 g mouldings of this size: a cup-shaped core, a stubby tip, a thin cover. Estimates, spread a little from top to top.
      const vary = k => .92 + .16 * rnd(i * 13 + k), mk = (l, k) => l.map(([f, q, a], j) => new Mode(f * vary(k + j), q, a * 1.7, fs)), tr = s.trim && s.trim.style && s.trim.style !== 'none', th = Math.sqrt(3 / (s.trim?.h || 3));
      const core = mk([[3350, 26, .00010], [5150, 30, .00013], [7300, 30, .00012], [9900, 26, .00009], [13200, 22, .00005]], 20), small = mk([[6200, 24, .00016], [8700, 28, .00018], [11800, 24, .00013], ...(tr ? [[2650 * th, 14, .00007], [4450 * th, 16, .00010], [7100 * th, 15, .00009]] : [])], 40);
      return { ring, body, bits, core, small, lp: 0, nz: 0, ph: 0, bp1: 0, bp2: 0, pan: [.7, .7], lobes: Math.max(1, Math.round(b.lobes)), depth: b.depth, R: b.R * 1e-3 };
    });
    const R = ({ bowl: .15, ridge: .176, dish: .165, crater: .165, flat: .14, rail3: .182, three: .17, small: .14 }[arena?.floor] || .17), f0 = 49 * (.17 / R) ** 2 * (1 + .25 * (arena?.depth ?? 1)), H = (arena?.wall || 0) * 1e-3;      // curvature stiffens the dish a little
    this.dish = PLATE.map(([k, a], i) => new Mode(f0 * k * (.98 + .04 * rnd(i)), 15 + 8 * rnd(i + 9), a * .000010, fs)); const fw = H ? .56 * .87 / (H * H) : 0; this.panel = H ? [[1, 1], [2.3, .6], [6.27, .5], [9.1, .3]].map(([k, a], i) => new Mode(fw * k, 13 + i, a * .000034, fs)) : [];
    this.noise = new Float32Array(1 << 16); let p = 0; for (let i = 0; i < this.noise.length; i++) this.noise[i] = Math.random() * 2 - 1; this.np = 0; this.sc = 0;
  }
  // synthesise n samples starting at recorded time t; returns stereo arrays
  render(pl, t, n, speed, pan, parts) {
    const fs = this.fs, L = new Float32Array(n), R = new Float32Array(n), x = new Float32Array(n), ex = new Float32Array(n), m = new Float32Array(n), N = this.noise, mask = N.length - 1, nt = this.tops.length, k0 = nt > 2 ? Math.sqrt(2 / nt) : 1;
    const put = (g, src) => { for (let i = 0; i < n; i++) { L[i] += src[i] * g[0]; R[i] += src[i] * g[1]; } };
    for (let q = 0; q < nt; q++) {
      const T = this.tops[q], b = pl && pl.bodies.find(y => y.owner === q && y.piece !== 1 && y.active), hot = pl && speed > 0 && pl.audio(q, t, n, speed / fs, x); m.fill(0); const sp = b ? Math.abs(b.spin) * speed : 0, loose = b && b.piece === 0; if (pan && b) T.pan = pan(b);
      if (pl && pl.lastHit) { const at = pl.lastHit(q, t + n / fs * speed); if (at != null) for (const o of T.ring) if (o.sh) o.k = .25 + .75 * o.sh[Math.floor(at * o.sh.length) % o.sh.length]; }      // a hit on a node of a mode barely excites it
      for (const o of T.ring) o.set(o.f0 + o.n * sp / TAU, loose ? o.free : o.held, o.k);
      if (hot) {
        // sliding asperities roughen the force; the change of force itself is the click of a body being jerked
        // rubbing excites the blade at (rim speed / asperity spacing of about 1.5 mm), so a fast rub hisses and a slow one growls
        let pr = T.lp, z = T.gz || 0; const cut = Math.min(.95, 1 - Math.exp(-TAU * Math.max(300, sp * T.R / .0015) / fs)), k = .28 / Math.sqrt(cut / (2 - cut)) * (1 + (T.rough || 0)); for (let i = 0; i < n; i++) { const F = x[i]; z += (N[(this.np + i * 3) & mask] - z) * cut; ex[i] = F * (1 + k * z); m[i] += (F - pr) * .00030; pr = F; } T.lp = pr; T.gz = z;
      } else ex.fill(0);
      // body knock first, then the rattle: short sharp clicks between loose parts, which also set the blade's upper tones going
      for (const o of T.body) o.run(ex, m, n); const rg = this.rattle, hp = 1 - Math.exp(-TAU * 2500 / fs);      // only the sharp part of each click: small parts have nothing low to give
      if (rg > 0 && pl && speed > 0) { if (pl.audio(nt + 2 + q, t, n, speed / fs, x)) { { let l = T.h1 || 0; for (let i = 0; i < n; i++) { l += (x[i] - l) * hp; x[i] = (x[i] - l) * rg * 1.5; ex[i] += x[i]; } T.h1 = l; } T.lit = 9; } else x.fill(0); if (T.lit > 0) for (const o of T.core) o.run(x, m, n); if (pl.audio(nt * 2 + 2 + q, t, n, speed / fs, x)) { { let l = T.h2 || 0; for (let i = 0; i < n; i++) { l += (x[i] - l) * hp; x[i] = (x[i] - l) * rg * 1.6; } T.h2 = l; } T.lit = 9; } else x.fill(0); if (T.lit > 0) { T.lit--; for (const o of T.small) o.run(x, m, n); } }
      // once a blade has gone to pieces its ring is silent; what is heard is chunks knocking on plastic and on each other
      if (pl && pl.broke && pl.broke[q] <= t + n / fs * speed) { let l = T.h3 || 0; for (let i = 0; i < n; i++) { l += (ex[i] - l) * hp; ex[i] -= l; } T.h3 = l; for (const o of T.bits) o.run(ex, m, n); } else for (const o of T.ring) o.run(ex, m, n);
      if (sp > 20) {                                          // air: turbulence shed by the notches, chopped once per lobe
        const v = sp * T.R, a = Math.min(1.6, v / 25) ** 2.6 * (.016 + .012 * Math.min(3, T.depth)), fc = Math.min(5200, .2 * v / Math.max(.0012, T.depth * 1e-3)), g = 2 * Math.sin(Math.PI * Math.min(.2, fc / fs)), dp = sp * T.lobes / TAU / fs, ch = .25 + .2 * Math.min(3, T.depth); let { bp1, bp2, ph } = T;
        for (let i = 0; i < n; i++) { ph += dp; if (ph > 1) ph -= 1; const h = N[(this.np + i + q * 9973) & mask] - bp2 - .9 * bp1; bp1 += g * h; bp2 += g * bp1; const s = Math.sin(TAU * ph); m[i] += a * (bp1 * (1 + ch * s) + .10 * ch * (s + .4 * s * s)); } Object.assign(T, { bp1, bp2, ph });
      }
      const sl = b && b.piece == null ? Math.min(3, (b.slip || 0)) * speed : 0; if (sl > .02) { const a = .0045 * sl, c = Math.min(.8, .08 + sl * .2); let z = T.nz; for (let i = 0; i < n; i++) { z += (N[(this.np + i * 5 + q * 331) & mask] - z) * c; m[i] += a * z; } T.nz = z; }      // tip rubbing on plastic
      if (parts) { const g = Math.hypot(...T.pan) * k0; parts.push(Float32Array.from(m, v => Math.tanh(v * g * GAIN))); } else put([T.pan[0] * k0, T.pan[1] * k0], m);
    }
    m.fill(0); const w = pl && speed > 0 && pl.audio(nt, t, n, speed / fs, x); if (!w) x.fill(0); for (const o of this.panel) o.run(x, m, n); if (w) for (let i = 0; i < n; i++) x[i] *= .35;
    const f = pl && speed > 0 && pl.audio(nt + 1, t, n, speed / fs, ex); if (f) for (let i = 0; i < n; i++) x[i] += ex[i]; for (const o of this.dish) o.run(x, m, n); if (parts) parts.push(Float32Array.from(m, v => Math.tanh(v * GAIN))); else put([.72, .72], m);
    this.np = (this.np + n * 7) & mask; for (let i = 0; i < n; i++) { L[i] = Math.tanh(L[i] * GAIN); R[i] = Math.tanh(R[i] * GAIN); } return [L, R];
  }
  feed(pl, speed, playing, pan, where) {
    if (!this.on || !this.ctx || !this.tops.length) return; const c = this.ctx, fs = this.fs; if (this.at < c.currentTime + .005) { this.at = c.currentTime + .05; this.pt = pl.t; }
    let guard = 0; while (this.at < c.currentTime + .11 && guard++ < 8) {
      const n = Math.round(fs * .02), go = playing && speed > 0; if (go && (this.pt == null || Math.abs(this.pt - pl.t) > .3 * Math.max(1, speed))) this.pt = pl.t; const mono = this.hrtf && where ? [] : null, [L, R] = this.render(pl, this.pt ?? 0, n, go ? speed : 0, pan, mono); if (go) this.pt += n / fs * speed; else this.pt = null;
      if (mono) {                                             // headphones: every top is its own source, placed by head-related transfer functions
        this.pn ||= []; mono.forEach((m, i) => { let p = this.pn[i]; if (!p) { p = this.pn[i] = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0; p.connect(this.pre); } const at = where(i < this.tops.length ? pl?.bodies.find(y => y.owner === i && y.piece !== 1 && y.active) : null); if (at) { p.positionX.value = at[0]; p.positionY.value = at[1]; p.positionZ.value = at[2]; } const b = c.createBuffer(1, n, fs); b.getChannelData(0).set(m); const s = c.createBufferSource(); s.buffer = b; s.connect(p); s.start(this.at); }); this.at += n / fs; continue;
      }
      const b = c.createBuffer(2, n, fs); b.getChannelData(0).set(L); b.getChannelData(1).set(R); const s = c.createBufferSource(); s.buffer = b; s.connect(this.pre); s.start(this.at); this.at += n / fs;
    }
  }
  // under a plastic dome: highs are held in, and the air inside booms a little (first cavity mode near 480 Hz). An estimate.
  lid(on) { this.lidOn = on; if (this.lf) { this.lf[0].gain.value = on ? -2.5 : 0; this.lf[1].gain.value = on ? 3.5 : 0; } }
  setVol(v) { this.vol = v; if (this.g) this.g.gain.value = v; }
}
const GAIN = 1.5;

// One clean 300 N strike on a blade, for comparing with a recording
export function testHit(spec, solved, fs = 48000) {
  const s = new Sound(); s.fs = fs; s.solved = [solved]; s.setup([spec], { floor: 'ridge', depth: 1, wall: 0 }); s.tops[0].pan = [.7, .7]; const n = 960, K = 60, X = new Float32Array(n * K);
  const pl = { bodies: [{ owner: 0, piece: null, active: true, spin: 700, slip: 0 }], lastHit: (q, t) => Math.floor(t / .3) * .37 % 1, audio: (q, t, m, st, x) => { x.fill(0); if (q) return false; for (let j = 0; j < m; j++) { const u = (((t + j / fs) % .3) - .1) * 1e3; if (u >= 0 && u < .15) x[j] = 300 * Math.sin(Math.PI * u / .15); } return true; } };
  for (let k = 0; k < K; k++) { const [L, R] = s.render(pl, k * n / fs, n, 1, null); for (let j = 0; j < n; j++) X[k * n + j] = (L[j] + R[j]) / 2; } return X;
}
