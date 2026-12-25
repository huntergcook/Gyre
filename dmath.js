// Elementary functions built only from + - * / and sqrt, which IEEE 754 pins down exactly.
// Math.sin and friends may differ in the last bit between browsers, and in a chaotic system that changes who wins.
const P1 = 1.5707963267341256, P2 = 6.077100506506192e-11, S2 = Math.SQRT2;
function ks(x) { const z = x * x; return x * (1 + z * (-1 / 6 + z * (1 / 120 + z * (-1 / 5040 + z * (1 / 362880 + z * (-1 / 39916800 + z * (1 / 6227020800 - z / 1307674368000))))))); }
function kc(x) { const z = x * x; return 1 + z * (-0.5 + z * (1 / 24 + z * (-1 / 720 + z * (1 / 40320 + z * (-1 / 3628800 + z * (1 / 479001600 - z / 87178291200)))))); }
export function sin(x) { const k = Math.round(x * 0.6366197723675814), r = x - k * P1 - k * P2; switch (((k % 4) + 4) % 4) { case 0: return ks(r); case 1: return kc(r); case 2: return -ks(r); } return -kc(r); }
export function cos(x) { const k = Math.round(x * 0.6366197723675814), r = x - k * P1 - k * P2; switch (((k % 4) + 4) % 4) { case 0: return kc(r); case 1: return -ks(r); case 2: return -kc(r); } return ks(r); }
export const tan = x => sin(x) / cos(x);
export function atan(x) {
  if (x < 0) return -atan(-x); let a = 0, inv = false; if (x > 1) { x = 1 / x; inv = true; } if (x > 0.2679491924311227) { x = (x * 1.7320508075688772 - 1) / (1.7320508075688772 + x); a = 0.5235987755982988; }
  const z = x * x; let s = 0; for (let n = 25; n >= 1; n -= 2) s = 1 / n - z * s; a += x * s; return inv ? 1.5707963267948966 - a : a;
}
export function atan2(y, x) { if (x > 0) return atan(y / x); if (x < 0) return y >= 0 ? atan(y / x) + Math.PI : atan(y / x) - Math.PI; return y > 0 ? Math.PI / 2 : y < 0 ? -Math.PI / 2 : 0; }
export const acos = x => atan2(Math.sqrt(Math.max(0, 1 - x * x)), x);
export function log(x) { let k = 0; while (x > S2) { x *= 0.5; k++; } while (x < 0.5 * S2) { x *= 2; k--; } const s = (x - 1) / (x + 1), z = s * s; let t = 0; for (let n = 21; n >= 1; n -= 2) t = 1 / n + z * t; return 2 * s * t + k * 0.6931471805599453; }
export function exp(x) { const k = Math.round(x * 1.4426950408889634), r = x - k * 0.6931471805599453; let t = 1; for (let n = 15; n >= 1; n--) t = 1 + t * r / n; for (let i = 0; i < k; i++) t *= 2; for (let i = 0; i > k; i--) t *= 0.5; return t; }
export const pow = (x, y) => x > 0 ? exp(y * log(x)) : y === 0 ? 1 : 0;
export function cbrt(x) { if (x <= 0) return 0; let y = exp(log(x) / 3); return y - (y * y * y - x) / (3 * y * y); }
export const hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
export const ip = (x, n) => { let r = 1; for (let i = 0; i < n; i++) r *= x; return r; };
