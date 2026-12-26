// Crazy mode's journey, as a function of time. Purely for show: the battle inside the stadium is the same one either way.
export const LEGS = { entry: 8.5, sea: 9.5, space: 9, concert: 9, lava: 8.5, city: 9, abyss: 9, clock: 8.5, aurora: 8.5, fractal: 8.5, glitch: 8 }, ORDER = Object.keys(LEGS), SPOUT = 2.2;
export const WORLDS = { trip: 'Everything, one after another', entry: 'Burning up', sea: 'Storm sea', space: 'Black hole', concert: 'Sold-out show', lava: 'Volcano', city: 'Neon city', abyss: 'Deep ocean', clock: 'Giant clock', aurora: 'Northern lights', fractal: 'Fractal dimension', glitch: 'Digital void' };
// wavelength cm, height cm, heading, angular speed, phase. The ocean shader draws these same waves, so the stadium really sits on them.
export const WAVES = [[150, 6.5, 0.5, 1.55, 0], [95, 3.2, 1.7, 2.15, 1.3], [60, 1.6, -0.6, 2.9, 4.1]].map(([L, A, d, w, f]) => { const k = 6.283185 / L; return { kx: k * Math.cos(d), ky: k * Math.sin(d), A, w, f }; });
export const step = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const TOTAL = ORDER.reduce((a, k) => a + LEGS[k], 0), bags = new Map();
// the first lap has a fixed order; later laps are shuffled, never the same place twice running
const lap = n => { if (!n) return ORDER; if (bags.has(n)) return bags.get(n); let q = n * 7919 + 13; const r = () => (q = (q * 16807) % 2147483647) / 2147483647, L = ORDER.slice(); r(); for (let i = L.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [L[i], L[j]] = [L[j], L[i]]; } if (L[0] === lap(n - 1).at(-1)) L.push(L.shift()); bags.set(n, L); return L; };
// rx, ry: how the stadium leans. heave: cm. heat, lift, swell: 0 to 1 and a bit
export function ride(t, world, o = {}, ready = null) {
  const fixed = world && world !== 'trip'; if (fixed) { o.w = world; o.D = LEGS[world]; o.visit = Math.floor(t / o.D); o.u = t - o.visit * o.D; } else { const n = Math.floor(t / TOTAL); let u = t - n * TOTAL, i = 0; const L = lap(n); while (i < L.length - 1 && u >= LEGS[L[i]]) u -= LEGS[L[i++]]; o.w = L[i]; o.D = LEGS[o.w]; o.u = u; o.visit = n * 20 + i; }
  if (ready && !ready.has(o.w)) o.w = [...ready][o.visit % ready.size] || 'entry';
  const u = o.u, D = o.D, s = (f, p) => Math.sin(6.283185 * f * t + p); o.rx = o.ry = o.heave = o.heat = o.lift = o.swell = 0;
  switch (o.w) {
    case 'entry': { const h = o.heat = step(0.1, 1.6, u) * (1 - 0.8 * step(D - 1.1, D - 0.1, u)); o.rx = 0.10 * s(0.23, 0) + h * (0.035 * s(1.3, 1) + 0.007 * s(6.1, 2)); o.ry = 0.10 * s(0.19, 2) + h * (0.035 * s(1.1, 4) + 0.007 * s(7.3, 1)); o.heave = 0.25 * h * s(5.1, 0); break; }
    case 'sea': { const E = o.swell = 0.62 + 0.62 * step(2.4, 3.6, u) * (1 - step(5.6, 7, u)), up = o.lift = fixed ? 0 : step(D - SPOUT, D, u); let z = 0, zx = 0, zy = 0; for (const w of WAVES) { const p = w.f - w.w * t; z += w.A * Math.sin(p); zx += w.A * w.kx * Math.cos(p); zy += w.A * w.ky * Math.cos(p); } o.ry = -zx * E * (1 - up); o.rx = zy * E * (1 - up); o.heave = z * E; break; }
    case 'space': o.rx = 0.24 * s(0.111, 0); o.ry = 0.24 * s(0.092, 1.6); break;
    case 'lava': o.rx = 0.09 * s(0.21, 0) + 0.03 * s(0.7, 1); o.ry = 0.09 * s(0.17, 2) + 0.03 * s(0.6, 3); o.heave = 1.2 * s(0.4, 0); o.heat = 0.45 + 0.1 * s(0.5, 0); break;
    case 'city': o.rx = 0.06 * s(0.3, 0); o.ry = 0.26 * s(0.16, 0); o.heave = 0.6 * s(0.5, 1); break;      // banks as it flies
    case 'abyss': o.rx = 0.12 * s(0.12, 0); o.ry = 0.12 * s(0.1, 2); o.heave = 2.4 * s(0.13, 0); break;
    case 'fractal': o.rx = 0.3 * s(0.08, 0); o.ry = 0.3 * s(0.07, 1); break;
    case 'concert': o.heave = 0.35 * Math.abs(s(1.0667, 0)); break;      // the floor bounces with the crowd
    case 'clock': { const k = Math.floor(t * 2), f = Math.min(1, (t * 2 - k) * 5), a = 0.035 * Math.sin(k * 2.4), b = 0.035 * Math.sin((k + 1) * 2.4), e = f * f * (3 - 2 * f) + 0.18 * Math.sin(f * 9) * (1 - f); o.rx = a + (b - a) * e; o.ry = o.rx * 0.6; break; }      // jerks with every tick
    case 'aurora': o.rx = 0.05 * s(0.11, 0); o.ry = 0.05 * s(0.09, 1); o.heave = 0.8 * s(0.15, 0); break;
    case 'glitch': { const k = Math.floor(t * 3), j = ((k * 7919) % 13) > 9 ? 1 : 0; o.rx = 0.05 * s(0.2, 0) + j * 0.06 * Math.sin(k * 3.7); o.ry = 0.05 * s(0.23, 1) + j * 0.06 * Math.cos(k * 5.1); break; }
  }
  o.cut = Math.max(1 - u / 0.4, u > D - 0.28 ? (u - D + 0.28) / 0.28 : 0, 0); if (fixed && o.w !== 'entry' && o.visit) o.cut = 0; return o;
}
