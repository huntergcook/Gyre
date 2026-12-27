// The places you can drive a top through. Built from a seed, the same way in the physics worker and on the page, so only cell numbers ever travel between them.
const TAU = Math.PI * 2;
function rng(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// facade styles the renderer knows
export const ST = { glass: 0, grid: 1, brick: 2, deco: 3, garage: 4, stone: 5, timber: 6, plain: 7, rack: 8, block: 9, crane: 10, thatch: 11, slate: 12 };
export const MAPS = { city: { name: 'Downtown', note: 'Towers, offices and brick blocks. Cut the ground floor and let gravity do the rest.' }, castle: { name: 'Castle', note: 'Curtain walls and round towers of cut stone, with a timber village inside.' }, market: { name: 'Supermarket', note: 'Your top at half a metre wide, loose in the aisles after closing time.' } };
// lattice structure from a test function. p is the centre of its footprint on the ground.
function lattice(o, f) {
  const [nx, ny, nz] = o.n, cells = []; for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = f(i, j, k); if (v === false || v == null) continue; cells.push(v === true || v === 0 ? [i, j, k] : [i, j, k, v]); }
  const y = o.yaw || 0, cx = nx * o.c[0] / 2, cy = ny * o.c[1] / 2, C = Math.cos(y), S = Math.sin(y); return { ...o, cells, p: [o.at[0] - C * cx + S * cy, o.at[1] - S * cx - C * cy, o.at[2] || 0] };
}
const inr = (r, a, b) => Math.floor(a + r() * (b - a + 1));

