// Crazy mode's journey, as a function of time. Purely for show: the battle inside the stadium is the same one either way.
//   entry: the stadium falls through an atmosphere, burning.  sea: it lands on rough water and rides the waves until a waterspout takes it up.  space: over a black hole, which throws it back.
export const LEGS = { entry: 9, sea: 11, space: 10 }, ORDER = ['entry', 'sea', 'space'], SPOUT = 2.6;
export const WORLDS = { trip: 'The whole trip', entry: 'Burning up', sea: 'Storm sea', space: 'Black hole' };
// wavelength cm, height cm, heading, angular speed, phase. The ocean shader draws these same waves, so the stadium really sits on them.
export const WAVES = [[150, 6.5, 0.5, 1.55, 0], [95, 3.2, 1.7, 2.15, 1.3], [60, 1.6, -0.6, 2.9, 4.1]].map(([L, A, d, w, f]) => { const k = 6.283185 / L; return { kx: k * Math.cos(d), ky: k * Math.sin(d), A, w, f }; });
export const step = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
// rx, ry: how the stadium leans. heave: cm. heat, lift, swell: 0 to 1 and a bit
export function ride(t, world, o = {}) {
  let L = 0; for (const k of ORDER) L += LEGS[k]; if (world && world !== 'trip') { o.w = world; o.D = LEGS[world]; o.visit = Math.floor(t / o.D); o.u = t - o.visit * o.D; }
  else { o.visit = Math.floor(t / L); let u = t - o.visit * L; for (const k of ORDER) { o.w = k; o.D = LEGS[k]; o.u = u; if (u < LEGS[k]) break; u -= LEGS[k]; } }
  const u = o.u, D = o.D, s = (f, p) => Math.sin(6.283185 * f * t + p); o.rx = o.ry = o.heave = o.heat = o.lift = o.swell = 0;
  if (o.w === 'entry') { const h = o.heat = step(0.1, 1.6, u) * (1 - 0.8 * step(D - 1.1, D - 0.1, u)); o.rx = 0.10 * s(0.23, 0) + h * (0.035 * s(1.3, 1) + 0.007 * s(6.1, 2)); o.ry = 0.10 * s(0.19, 2) + h * (0.035 * s(1.1, 4) + 0.007 * s(7.3, 1)); o.heave = 0.25 * h * s(5.1, 0); }
  else if (o.w === 'sea') { const E = o.swell = 0.62 + 0.62 * step(2.6, 3.8, u) * (1 - step(6.2, 7.8, u)), up = o.lift = world === 'sea' ? 0 : step(D - SPOUT, D, u); let z = 0, zx = 0, zy = 0; for (const w of WAVES) { const p = w.f - w.w * t; z += w.A * Math.sin(p); zx += w.A * w.kx * Math.cos(p); zy += w.A * w.ky * Math.cos(p); } o.ry = -zx * E * (1 - up); o.rx = zy * E * (1 - up); o.heave = z * E; }
  else { const a = 6.283185 * t / 9; o.rx = 0.24 * Math.sin(a); o.ry = 0.24 * Math.cos(a * 0.83); }
  const loop = world && world !== 'trip'; o.cut = Math.max(1 - u / 0.5, u > D - 0.3 && !(loop && o.w !== 'entry') ? (u - D + 0.3) / 0.3 : 0, 0); if (loop && o.w !== 'entry' && o.visit) o.cut = 0; return o;
}
