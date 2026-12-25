// Vibration of the actual blade shape. The blade is cut into NE curved-beam slices whose width follows the outline (lobes, notches,
// chips, missing teeth) and whose thickness is the blade's. Each slice is a 3D Timoshenko beam: bending both ways, shear, twist, stretch.
// Gives every ringing frequency and its shape round the rim, so where a hit lands decides which tones it excites.
import { METALS, contour } from './parts.js';
import * as dm from './dmath.js';                         // same bits on every browser: the battle itself uses these modes
const TAU = Math.PI * 2, memo = new Map(), p2 = x => x * x, p3 = x => x * x * x, p4 = x => x * x * x * x;
export function solveModes(blade, spin = 1, R = null, count = 12, NE = 48) {
  const ND = NE * 6, key = R ? null : JSON.stringify([blade, spin, count, NE]); if (key && memo.has(key)) return memo.get(key);
  const m = METALS[blade.metal], C = R || contour(blade, spin), Nc = C.length, ri = blade.inner * 1e-3, t = blade.thick * 1e-3, fill = blade.fill ?? 0.78, E = m.E * 1e9 * 0.67, G = E / (2 * (1 + m.nu)), rho = m.rho * fill;      // 0.78 of the metal is there; the windows cost more stiffness (0.67) than mass
  const X = [], w = []; for (let i = 0; i < NE; i++) { let a = 0; const c = i / NE * Nc, h = Nc / NE / 2; let n = 0; for (let k = Math.ceil(c - h); k < c + h; k++) { a += C[(k + Nc) % Nc]; n++; } const ro = a / n; w.push(ro - ri); const r = (ro + ri) / 2, th = i / NE * TAU; X.push([r * dm.cos(th), r * dm.sin(th), 0]); }
  const K = new Float64Array(ND * ND), M = new Float64Array(ND * ND);
  for (let e = 0; e < NE; e++) {
    const f = (e + 1) % NE, dx = X[f][0] - X[e][0], dy = X[f][1] - X[e][1], L = dm.hypot(dx, dy), c = dx / L, s = dy / L, b = (w[e] + w[f]) / 2, A = b * t;      // local x along, y in plane, z up
    const Iz = t * p3(b) / 12, Iy = b * p3(t) / 12, lo = Math.min(b, t), hi = Math.max(b, t), J = hi * p3(lo) * (1 / 3 - 0.21 * lo / hi * (1 - p4(lo) / (12 * p4(hi)))), ks = 5 / 6;
    const curve = L / 2, k = Array.from({ length: 12 }, () => new Float64Array(12)), q = Array.from({ length: 12 }, () => new Float64Array(12)), set = (Q, i, j, v) => { Q[i][j] += v; if (i !== j) Q[j][i] += v; };
    set(k, 0, 0, E * A / L); set(k, 6, 6, E * A / L); set(k, 0, 6, -E * A / L); set(k, 3, 3, G * J / L); set(k, 9, 9, G * J / L); set(k, 3, 9, -G * J / L);
    for (const [v, r, I, g] of [[1, 5, Iz, 1], [2, 4, Iy, -1]]) {
      const P = 12 * E * I / (ks * G * A * L * L), B = E * I / (p3(L) * (1 + P)); set(k, v, v, 12 * B); set(k, v + 6, v + 6, 12 * B); set(k, v, v + 6, -12 * B);
      set(k, v, r, g * 6 * L * B); set(k, v, r + 6, g * 6 * L * B); set(k, v + 6, r, -g * 6 * L * B); set(k, v + 6, r + 6, -g * 6 * L * B); set(k, r, r, (4 + P) * L * L * B); set(k, r + 6, r + 6, (4 + P) * L * L * B); set(k, r, r + 6, (2 - P) * L * L * B);
      const mm = rho * A * L / 420; set(q, v, v, 156 * mm); set(q, v + 6, v + 6, 156 * mm); set(q, v, v + 6, 54 * mm); set(q, v, r, g * 22 * L * mm); set(q, v + 6, r + 6, -g * 22 * L * mm); set(q, v, r + 6, -g * 13 * L * mm); set(q, v + 6, r, g * 13 * L * mm); set(q, r, r, 4 * L * L * mm); set(q, r + 6, r + 6, 4 * L * L * mm); set(q, r, r + 6, -3 * L * L * mm);
      const ri_ = rho * I / (30 * L); set(q, v, v, 36 * ri_); set(q, v + 6, v + 6, 36 * ri_); set(q, v, v + 6, -36 * ri_); set(q, v, r, g * 3 * L * ri_); set(q, v, r + 6, g * 3 * L * ri_); set(q, v + 6, r, -g * 3 * L * ri_); set(q, v + 6, r + 6, -g * 3 * L * ri_); set(q, r, r, 4 * L * L * ri_); set(q, r + 6, r + 6, 4 * L * L * ri_); set(q, r, r + 6, -L * L * ri_);
    }
    const ma = rho * A * L / 6, mj = rho * (Iy + Iz) * L / 6; set(q, 0, 0, 2 * ma); set(q, 6, 6, 2 * ma); set(q, 0, 6, ma); set(q, 3, 3, 2 * mj); set(q, 9, 9, 2 * mj); set(q, 3, 9, mj);
    const T = (i, j) => { const u = i % 3, v = j % 3; if ((i / 3 | 0) !== (j / 3 | 0)) return 0; return u === 2 || v === 2 ? +(u === v) : u === 0 ? (v === 0 ? c : s) : (v === 0 ? -s : c); }, id = i => (i < 6 ? e : f) * 6 + i % 6;
    for (const [Q, O] of [[k, K], [q, M]]) { const Y = Array.from({ length: 12 }, () => new Float64Array(12)); for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let a = 0; for (let l = 0; l < 12; l++) a += Q[i][l] * T(l, j); Y[i][j] = a; } for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let a = 0; for (let l = 0; l < 12; l++) a += T(l, i) * Y[l][j]; O[id(i) * ND + id(j)] += a; } }
  }
  // shift so rigid motion is invertible, Cholesky, then subspace iteration
  let tr = 0, tm = 0; for (let i = 0; i < NE; i++) { tr += K[(i * 6 + 2) * (ND + 1)]; tm += M[(i * 6 + 2) * (ND + 1)]; } const sh = p2(TAU * 900), S = new Float64Array(ND * ND); for (let i = 0; i < ND * ND; i++) S[i] = K[i] + sh * M[i];
  for (let j = 0; j < ND; j++) { let d = S[j * ND + j]; for (let l = 0; l < j; l++) d -= p2(S[j * ND + l]); d = Math.sqrt(d); S[j * ND + j] = d; for (let i = j + 1; i < ND; i++) { let a = S[i * ND + j]; if (!a && i - j > 12 && i < ND - 6) { S[i * ND + j] = 0; continue; } for (let l = 0; l < j; l++) a -= S[i * ND + l] * S[j * ND + l]; S[i * ND + j] = a / d; } }
  const p = count + 14, V = Array.from({ length: p }, (_, a) => Float64Array.from({ length: ND }, (_, i) => dm.sin((a + 1) * (i + 1) * 1.7 + a * a) + 0.3 * dm.cos(i * (a + 2)))), mul = (Q, v) => { const o = new Float64Array(ND); for (let i = 0; i < ND; i++) { let a = 0; const r = i * ND; for (let j = 0; j < ND; j++) a += Q[r + j] * v[j]; o[i] = a; } return o; };
  let lam = null; for (let it = 0; it < 14; it++) {
    const Y = V.map(v => { const y = mul(M, v); for (let i = 0; i < ND; i++) { let a = y[i]; for (let l = 0; l < i; l++) a -= S[i * ND + l] * y[l]; y[i] = a / S[i * ND + i]; } for (let i = ND - 1; i >= 0; i--) { let a = y[i]; for (let l = i + 1; l < ND; l++) a -= S[l * ND + i] * y[l]; y[i] = a / S[i * ND + i]; } return y; });
    const KY = Y.map(y => mul(K, y)), MY = Y.map(y => mul(M, y)), dot = (a, b) => { let s = 0; for (let i = 0; i < ND; i++) s += a[i] * b[i]; return s; };
    // reduced problem: make M identity (Cholesky), then Jacobi
    const a = Y.map(y => KY.map(k => dot(y, k))), b = Y.map(y => MY.map(k => dot(y, k))), L = b.map(r => r.slice()); for (let j = 0; j < p; j++) { for (let l = 0; l < j; l++) L[j][j] -= L[j][l] * L[j][l]; L[j][j] = Math.sqrt(Math.max(1e-300, L[j][j])); for (let i = j + 1; i < p; i++) { for (let l = 0; l < j; l++) L[i][j] -= L[i][l] * L[j][l]; L[i][j] /= L[j][j]; } }
    const fw = v => { const o = v.slice(); for (let i = 0; i < p; i++) { for (let l = 0; l < i; l++) o[i] -= L[i][l] * o[l]; o[i] /= L[i][i]; } return o; }; let H = a.map(fw); H = H[0].map((_, j) => H.map(r => r[j])).map(fw); const U = H.map((_, i) => H.map((_, j) => +(i === j)));
    for (let sw = 0; sw < 12; sw++) { let off = 0; for (let i = 0; i < p; i++) for (let j = i + 1; j < p; j++) { const h = H[i][j]; if (Math.abs(h) < 1e-14 * Math.sqrt(Math.abs(H[i][i] * H[j][j]) + 1e-300)) continue; off = 1; const th = (H[j][j] - H[i][i]) / (2 * h), tt = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(1 + th * th)), cc = 1 / Math.sqrt(1 + tt * tt), ss = tt * cc; for (let l = 0; l < p; l++) { const x = H[l][i], y = H[l][j]; H[l][i] = cc * x - ss * y; H[l][j] = ss * x + cc * y; } for (let l = 0; l < p; l++) { const x = H[i][l], y = H[j][l]; H[i][l] = cc * x - ss * y; H[j][l] = ss * x + cc * y; const u = U[l][i], v = U[l][j]; U[l][i] = cc * u - ss * v; U[l][j] = ss * u + cc * v; } } if (!off) break; }
    lam = H.map((r, i) => [r[i], i]).sort((x, y) => x[0] - y[0]); lam.forEach(([, i], n) => { const z = U.map(r => r[i]); for (let r = p - 1; r >= 0; r--) { for (let l = r + 1; l < p; l++) z[r] -= L[l][r] * z[l]; z[r] /= L[r][r]; } const v = V[n]; v.fill(0); for (let y = 0; y < p; y++) for (let i = 0; i < ND; i++) v[i] += z[y] * Y[y][i]; });
  }
  const out = []; lam.forEach(([l], n) => {
    const f = Math.sqrt(Math.max(0, l)) / TAU; if (f < 200 || out.length >= count) return; const v = V[n], rad = new Float32Array(NE), tan = new Float32Array(NE), ax = new Float32Array(NE); let ip = 0, op = 0;
    for (let i = 0; i < NE; i++) { const c = dm.cos(i / NE * TAU), s = dm.sin(i / NE * TAU); rad[i] = v[i * 6] * c + v[i * 6 + 1] * s; tan[i] = v[i * 6 + 1] * c - v[i * 6] * s; ax[i] = v[i * 6 + 2]; ip += p2(rad[i]) + p2(tan[i]); op += p2(ax[i]); }
    const S = ip > op ? rad : ax; let best = 0, nd = 0; for (let k = 1; k < 9; k++) { let a = 0, b = 0; for (let i = 0; i < NE; i++) { a += S[i] * dm.cos(k * i / NE * TAU); b += S[i] * dm.sin(k * i / NE * TAU); } if (a * a + b * b > best) { best = a * a + b * b; nd = k; } }
    out.push({ f, n: nd, plane: ip > op, rad, tan, ax });      // shapes are mass-normalised: velocity at a point from an impulse J is J * phi^2 (SI)
  }); if (key) memo.set(key, out); return out;
}