// ---------- downtown ----------
const CK = {
  car: { s: [4.4, 1.8, 1.45], m: 1450, cz: .38, cap: 2.2e5, tough: 1.1e5, brk: 'dent', hits: 4, rub: [1, 4, .35], snd: 'metal', glass: 14, alarm: true },
  van: { s: [5.6, 2.1, 2.4], m: 2600, cz: .4, cap: 2.6e5, tough: 1.6e5, brk: 'dent', hits: 4, rub: [1, 5, .4], snd: 'metal', glass: 10, alarm: true },
  bus: { s: [12, 2.55, 3.1], m: 12500, cz: .38, cap: 5e5, tough: 5e5, brk: 'dent', hits: 5, rub: [1, 8, .5], snd: 'metal', glass: 40 },
  tree: { s: [.7, .7, 8.5], m: 1900, cz: .55, anchor: 9e4, cap: 1.4e5, tough: 9e4, brk: 'gone', rub: [4, 5, .28], snd: 'wood', leaf: 40 },
  lamp: { s: [.35, .35, 8], m: 190, cz: .4, anchor: 1.8e4, cap: 9e4, tough: 6e4, brk: 'dent', hits: 3, rub: [1, 2, .15], snd: 'metal' },
  signal: { s: [.35, .35, 5.6], m: 160, cz: .5, anchor: 1.8e4, cap: 9e4, tough: 6e4, brk: 'dent', hits: 3, rub: [1, 2, .15], snd: 'metal' },
  hydrant: { s: [.45, .45, .9], m: 150, anchor: 2.5e4, cap: 3e5, tough: 3e5, brk: 'dent', hits: 9, snd: 'metal', jet: true },
  tank: { s: [3.6, 3.6, 5], m: 9000, cz: .62, cap: 6e4, tough: 6e4, brk: 'gone', rub: [4, 9, .4], round: true, snd: 'wood', liq: '#8fb4c4', splash: 9 },
  ac: { s: [2.6, 2, 1.6], m: 900, cap: 9e4, tough: 6e4, brk: 'dent', hits: 2, rub: [1, 4, .35], snd: 'metal' },
  kiosk: { s: [2.6, 2.2, 2.7], m: 1100, cap: 5e4, tough: 6e4, brk: 'gone', rub: [4, 6, .3], snd: 'wood', glass: 8 },
  bench: { s: [2, .6, .9], m: 90, cap: 3e4, tough: 1.2e4, brk: 'gone', rub: [4, 4, .14], snd: 'wood' },
};
function city(r) {
  const P = 64, B = 44, n = 6, structs = [], props = [], roads = [], blocks = [], cell = [4, 4, 3.6]; const half = n * P / 2;
  const add = (k, x, y, yaw = 0, z = 0) => props.push({ k, p: [x, y, z], yaw, v: r() }), palette = ['brick', 'brick', 'grid', 'grid', 'glass', 'deco', 'garage'];
  const put = (k, x, y, yaw, z = 0) => { const s = CK[k].s, C = Math.cos(yaw), S = Math.sin(yaw); add(k, x - C * s[0] / 2 + S * s[1] / 2, y - S * s[0] / 2 - C * s[1] / 2, yaw, z); };
  const tower = (x, y, nx, ny, nz, st) => {
    const sty = ST[st], mat = { glass: 'steel', grid: 'rc', brick: 'brick', deco: 'rc', garage: 'rc' }[st], seed = r(); let f = () => true; const sb = st === 'deco' ? 3 : st === 'glass' && r() < .5 ? 2 : 0, L = r() < .35 && nx > 5 && ny > 5 && st !== 'garage';
    if (sb) { const a = Math.floor(nz * (.42 + r() * .15)), b = Math.floor(nz * (.72 + r() * .1)); f = (i, j, k) => { const q = k >= b ? 2 : k >= a ? 1 : 0; return i >= q && j >= q && i < nx - q && j < ny - q; }; if (nx < 6) f = () => true; } else if (L) f = (i, j) => i < nx / 2 || j < ny / 2;
    const s = lattice({ n: [nx, ny, nz], c: cell, at: [x, y], mat, style: sty, seed, snd: st === 'brick' ? 2 : st === 'glass' ? 1 : 0, wall: r(), sign: r() < .5 }, f); structs.push(s);
    const top = (nz) * cell[2], q = sb && nx >= 6 ? 2 : 0, w = (nx - 2 * q) * 4 / 2 - 2.5; if (!L) { if (st === 'brick' && nz > 4 && r() < .6) put('tank', x + (r() - .5) * w, y + (r() - .5) * w, 0, top + .02); else for (let i = inr(r, 1, 3); i--;) put('ac', x + (i - 1) * Math.min(4, w * .7), y + (r() - .5) * w, 0, top + .02); }
  };
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    const x = (a - (n - 1) / 2) * P, y = (b - (n - 1) / 2) * P, d = Math.max(Math.abs(a - 2.5), Math.abs(b - 2.5)), u = r(), core = d < 2; const home = a === 2 && b === 2; let kind;
    if (home) kind = 'plaza'; else if (a === 4 && b === 1) kind = 'park'; else if (a === 1 && b === 4) kind = 'lot'; else kind = core ? (u < .55 ? 'tower' : u < .8 ? 'pair' : 'four') : d < 2.6 && u < .16 ? 'tower' : u < .45 ? 'pair' : 'four'; blocks.push({ x, y, kind });
    if (kind === 'tower') { const h = core ? inr(r, 26, 44) : inr(r, 15, 24); tower(x, y, 9, 9, h, r() < .5 ? 'glass' : r() < .6 ? 'deco' : 'grid'); for (const [i, j] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) if (r() < .7) put('tree', x + i * 20.2, y + j * 20.2, 0); }
    else if (kind === 'pair') { const o = r() < .5; for (const q of [-1, 1]) { const st = palette[Math.floor(r() * palette.length)], h = st === 'brick' ? inr(r, 5, 9) : st === 'garage' ? inr(r, 4, 6) : inr(r, 8, core ? 24 : 15); o ? tower(x + q * 11.5, y, 5, 10, h, st) : tower(x, y + q * 11.5, 10, 5, h, st); } }
    else if (kind === 'four') for (const i of [-1, 1]) for (const j of [-1, 1]) { const st = r() < .55 ? 'brick' : palette[Math.floor(r() * palette.length)], h = st === 'brick' ? inr(r, 3, 8) : st === 'garage' ? inr(r, 3, 5) : inr(r, 6, core ? 16 : 11); tower(x + i * 11, y + j * 11, 5, 5, h, st === 'garage' ? 'grid' : st); }
    else if (kind === 'park') { for (let q = 0; q < 26; q++) { const A = r() * TAU, R = 7 + 14 * Math.sqrt(r()); put('tree', x + Math.cos(A) * R, y + Math.sin(A) * R, r() * 3); } for (let q = 0; q < 8; q++) put('bench', x + Math.cos(q * TAU / 8) * 6, y + Math.sin(q * TAU / 8) * 6, q * TAU / 8 + Math.PI / 2); put('kiosk', x + 17, y - 17, .3); }
    else if (kind === 'lot') for (let i = 0; i < 4; i++) for (let j = 0; j < 14; j++) if (r() < .82) put(r() < .12 ? 'van' : 'car', x - 16 + i * 10.6 + (r() - .5) * .3, y - 19.5 + j * 3, r() < .5 ? 0 : Math.PI);
    else { for (const [i, j] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) { put('tree', x + i * 18, y + j * 18, 0); put('bench', x + i * 13, y + j * 18, 0); } }
    // street furniture and parked cars along the kerb
    for (let q = 0; q < 4; q++) { const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q], at = (al, of) => [x + c * al - s * of, y + s * al + c * of]; for (const al of [-14, 14]) put('lamp', ...at(al, 21.2), 0); if (r() < .5) put('hydrant', ...at(-19, 21), 0); put('signal', ...at(20.8, 21.4), 0); for (let al = -15; al <= 15; al += 6.2) if (r() < .42) { const van = r() < .16; put(van ? 'van' : 'car', ...at(al + (r() - .5), 23.4), Math.atan2(s, c) + (r() < .85 ? 0 : Math.PI)); } }
  }
  for (let q = 0; q < 5; q++) { const o = r() < .5, l = (inr(r, 0, 4) - 2) * P, t = (r() - .5) * 300; if (Math.abs(l) + Math.abs(t) > 40) put('bus', o ? l + 3 : t, o ? t : l + 3, o ? Math.PI / 2 : 0); }
  return { id: 'city', L: 400, gs: 2, dt: 1 / 90, unit: 4, structs, props, kinds: CK, ground: { kind: 'city', P, B, n, blocks }, sky: 'day', top: { d: 15, rim: 135, v: 36, grip: 2.4, wind: .26, lean: .2, hold: 3.2, auth: 3, hop: 11, p: [-32, -32] }, cam: { dist: 60, h: .56 } };
}

