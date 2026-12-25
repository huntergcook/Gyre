// Pull the same numbers out of any sound, recorded or simulated: when things hit, how fast each hit dies away, and what it rings at.
const TAU = 2 * Math.PI;
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= n; l <<= 1) { const w = -TAU / l, h = l >> 1; for (let i = 0; i < n; i += l) for (let k = 0; k < h; k++) { const c = Math.cos(w * k), s = Math.sin(w * k), a = i + k, b = a + h, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } } }
export function analyse(x, fs, max = 40) {
  // band above 2 kHz, where the metal rings and the dish does not
  const h = Math.max(1, Math.round(fs * .001)), k = Math.exp(-TAU * 2000 / fs), n = Math.floor(x.length / h), e = new Float32Array(n); let lp = 0, l2 = 0; for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < h; j++) { const v = x[i * h + j]; lp = v + (lp - v) * k; const a = v - lp; l2 = a + (l2 - a) * k; const b = a - l2; s += b * b; } e[i] = Math.sqrt(s / h); }
  const srt = Float32Array.from(e).sort(), bed = srt[n * .3 | 0] + 1e-7, top = srt[n * .999 | 0], hits = []; let last = -999;
  for (let i = 3; i < n - 60; i++) if (e[i] > bed * 6 && e[i] > top * .08 && e[i] > 2.5 * Math.max(e[i - 2], e[i - 3]) && i - last > 40) { let p = i; for (let j = i; j < i + 5; j++) if (e[j] > e[p]) p = j; hits.push(p); last = i; }
  hits.sort((a, b) => e[b] - e[a]); hits.length = Math.min(hits.length, max); const M = 2048, S = new Float64Array(M / 2), dec = [];
  for (const p of hits) {
    let j = p; while (j < n && e[j] > e[p] * .1 && j - p < 150) j++; const clear = e[p] * .1 > bed * 1.5; if (clear && j - p < 150) dec.push(j - p); const re = new Float64Array(M), im = new Float64Array(M), o = p * h; for (let i = 0; i < M; i++) re[i] = (x[o + i] || 0) * (.5 - .5 * Math.cos(TAU * i / M)); fft(re, im); let m = 0; const P = new Float64Array(M / 2); for (let i = 0; i < M / 2; i++) { P[i] = re[i] ** 2 + im[i] ** 2; if (i * fs / M > 1500) m = Math.max(m, P[i]); } for (let i = 0; i < M / 2; i++) S[i] += P[i] / (m || 1); }
  const peaks = []; for (let i = 3; i < M / 2 - 3; i++) { const f = i * fs / M; if (f < 1800 || f > 16000) continue; if (S[i] > S[i - 1] && S[i] >= S[i + 1] && S[i] > S[i - 3] && S[i] > S[i + 3]) peaks.push([f, S[i]]); } peaks.sort((a, b) => b[1] - a[1]); dec.sort((a, b) => a - b); const q = f => dec.length ? dec[Math.min(dec.length - 1, dec.length * f | 0)] : null;
  { const m = peaks[0]?.[1] || 0; while (peaks.length && peaks.at(-1)[1] < m * .05) peaks.pop(); }
  const bands = []; for (let f = 200; f < 16000; f *= 1.12) { let s = 0, c = 0; for (let i = Math.floor(f * M / fs); i <= f * 1.12 * M / fs; i++) if (i < M / 2) { s += S[i]; c++; } bands.push([f * 1.058, 10 * Math.log10(s / (c || 1) + 1e-9)]); } const mx = Math.max(...bands.map(b => b[1])); for (const b of bands) b[1] -= mx;
  return { hits: hits.length, decay: q(.5), lo: q(.15), hi: q(.85), peaks: peaks.slice(0, 5).map(p => p[0]).sort((a, b) => a - b), bands };
}
