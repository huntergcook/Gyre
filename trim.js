// Moulded plastic that sits on top of the metal. One surface description is used twice: integrated for real mass and
// inertia, and drawn. It stops short of the metal edge, so the metal still takes the hits.
import * as dm from './dmath.js';
const TAU = Math.PI * 2, ABS = 1050;
export const TRIMS = {
  none:    { name: 'None', note: 'Bare blade.' },
  wings:   { name: 'Wings', note: 'Swept wings with raised feather ribs.' },
  crown:   { name: 'Crown', note: 'Spires that climb toward the rim.' },
  scales:  { name: 'Scales', note: 'Overlapping plates, each lifting over the next.' },
  flames:  { name: 'Flames', note: 'Curling tongues that thin to a point.' },
  shell:   { name: 'Shell', note: 'One domed cover with carved grooves.' },
  gear:    { name: 'Gear', note: 'Chunky machined blocks.' },
  blossom: { name: 'Blossom', note: 'Creased petals.' },
  claws:   { name: 'Claws', note: 'Hooks that curve with the spin.' },
};
export const FINISHES = { satin: 'Satin', matte: 'Matte', frosted: 'Frosted', clear: 'Clear', glossy: 'Glossy', pearl: 'Pearl', chrome: 'Chrome' };
export const TRIM_LIMITS = { n: [2, 12, 1], h: [1, 7, .1], reach: [.5, 1, .01], sweep: [-1, 1, .05], width: [.2, 1, .02], layers: [1, 2, 1] };
const ab = Math.abs, sm = x => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
// Each style: half width across the pitch (0-1), extra bend of the centre line (radians), height (0-1). u runs hub to rim, v across.
const F = {
  wings:   [u => (1 - .5 * u) * sm((u + .25) * 2.2), u => .10 * u * u, (u, v) => (.5 + .5 * u) * (.74 + .26 * (1 - v * v)) * (1 - .16 * dm.ip(dm.sin(u * 13 + v * 2.2), 2) * sm(u * 3 - .5))],
  crown:   [u => .95 - .62 * u * u, () => 0, (u, v) => (.25 + .75 * dm.pow(u, 1.6)) * (1 - .55 * ab(v))],
  scales:  [() => 1.06, u => .06 * u, (u, v) => (.42 + .29 * (v + 1)) * (1 - .30 * u) * (.88 + .12 * dm.cos(u * 9))],
  flames:  [u => dm.pow(dm.sin(Math.PI * (.14 + .84 * u)), .8) * (1 - .45 * u) * 1.1, u => .20 * dm.sin(u * 4.6), (u, v) => (.95 - .45 * u) * (1 - .4 * v * v)],
  shell:   [() => 1.002, u => .10 * u, (u, v) => (1 - .72 * dm.pow(u, 2.2)) * (1 - .34 * sm((ab(v) - .72) / .2))],
  gear:    [u => (u < .3 ? .98 : .98 - .38 * sm((u - .3) * 8)), () => 0, u => .72 + .28 * sm((u - .32) * 9)],
  blossom: [u => dm.pow(dm.sin(Math.PI * (.10 + .80 * dm.pow(u, .9))), .7), () => 0, (u, v) => (.45 + .55 * dm.sin(Math.PI * (.15 + .7 * u))) * (.62 + .38 * dm.pow(ab(v), 1.4))],
  claws:   [u => (1 - dm.pow(u, 1.5)) * .92 + .10, u => .55 * u * u, (u, v) => (.55 + .45 * dm.sin(Math.PI * (.1 + .75 * u))) * (1 - .5 * ab(v + .25))],
};
export const trimOn = t => !!(t && t.style && t.style !== 'none' && F[t.style]);
const clean = t => ({ style: t.style, n: Math.max(2, Math.min(12, Math.round(t.n || 3))), h: Math.max(1, Math.min(7, t.h ?? 3)) * 1e-3, reach: Math.max(.5, Math.min(1, t.reach ?? .85)), sweep: Math.max(-1, Math.min(1, t.sweep ?? .3)), width: Math.max(.2, Math.min(1, t.width ?? .8)), layers: t.layers > 1 ? 2 : 1 });
// The surface as grids of points above the blade's top face. Each: {layer, nu, nv, P (x, y, height) in metres}
export function trimPatches(blade, trim, contourR, spin = 1, nu = 14, nv = 10) {
  if (!trimOn(trim)) return []; const T = clean(trim), [wd, bend, ht] = F[T.style], N = contourR.length, dir = spin < 0 ? -1 : 1, r0 = blade.inner * 1e-3 * .46, out = [];
  const full = T.style === 'shell' || T.style === 'scales' ? 1 : T.width, bevU = 1.1e-3, bevV = T.style === 'shell' || T.style === 'scales' ? .10 : .22;
  for (let L = 0; L < T.layers; L++) for (let k = 0; k < T.n; k++) {
    const pitch = TAU / T.n, c0 = (k + .5 + L * .5) * pitch, tier = L && (T.style === 'shell' || T.style === 'scales'), rk = T.reach * (tier ? .62 : L ? .84 : 1), hk = T.h * (tier ? 1.4 : L ? .62 : 1), P = new Float64Array((nu + 1) * (nv + 1) * 3); let q = 0;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      // points crowd toward the edges so the bevel is smooth
      const u = .5 - .5 * dm.cos(Math.PI * i / nu), v = -dm.cos(Math.PI * j / nv), hw = Math.max(.03, wd(u)) * full * (L && !tier ? .8 : 1) * Math.min(pitch / 2, T.style === 'crown' ? .5 : bevV > .15 ? .95 : 9), a = dir * (c0 + T.sweep * .75 * u + bend(u) + v * hw);
      let f = a / TAU; f = (f - Math.floor(f)) * N; const i0 = f | 0, g = f - i0, Rc = contourR[i0 % N] * (1 - g) + contourR[(i0 + 1) % N] * g, r1 = r0 + (Rc - .0009 - r0) * rk, r = r0 + (r1 - r0) * u, du = Math.min(u, 1 - u) * (r1 - r0) / bevU, ed = Math.min(1, du), ev = Math.min(1, (1 - ab(v)) / bevV), e = Math.sqrt(1 - (1 - ed) * (1 - ed)) * Math.sqrt(1 - (1 - ev) * (1 - ev));
      P[q++] = r * dm.cos(a); P[q++] = r * dm.sin(a); P[q++] = hk * Math.max(.12, ht(u, v)) * (.52 + .48 * e);
    }
    out.push({ layer: L, nu, nv, P, share: tier ? .45 : 1 });        // a second tier stands on the first: count only what sticks out
  }
  return out;
}
// Mass, inertia and envelope of the solid between that surface and the metal's top face (zTop). SI units.
export function trimBody(blade, trim, contourR, zTop, spin = 1) {
  if (!trimOn(trim)) return null; let V = 0, Iz = 0, sz = 0, sx = 0, sy = 0, hmax = 0, rmax = 0, rtop = 0;
  for (const { nu, nv, P, share } of trimPatches(blade, trim, contourR, spin)) {
    const w = nv + 1; for (let i = 0; i < P.length; i += 3) { const r = dm.hypot(P[i], P[i + 1]); if (r > rmax) rmax = r; if (P[i + 2] > hmax) hmax = P[i + 2]; }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = (i * w + j) * 3, b = a + 3, c = a + w * 3, d = c + 3, A = ab((P[d] - P[a]) * (P[c + 1] - P[b + 1]) - (P[c] - P[b]) * (P[d + 1] - P[a + 1])) / 2 * share, h = (P[a + 2] + P[b + 2] + P[c + 2] + P[d + 2]) / 4, x = (P[a] + P[b] + P[c] + P[d]) / 4, y = (P[a + 1] + P[b + 1] + P[c + 1] + P[d + 1]) / 4;
      V += A * h; Iz += A * h * (x * x + y * y); sz += A * h * h / 2; sx += A * h * x; sy += A * h * y;
    }
  }
  for (const { P } of trimPatches(blade, trim, contourR, spin)) for (let i = 0; i < P.length; i += 3) if (P[i + 2] > hmax * .93) rtop = Math.max(rtop, dm.hypot(P[i], P[i + 1]));
  const m = V * ABS; return { m, Iz: Iz * ABS, z: zTop + sz / V, h: 2 * sz / V, cx: sx * ABS, cy: sy * ABS, R: rmax, Rtop: rtop, top: zTop + hmax };
}