// ---------- castle ----------
const KK = {
  tree: { s: [.6, .6, 8], m: 1500, cz: .55, anchor: 5e4, cap: 8e4, tough: 4e4, brk: 'gone', rub: [4, 5, .22], snd: 'wood', leaf: 34 },
  barrel: { s: [.75, .75, 1], m: 130, cap: 1.2e4, tough: 2.5e3, brk: 'gone', rub: [4, 5, .13], round: true, snd: 'wood', liq: '#5a1f22', splash: 1.6 },
  crate: { s: [1, 1, 1], m: 120, cap: 1.2e4, tough: 3e3, brk: 'gone', rub: [4, 6, .15], snd: 'wood' },
  hay: { s: [1.5, 1.1, 1.1], m: 180, cap: 6e3, tough: 4e3, brk: 'gone', rub: [5, 8, .22], snd: 'soft' },
  cart: { s: [3, 1.6, 1.5], m: 450, cap: 1.6e4, tough: 7e3, brk: 'gone', rub: [4, 9, .2], snd: 'wood' },
  tent: { s: [4.2, 4.2, 3.2], m: 160, cz: .3, cap: 5e3, tough: 4e3, brk: 'gone', rub: [5, 5, .3], snd: 'soft' },
  treb: { s: [6, 3, 7], m: 5200, cz: .35, cap: 6e4, tough: 4e4, brk: 'gone', rub: [4, 16, .32], snd: 'wood' },
  well: { s: [2.4, 2.4, 3], m: 5200, cz: .25, cap: 1.5e5, tough: 5e4, brk: 'gone', rub: [3, 10, .3], round: true, snd: 'stone' },
  fence: { s: [2.6, .22, 1.2], m: 70, anchor: 4e3, cap: 5e3, tough: 1.5e3, brk: 'gone', rub: [4, 4, .12], snd: 'wood' },
};
function castle(r) {
  const structs = [], props = [], c = [1.3, 1.3, 1.1], put = (k, x, y, yaw = 0, z = 0) => { const s = KK[k].s, C = Math.cos(yaw), S = Math.sin(yaw); props.push({ k, p: [x - C * s[0] / 2 + S * s[1] / 2, y - S * s[0] / 2 - C * s[1] / 2, z], yaw, v: r() }); };
  const wall = (x0, y0, x1, y1, h, gate) => {      // battlements, a wall walk and a stepped base
    const d = Math.hypot(x1 - x0, y1 - y0), yaw = Math.atan2(y1 - y0, x1 - x0), m = Math.max(1, Math.round(d / 17)), per = Math.floor(d / m / c[0]); for (let q = 0; q < m; q++) { const t = (q + .5) / m, w = per + 1; structs.push(lattice({ n: [w, 4, h + 2], c, at: [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], yaw, mat: 'stone', style: ST.stone, seed: r(), snd: 3 }, (i, j, k) => { if (gate && q === (m >> 1)) { const u = Math.abs(i - w / 2 + .5); if (k < 5 && u < 2.6 - (k > 3 ? 1 : 0)) return false; } if (k >= h) return j === 0 && (k === h || i % 3 !== 2); if (j === 0 && k > 1) return k < h; return j > 0 || k <= 1; })); }
  };
  const tower = (x, y, R, h, roof) => { const n = 2 * R + 1; structs.push(lattice({ n: [n, n, h + 2], c, at: [x, y], mat: 'stone', mats: ['stone', 'timber'], solid: [1, 1], style: ST.stone, styles: [ST.stone, ST.slate], seed: r(), snd: 3 }, (i, j, k) => { const d = Math.hypot(i - R, j - R); if (d > R + .35) return false; if (k >= h) return d > R - .75 && (k === h || Math.round(Math.atan2(j - R, i - R) / TAU * 16 + 32) % 2 === 0); if (d < R - 1.6) return k > 0 && k % 5 === 4 ? 1 : false; if (k % 5 === 2 && d > R - .8 && (i === R || j === R)) return d > R - .2 ? false : true; return true; })); if (roof) structs.push; };
  const A = 6, Rw = 41, V = Array.from({ length: A }, (_, i) => { const t = i / A * TAU + .3, q = Rw * (.94 + .14 * r()); return [Math.cos(t) * q, Math.sin(t) * q]; });
  V.forEach((v, i) => { const w = V[(i + 1) % A], d = Math.hypot(w[0] - v[0], w[1] - v[1]), e = 6.4 / d; wall(v[0] + (w[0] - v[0]) * e, v[1] + (w[1] - v[1]) * e, w[0] - (w[0] - v[0]) * e, w[1] - (w[1] - v[1]) * e, 8, i === 4 || i === 1); tower(v[0], v[1], 4, 13 + inr(r, 0, 3)); });
  // the keep: thick walls, timber floors, four turrets
  { const n = 15, h = 19; structs.push(lattice({ n: [n, n, h + 5], c, at: [-4, 6], yaw: .3, mat: 'stone', mats: ['stone', 'timber'], style: ST.stone, styles: [ST.stone, ST.plain], seed: r(), snd: 3 }, (i, j, k) => { const e = Math.min(i, j, n - 1 - i, n - 1 - j), tur = (i < 4 || i > n - 5) && (j < 4 || j > n - 5); if (k >= h) { if (tur) return k < h + 4 ? (e === 0 || i === 3 || j === 3 || i === n - 4 || j === n - 4 || k === h + 3) : e === 0 && (i + j) % 2 === 0; return k < h + 2 && e === 0 && (k === h || (i + j) % 2 === 0); } if (e >= 2) return k > 0 && k % 5 === 4 ? 1 : k === h - 1 ? 1 : false; if (k < 3 && j === 0 && Math.abs(i - 7) < 1.5) return false; if (k < 3 && j === 1 && Math.abs(i - 7) < 1.5) return false; if (k % 5 === 2 && k > 4 && e < 2 && (i % 4 === 3 || j % 4 === 3) && !tur) return e === 0 && ((j === 0 || j === n - 1) ? i % 4 === 3 : j % 4 === 3) ? false : true; return true; })); }
  // houses
  const house = (x, y, yaw) => { const w = inr(r, 4, 5), l = inr(r, 5, 7), h = 2, cc = [1.4, 1.4, 1.35], ro = Math.ceil(w / 2); structs.push(lattice({ n: [l, w, h + ro], c: cc, at: [x, y], yaw, mat: 'timber', mats: ['timber', 'thatch'], style: ST.timber, styles: [ST.timber, ST.thatch], seed: r(), snd: 4, roof: h }, (i, j, k) => { const e = Math.min(i, j, l - 1 - i, w - 1 - j); if (k < h) return e === 0 || k === h - 1 ? (k === 0 && j === 0 && i === (l >> 1) ? false : 0) : false; const q = k - h; return j >= q && j < w - q ? 1 : false; })); };
  const spots = []; const free = (x, y, d) => Math.hypot(x + 4, y - 6) > 15 + d && spots.every(s => Math.hypot(s[0] - x, s[1] - y) > s[2] + d); const place = (R0, R1, d, n, f) => { for (let q = 0, t = 0; q < n && t < 900; t++) { const a = r() * TAU, R = Math.sqrt(R0 * R0 + r() * (R1 * R1 - R0 * R0)), x = Math.cos(a) * R, y = Math.sin(a) * R; if (!free(x, y, d) || Math.hypot(x - 2, y + 66) < 9 + d) continue; spots.push([x, y, d]); f(x, y, a); q++; } };
  place(18, 31, 5.4, 7, (x, y, a) => house(x, y, a + Math.PI / 2)); place(55, 74, 5.8, 9, (x, y, a) => house(x, y, a + r())); put('well', 10, -9); place(16, 32, 1, 16, (x, y) => put(r() < .5 ? 'barrel' : 'crate', x, y, r() * 3)); place(15, 31, 2, 6, (x, y) => put('hay', x, y, r() * 3)); place(50, 75, 1.4, 14, (x, y) => put('hay', x, y, r() * 3)); place(52, 78, 2.6, 7, (x, y) => put('cart', x, y, r() * 6)); place(54, 74, 3.4, 7, (x, y) => put('tent', x, y, r() * 3)); place(56, 70, 5, 3, (x, y, a) => put('treb', x, y, a + Math.PI)); place(50, 80, 2.4, 60, (x, y) => put('tree', x, y, r() * 3)); place(50, 76, 2, 10, (x, y, a) => { for (let i = 0; i < 5; i++) put('fence', x + Math.cos(a) * i * 2.7, y + Math.sin(a) * i * 2.7, a); });
  return { id: 'castle', L: 176, gs: 1, dt: 1 / 110, unit: 1.25, structs, props, kinds: KK, ground: { kind: 'castle', V }, sky: 'evening', top: { d: 5, rim: 105, v: 18, grip: 2.4, wind: .34, lean: .2, hold: 5, auth: 3, hop: 4.5, p: [2, -66] }, cam: { dist: 21, h: .52 } };
}

// ---------- supermarket ----------
const MK = {
  can: { s: [.11, .11, .14], m: .6, cap: 450, tough: 9, brk: 'dent', hits: 3, round: true, snd: 'can', liq: '#a3341f', splash: .18, rub: [1, 1, .03] },
  bottle: { s: [.1, .1, .3], m: 1.1, cz: .4, cap: 260, tough: 1.6, brk: 'gone', round: true, snd: 'glass', liq: '#4a1420', splash: .3, glass: 9 },
  jar: { s: [.1, .1, .14], m: .7, cap: 260, tough: 1.6, brk: 'gone', round: true, snd: 'glass', liq: '#c4622a', splash: .2, glass: 7 },
  jug: { s: [.16, .16, .26], m: 3.8, cz: .45, cap: 320, tough: 14, brk: 'gone', snd: 'soft', liq: '#eceae2', splash: .55 },
  soda: { s: [.36, .24, .26], m: 6.5, cap: 420, tough: 16, brk: 'gone', snd: 'can', liq: '#6b3a1c', splash: .6, rub: [1, 4, .035] },
  cereal: { s: [.2, .08, .3], m: .45, cap: 90, tough: 5, brk: 'gone', snd: 'soft', crumbs: '#d9a441', rub: [5, 2, .05] },
  box: { s: [.24, .2, .18], m: 1, cap: 140, tough: 8, brk: 'gone', snd: 'soft', crumbs: '#c9b08a', rub: [5, 2, .05] },
  flour: { s: [.14, .1, .2], m: 1, cap: 90, tough: 4, brk: 'gone', snd: 'soft', powder: '#f3efe6' },
  paper: { s: [.34, .24, .24], m: .9, cap: 60, tough: 14, brk: 'gone', snd: 'soft', crumbs: '#f4f3ef', rub: [5, 3, .06] },
  melon: { s: [.27, .27, .27], m: 6, cap: 500, tough: 12, brk: 'gone', round: true, ball: true, snd: 'soft', liq: '#d8343a', splash: .45, crumbs: '#4e8b3a', rub: [5, 3, .06], mu: .4 },
  orange: { s: [.09, .09, .09], m: .2, cap: 60, tough: 1.4, brk: 'gone', round: true, ball: true, snd: 'soft', liq: '#e08a1e', splash: .12, mu: .35 },
  cart: { s: [.95, .55, 1], m: 22, cap: 1500, tough: 90, brk: 'dent', hits: 5, snd: 'cart', mu: .12, rub: [1, 4, .06] },
  bin: { s: [1.2, .9, .55], m: 26, cap: 900, tough: 60, brk: 'gone', snd: 'wood', rub: [4, 7, .08] },
  till: { s: [2.4, .8, .95], m: 160, cap: 3500, tough: 350, brk: 'dent', hits: 3, snd: 'metal', rub: [1, 7, .11], glass: 10 },
  freezer: { s: [1.8, .85, 2], m: 210, cap: 2600, tough: 260, brk: 'dent', hits: 3, snd: 'glass', rub: [1, 7, .12], glass: 40 },
  chest: { s: [2, 1, .9], m: 130, cap: 2400, tough: 220, brk: 'dent', hits: 3, snd: 'metal', rub: [1, 6, .12], glass: 26 },
  sign: { s: [1, .06, .4], m: 3, cap: 200, tough: 10, brk: 'gone', snd: 'metal', rub: [1, 2, .06] },
};
function market(r) {
  const W = 34, D = 26, structs = [], props = [], put = (k, x, y, yaw = 0, z = 0) => { const s = MK[k].s, C = Math.cos(yaw), S = Math.sin(yaw); props.push({ k, p: [x - C * s[0] / 2 + S * s[1] / 2, y - S * s[0] / 2 - C * s[1] / 2, z], yaw, v: r() }); };
  // block walls in short lengths, with a shop window at the front
  const wall = (x, y, len, yaw, win) => { const c = [.4, .2, .2], per = 14, m = Math.round(len / .4 / per); for (let q = 0; q < m; q++) { const o = (q + .5 - m / 2) * per * .4; structs.push(lattice({ n: [per, 1, 17], c, at: [x + Math.cos(yaw) * o, y + Math.sin(yaw) * o], yaw, mat: 'block', style: ST.block, seed: r(), snd: 2 }, (i, j, k) => !(win && k > 2 && k < 13 && i > 0 && i < per - 1))); } };
  wall(0, D / 2, W, 0); wall(-W / 2, 0, D, Math.PI / 2); wall(W / 2, 0, D, Math.PI / 2); wall(0, -D / 2, W, 0, true);
  // aisles: double-sided gondolas, boards held out from a steel back
  const c = [.5, .1, .1], LV = [1, 5, 9, 13], stock = ['can', 'cereal', 'box', 'bottle', 'jar', 'paper', 'flour', 'soda', 'jug'];
  const gondola = (x, y, len) => {
    const nx = Math.round(len / .5); structs.push(lattice({ n: [nx, 9, 18], c, at: [x, y], mat: 'rack', style: ST.rack, seed: r(), snd: 1, solid: [1] }, (i, j, k) => j === 4 || LV.includes(k) || k === 0)); const ty = [stock[Math.floor(r() * 9)], stock[Math.floor(r() * 9)], stock[Math.floor(r() * 9)], stock[Math.floor(r() * 9)]];
    LV.forEach((l, li) => { for (const side of [-1, 1]) { let k = ty[(li + (side > 0 ? 2 : 0)) % 4]; if (MK[k].s[2] > .3 && li < 3) k = 'can'; let a = -len / 2 + .12; while (a < len / 2 - .1) { if (r() < .06) { a += .25; k = stock[Math.floor(r() * 9)]; if (MK[k].s[2] > .3) k = 'jar'; } const s = MK[k].s, w = s[0] + .035; if (a + w > len / 2 - .02) break; if (r() < .93) { put(k, x + a + s[0] / 2, y + side * (.27 + (r() - .5) * .02), 0, (l + 1) * .1 + .002); if (k === 'can' && r() < .7) put(k, x + a + s[0] / 2, y + side * .27, 0, (l + 1) * .1 + .144); } a += w; } } });
  };
  for (const y of [-4.2, -1.4, 1.4, 4.2, 7]) for (const x of [-9, -3.4, 3.4, 9]) gondola(x, y, 4.5);
  for (let i = 0; i < 9; i++) put('freezer', -14 + i * 1.95, D / 2 - .72, 0); for (let i = 0; i < 6; i++) put('chest', 15.6, -5 + i * 2.15, Math.PI / 2); for (let i = 0; i < 5; i++) put('till', -11 + i * 3.2, -8.6, Math.PI / 2);
  // fruit, and a couple of towers of tins that someone spent all morning on
  for (const [x, y] of [[-14.6, -4], [-14.6, -1.2], [-14.6, 1.6], [-14.6, 4.4]]) { put('bin', x, y, Math.PI / 2); const m = r() < .45; for (let i = 0; i < (m ? 3 : 8); i++) for (let j = 0; j < (m ? 2 : 6); j++) for (let k = 0; k < (m ? 1 : 1); k++) put(m ? 'melon' : 'orange', x - (m ? .22 : .34) + (m ? .44 : .136) * j, y - (m ? .4 : .5) + (m ? .4 : .143) * i, 0, .552); }
  for (const [x, y, n] of [[5.5, -7.4, 7], [10, -7, 6], [14.2, 9.4, 6]]) for (let k = 0; k < n; k++) for (let i = 0; i < n - k; i++) for (let j = 0; j < Math.max(1, Math.min(4, n - k)); j++) put('can', x + (i - (n - k - 1) / 2) * .125, y + (j - (Math.min(4, n - k) - 1) / 2) * .125, 0, k * .1402);
  for (let i = 0; i < 9; i++) put('cart', 8 + i * .32 * 3.1, -10.6, 0); for (let i = 0; i < 5; i++) put('cart', -8 + r() * 16, -6.8 + r() * 1.2, r() * 6);
  return { id: 'market', L: 44, gs: .25, dt: 1 / 150, unit: .3, structs, props, kinds: MK, ground: { kind: 'market', W, D }, sky: 'shop', top: { d: .52, rim: 42, v: 5.2, grip: 1.9, wind: .36, lean: .2, hold: 11, auth: 3, hop: .55, p: [-12.5, -7] }, cam: { dist: 2.8, h: .56 } };
}
export const makeMap = (id, seed = 7) => ({ city, castle, market })[id](rng(seed * 7919 + 13));
