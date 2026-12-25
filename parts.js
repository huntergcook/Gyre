// Parts catalogue and mass properties. Everything here is SI inside, millimetres/grams in the specs.
// The contour table built here is used three times: to integrate mass and inertia, to collide, and to draw.
import * as dm from './dmath.js';
import { trimBody } from './trim.js';
export const N = 720;                       // contour samples per turn (0.5 degree)
const TAU = Math.PI * 2, MM = 1e-3;

// Handbook values. rho kg/m3, E GPa, sy = 0.2% yield MPa, mu = typical dry sliding friction against itself.
// k W/mK, cp J/kgK, Tm = where strength is gone (solidus, binder or softening point) K, Kc = toughness MPa m^0.5,
// C = Johnson-Cook rate coefficient. Toughness of osmium and several C values are estimates.
// Bounce, impact stiffness and dent depth are all derived from E and sy (see contactModel in physics.js).
export const METALS = {
  abs:      { name: 'ABS plastic',    rho: 1050,  E: 2.2, nu: .37, sy: 45,   mu: .35, k: 0.18, cp: 1400, Tm: 378, Kc: 2.5, C: 0.03, color: 0x3b4048, rough: .42, plastic: true },
  magnesium:{ name: 'Magnesium AZ91', rho: 1810,  E: 45,  nu: .35, sy: 160,  mu: .36, k: 72, cp: 1050, Tm: 743, Kc: 12, C: 0.013, color: 0xb9bdc0, rough: .56 },
  aluminium:{ name: 'Aluminium 7075', rho: 2810,  E: 72,  nu: .33, sy: 503,  mu: .42, k: 130, cp: 960, Tm: 750, Kc: 26, C: 0.01, color: 0xd6d9de, rough: .36 },
  titanium: { name: 'Titanium 6-4',   rho: 4430,  E: 114, nu: .34, sy: 880,  mu: .40, k: 6.7, cp: 526, Tm: 1877, Kc: 70, C: 0.028, color: 0x8f8a94, rough: .44 },
  zinc:     { name: 'Zinc (Zamak 3)', rho: 6600,  E: 86,  nu: .27, sy: 221,  mu: .26, k: 113, cp: 419, Tm: 654, Kc: 12, C: 0.05, color: 0xb4bbc6, rough: .42 },
  steel:    { name: 'Steel 4140',     rho: 7850,  E: 205, nu: .29, sy: 655,  mu: .24, k: 42.6, cp: 473, Tm: 1689, Kc: 60, C: 0.012, color: 0x9fa6ae, rough: .30 },
  brass:    { name: 'Brass C360',     rho: 8500,  E: 97,  nu: .34, sy: 310,  mu: .24, k: 115, cp: 380, Tm: 1158, Kc: 40, C: 0.009, color: 0xd9a441, rough: .34 },
  copper:   { name: 'Copper',         rho: 8960,  E: 117, nu: .34, sy: 200,  mu: .38, k: 390, cp: 385, Tm: 1356, Kc: 100, C: 0.025, color: 0xd98a62, rough: .36 },
  lead:     { name: 'Lead',           rho: 11340, E: 16,  nu: .44, sy: 12,   mu: .55, k: 35, cp: 129, Tm: 600, Kc: 30, C: 0.1, color: 0x5d6168, rough: .70 },
  carbide:  { name: 'Tungsten carbide', rho: 14900, E: 630, nu: .22, sy: 4000, mu: .20, k: 100, cp: 210, Tm: 1700, Kc: 11, C: 0, color: 0x565a61, rough: .38 },   // WC-6Co. sy is compressive; brittle fracture is not modelled
  tungsten: { name: 'Tungsten alloy', rho: 17600, E: 340, nu: .28, sy: 600,  mu: .22, k: 110, cp: 150, Tm: 1720, Kc: 60, C: 0.016, color: 0x7a7c80, rough: .46 },
  uranium:  { name: 'Depleted uranium', rho: 18530, E: 200, nu: .22, sy: 850, mu: .35, k: 27, cp: 117, Tm: 1400, Kc: 40, C: 0.007, color: 0x6a6b60, rough: .58 },   // U-0.75Ti, aged. rho and sy: Koger & Hemperly, Oak Ridge Y-12
  gold:     { name: 'Gold',           rho: 19300, E: 78,  nu: .44, sy: 100,  mu: .42, k: 318, cp: 129, Tm: 1337, Kc: 60, C: 0.02, color: 0xf2b73c, rough: .22 },
  osmium:   { name: 'Osmium',         rho: 22590, E: 550, nu: .25, sy: 1300, mu: .22, k: 88, cp: 130, Tm: 3306, Kc: 8, C: 0, color: 0x8b9bb0, rough: .30 },
};
export const RIMS = {
  bare:   { name: 'Bare metal', mu: 0 },
  rubber: { name: 'Rubber edge', mu: 0.75, E: 0.05, nu: .48, sy: 1e4, loss: 0.55, rho: 1100, k: .16, cp: 2000, Tm: 470, Kc: 1e3, C: 0 },
  nylon:  { name: 'Nylon edge', mu: 0.12, E: 2.7, nu: .39, sy: 70, rho: 1140, k: .25, cp: 1700, Tm: 493, Kc: 3, C: .03 },
};
// Each tip is a stack of rounded rings: disc radius rd, edge radius rf, height z above the lowest point (mm).
// gear = pitch radius that meshes with a rail. E = contact modulus. free = tip turns on a bearing.
export const TIPS = {
  needle: { name: 'Needle', note: 'Tiny contact patch. Holds the centre and wastes little spin, but topples early.', mu: 0.12, E: 2.2e9, m: 2.0, gear: 4.2, rings: [[0, 0.7, 0], [2.4, 0.5, 0.75]] },
  ball:   { name: 'Ball', note: 'Round and forgiving. Recovers from tilt well.', mu: 0.13, E: 2.0e9, m: 2.1, gear: 4.4, rings: [[0, 2.3, 0]] },
  orb:    { name: 'Orb', note: 'Wide shallow dome. Very stable late, at the cost of drag.', mu: 0.12, E: 2.0e9, m: 2.9, gear: 4.8, rings: [[0.3, 2.8, 0], [3.4, 0.8, 0.9]] },
  taper:  { name: 'Taper', note: 'Calm when upright, aggressive once knocked off axis.', mu: 0.12, E: 2.0e9, m: 2.2, gear: 5.0, rings: [[0.7, 0.5, 0], [2.8, 0.5, 0.40]] },
  flat:   { name: 'Flat', note: 'The rim of the disc grips and drives the top around the bowl.', mu: 0.12, E: 2.0e9, m: 2.2, gear: 5.4, rings: [[2.4, 0.35, 0]] },
  dash:   { name: 'Wide flat', note: 'Biggest disc and biggest gear. Fastest on a rail, burns spin.', mu: 0.13, E: 2.0e9, m: 2.6, gear: 6.4, rings: [[3.2, 0.35, 0]] },
  rubber: { name: 'Rubber flat', note: 'Huge grip. Violent early, spent quickly.', mu: 0.32, E: 9e6, m: 2.0, gear: 5.2, rings: [[2.5, 0.6, 0]] },
  bearing:{ name: 'Bearing', note: 'The tip turns freely, so floor friction hardly touches the spin.', mu: 0.18, E: 2.2e9, m: 3.1, gear: 4.0, free: true, rings: [[0, 2.2, 0]] },
};
export const CORES = {
  tri:   { name: 'Tri-60',  sides: 3, h: 6.0, m: 6.2, lock: 0.0155 },
  quad:  { name: 'Quad-70', sides: 4, h: 7.0, m: 6.4, lock: 0.0170 },
  penta: { name: 'Penta-60', sides: 5, h: 6.0, m: 6.6, lock: 0.0180 },
  nona:  { name: 'Nona-60', sides: 9, h: 6.0, m: 6.3, lock: 0.0195 },
  low:   { name: 'Low-50',  sides: 4, h: 5.0, m: 5.9, lock: 0.0145 },
  high:  { name: 'High-85', sides: 3, h: 8.5, m: 7.0, lock: 0.0150 },
};
// Blade: lobes, R outer radius, depth of the valleys, rake (-1 ramp leads .. +1 steep face leads),
// edge (higher = pointier), thick (mm of metal), inner radius, bevel (deg, + lifts, - slams), heavy (one lobe bigger, mm)
const top = (name, kind, blurb, blade, core, tip, spin, colors, trim, emblem) => ({ name, kind, blurb, blade, core, tip, spin, colors, trim, emblem });
const TR = (style, n, h, reach, sweep, width, layers, finish) => ({ style, n, h, reach, sweep, width, layers, finish });
const B = (lobes, R, depth, rake, edge, thick, inner, bevel, heavy, metal, rim, span) => ({ lobes, R, depth, span, rake, edge, thick, inner, bevel, heavy, metal, rim });
export const PRESETS = [
  top('Kestrel', 'Attack', 'Three raked talons on a flat tip. Wins early or not at all.', B(3, 24.6, 2.8, 0.62, 1.5, 6.2, 15, 9, 0, 'zinc', 'bare', 0.76), 'tri', 'flat', 1, ['#e8402a', '#1b1d22', '#ffc247'], TR('wings', 3, 3.6, .86, .55, .9, 2, 'satin'), 0),
  top('Bulwark', 'Defense', 'Heavy, near-round and hard to move.', B(6, 23.6, 0.8, -0.35, 1.0, 6.6, 14.0, -4, 0, 'zinc', 'bare', 0.6), 'nona', 'ball', 1, ['#2f6fd0', '#e9edf2', '#9fd0ff'], TR('scales', 6, 3, .8, .2, .9, 1, 'pearl'), 4),
  top('Halo', 'Stamina', 'Mass pushed to the rim, balanced on a needle.', B(9, 25.0, 0.4, -0.6, 1.0, 5.9, 17.0, 0, 0, 'zinc', 'bare', 0.5), 'nona', 'needle', 1, ['#f1e9d8', '#c79a3b', '#ffffff'], TR('shell', 9, 2.4, .72, .15, 1, 1, 'pearl'), 3),
  top('Undertow', 'Spin thief', 'Turns left with a rubber edge, and drags spin out of right-turning rivals.', B(4, 24.2, 0.6, -0.5, 1.0, 6.2, 15.0, 0, 0, 'zinc', 'rubber', 0.72), 'penta', 'orb', -1, ['#5b2fae', '#17131f', '#57e0c8'], TR('claws', 4, 3.6, .84, .5, .8, 2, 'clear'), 2),
  top('Ripsaw', 'Attack', 'Eight teeth that chatter instead of slugging.', B(8, 24.2, 1.6, 0.95, 1.3, 5.4, 14.0, 5, 0, 'steel', 'bare', 0.5), 'quad', 'taper', 1, ['#ff8a1f', '#22252b', '#f4f4f4'], TR('gear', 8, 2.8, .78, .1, .8, 1, 'matte'), 5),
  top('Twinhorn', 'Attack', 'Two enormous lobes. Every clean hit is a haymaker.', B(2, 25.0, 3.4, 0.35, 1.4, 6, 14.5, 12, 0, 'zinc', 'bare', 0.82), 'low', 'dash', 1, ['#c9152f', '#f4efe6', '#1a1a1a'], TR('flames', 2, 4, .9, .45, .8, 2, 'satin'), 1),
  top('Meteorite', 'Wild card', 'One oversized lobe, so it wobbles and hits off beat.', B(3, 23.8, 2.0, 0.3, 1.2, 6.2, 13.8, -8, 0.6, 'zinc', 'bare', 0.74), 'quad', 'rubber', 1, ['#3a3f47', '#ff5a1f', '#ffd9a0'], TR('crown', 3, 4.4, .82, -.2, .8, 2, 'chrome'), 6),
  top('Lotus', 'Balance', 'Five soft petals on a bearing tip.', B(5, 24.4, 1.4, -0.15, 1.0, 6.2, 15.0, 3, 0, 'zinc', 'bare', 0.6), 'penta', 'bearing', 1, ['#e85a9b', '#fff3f6', '#2fae7a'], TR('blossom', 5, 3.2, .88, .1, .95, 2, 'clear'), 7),
];

// ---- contour -------------------------------------------------------------
export function contour(b, spin) {
  const R = new Float64Array(N), n = Math.max(1, Math.round(b.lobes));
  // span = share of each lobe that rides at full radius. High span keeps the envelope round and leaves notches that bite.
  const sp = Math.min(0.9, b.span ?? 0), w = 1 - sp, a = (0.5 + 0.44 * b.rake) * w, p = 0.75 + b.edge * 0.75;
  for (let i = 0; i < N; i++) {
    const th = i / N * n, k = Math.floor(th), u = th - k;
    let f = u < a ? dm.pow(u / a, p) : u < a + sp ? 1 : dm.pow((1 - u) / (w - a), p);
    f = f * f * (3 - 2 * f) * 0.45 + f * 0.55;
    let r = b.R - b.depth * (1 - f);
    if (b.heavy && k === 0) r += b.heavy * dm.ip(dm.sin(Math.PI * u), 2); else if (b.heavy) r -= b.heavy * 0.25;
    R[spin > 0 ? i : (N - i) % N] = r * MM;
  }
  return smooth(R, 3);                       // real castings have ~0.5 mm edge radii
}
function smooth(R, w) {
  let a = R;
  for (let k = 0; k < 2; k++) {
    const o = new Float64Array(N);
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -w; j <= w; j++) s += a[(i + j + N) % N]; o[i] = s / (2 * w + 1); }
    a = o;
  }
  return a;
}
function polygon(n, rIn, rOut) {
  const R = new Float64Array(N);
  for (let i = 0; i < N; i++) { const u = (i / N * n) % 1; R[i] = (rIn + (rOut - rIn) * dm.pow(0.5 + 0.5 * dm.cos(u * TAU), 2)) * MM; }
  return R;
}
function sector(R, ri, t, rho) {            // extruded ring between ri and R(theta)
  let m = 0, Iz = 0, cx = 0, cy = 0, sxx = 0, sxy = 0; const d = TAU / N;
  for (let i = 0; i < N; i++) {
    const r = R[i], th = i * d;
    m += 0.5 * (r * r - ri * ri) * d; Iz += 0.25 * (dm.ip(r, 4) - dm.ip(ri, 4)) * d;
    const q = (dm.ip(r, 3) - dm.ip(ri, 3)) / 3 * d; cx += q * dm.cos(th); cy += q * dm.sin(th);
    const w = 0.25 * (dm.ip(r, 4) - dm.ip(ri, 4)) * d; sxx += w * dm.cos(2 * th); sxy += w * dm.sin(2 * th);
  }
  const k = rho * t; return { m: m * k, Iz: Iz * k, cx: cx * k, cy: cy * k, dI: 0.5 * dm.hypot(sxx, sxy) * k, psi: 0.5 * dm.atan2(sxy, sxx) };
}
function finish(R) {                        // slope tables for contact normals
  const cn = new Float64Array(N), sn = new Float64Array(N), cs = new Float64Array(N), si = new Float64Array(N);
  let max = 0, min = 1, d = TAU / N;
  for (let i = 0; i < N; i++) {
    const dr = (R[(i + 1) % N] - R[(i + N - 1) % N]) / (2 * d), l = dm.hypot(R[i], dr), th = i * d;
    const c = dm.cos(th), s = dm.sin(th);
    cs[i] = c; si[i] = s;
    // outward normal = R*er - R'*et
    cn[i] = (R[i] * c + dr * s) / l; sn[i] = (R[i] * s - dr * c) / l;
    if (R[i] > max) max = R[i]; if (R[i] < min) min = R[i];
  }
  return { R, nx: cn, ny: sn, cs, si, max, min };
}

// ---- assembly: spec -> rigid body description ------------------------------
export function build(spec) {
  const b = spec.blade, core = CORES[spec.core], tip = TIPS[spec.tip], metal = METALS[b.metal], rim = RIMS[b.rim];
  const R = contour(b, spec.spin), t = b.thick * MM, ri = b.inner * MM;
  const zR = core.h * MM, zB = zR + 4.2 * MM, zM = zB + t / 2;
  // 22% windows and pockets. A mixed blade is an inner ring of one metal with the outer `split` mm in another.
  const fill = b.fill ?? 0.78, inM = b.body && b.body !== b.metal && b.split > 0 ? METALS[b.body] : null; let ring = sector(R, ri, t, (inM || metal).rho * fill);
  if (inM) { const rs = Math.max(ri + 0.0008, (b.R - b.depth - b.split) * MM), o = sector(R, rs, t, (metal.rho - inM.rho) * fill); ring = { m: ring.m + o.m, Iz: ring.Iz + o.Iz, cx: ring.cx + o.cx, cy: ring.cy + o.cy, dI: ring.dI + o.dI, psi: ring.psi }; }
  const inner = { m: Math.PI * ri * ri * t * 1100 * 0.95 }; inner.Iz = 0.5 * inner.m * ri * ri;
  const bladeM = ring.m + inner.m, bladeIz = ring.Iz + inner.Iz;
  const cm = core.m * 1e-3, cr = 9.2 * MM, coreIz = 0.58 * cm * cr * cr, ct = 7.5 * MM, zC = zR + ct / 2;
  const tm = tip.m * 1e-3, tr = 4.6 * MM, tipIz = 0.5 * tm * tr * tr, zT = zR * 0.55;
  const Q = trimBody(b, spec.trim, R, zB + t, spec.spin);       // moulded plastic on top, or null
  const m = Q ? bladeM + cm + tm + Q.m : bladeM + cm + tm;
  const zc = Q ? (bladeM * zM + cm * zC + tm * zT + Q.m * Q.z) / m : (bladeM * zM + cm * zC + tm * zT) / m, cx = (Q ? ring.cx + Q.cx : ring.cx) / m, cy = (Q ? ring.cy + Q.cy : ring.cy) / m;
  const Ia = (Q ? bladeIz + Q.Iz : bladeIz) + coreIz + tipIz - m * (cx * cx + cy * cy);
  const tr2 = (M, Iz, h, z) => Iz / 2 + M * (h * h / 12 + dm.ip(z - zc, 2));
  const It = tr2(bladeM, bladeIz, t, zM) + tr2(cm, coreIz, ct, zC) + tr2(tm, tipIz, zR, zT) + (Q ? tr2(Q.m, Q.Iz, Q.h, Q.z) : 0);
  const c = finish(R), top = zB + t;
  const lowerM = cm + tm, lowerIz = coreIz + tipIz, lz = (cm * zC + tm * zT) / lowerM;
  const cc = finish(polygon(core.sides, 7.4, 9.6));
  const tipRings = tip.rings.map(([rd, rf, z]) => ({ rd: rd * MM, rf: rf * MM, z: (z + rf) * MM, mu: tip.mu, E: tip.E, tip: true, free: !!tip.free }));
  // form drag: a lobed disc behaves like a rough rotor. Cm adds to the smooth-disc skin friction.
  // 0.045 covers skin friction on the rim edge (2 pi t/R Cf, about 0.03) and surface roughness.
  const drag = 0.045 + 1.6 * (b.depth / b.R) * Math.sqrt(b.lobes / 6) * 0.22;
  const body = {
    m, Ia, It, zc, cx, cy, c, zlo: zB, zhi: top, bevel: dm.sin(b.bevel * Math.PI / 180),
    mu: rim.mu || metal.mu, rubber: b.rim === 'rubber',
    tipRings, hull: [{ rd: cr, rf: 0.0006, z: zR + 0.0006, mu: 0.25 }, { rim: true, z: zB, mu: metal.mu }, { rim: true, z: top, mu: metal.mu }, { rd: 0.007, rf: 0.001, z: top + 0.0015, mu: 0.25 }],
    gear: tip.gear * MM, lock: core.lock, Il: lowerIz, Iu: bladeIz, dragK: drag, Rm: c.max, spec, ringM: ring.m, G: Math.max(0.05, zB / c.max), wNotch: Math.max(1.2, b.R - b.depth - b.inner) * MM, thick: t, rin: ri, lobes: Math.max(1, Math.round(b.lobes)), base: inM || metal, met: metal,
  };
  const surf = rim.E ? rim : metal;
  Object.assign(body, { mat: surf, dI: ring.dI, psi: ring.psi });
  // what is left after the lock lets go
  body.pieces = [
    { m: bladeM, Ia: bladeIz, It: tr2(bladeM, bladeIz, t, zM) - bladeM * dm.ip(zM - zc, 2), zc: zM, cx: ring.cx / bladeM, cy: ring.cy / bladeM, c, zlo: zB, zhi: top, bevel: 0, mu: metal.mu, mat: metal, dI: ring.dI, psi: ring.psi, tipRings: [], hull: [{ rim: true, z: zB, mu: metal.mu }, { rim: true, z: top, mu: metal.mu }], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: drag, Rm: c.max, part: 'blade', spec },
    { m: lowerM, Ia: lowerIz, It: lowerIz / 2 + cm * (ct * ct / 12 + dm.ip(zC - lz, 2)) + tm * (zR * zR / 12 + dm.ip(zT - lz, 2)), zc: lz, cx: 0, cy: 0, c: cc, zlo: zR, zhi: zR + ct, bevel: 0, mu: 0.25, mat: METALS.abs, tipRings, hull: [{ rd: cr, rf: 0.0006, z: zR + 0.0006, mu: 0.25 }, { rd: cr, rf: 0.0006, z: zR + ct, mu: 0.25 }], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: 0.02, Rm: cc.max, part: 'core', spec },
  ];
  if (Q) {                                                    // the plastic stays with the blade when the lock lets go
    const rest = { rd: Q.Rtop, rf: 0.0005, z: Q.top - 0.0005, mu: 0.25 }, p = body.pieces[0], M = bladeM + Q.m, z = (bladeM * zM + Q.m * Q.z) / M, I = bladeIz + Q.Iz;
    body.hull.push(rest); body.Iu = I; body.trimM = Q.m; body.trimTop = Q.top; body.trimR = p.trimR = rest.rd;
    Object.assign(p, { m: M, Ia: I, It: I / 2 + bladeM * (t * t / 12 + dm.ip(zM - z, 2)) + Q.m * (Q.h * Q.h / 12 + dm.ip(Q.z - z, 2)), zc: z, cx: (ring.cx + Q.cx) / M, cy: (ring.cy + Q.cy) / M, trimTop: Q.top }); p.hull.push(rest);
  }
  return body;
}

// Figures the workshop shows. All derived, nothing hand-assigned.
export function readout(spec, g = 9.81) {
  const b = build(spec), l = b.zc;
  const ring = b.tipRings[0], tipOff = Math.max(ring.rd, 0) + ring.rf * 0.12;
  return {
    mass: b.m * 1e3, trimMass: (b.trimM || 0) * 1e3, Ia: b.Ia * 1e9, It: b.It * 1e9, com: b.zc * 1e3, gyr: Math.sqrt(b.Ia / b.m) * 1e3,
    topple: 2 * Math.sqrt(b.m * g * l * b.It) / b.Ia * 60 / TAU,       // sleeping-top threshold
    imbalance: dm.hypot(b.cx, b.cy) * 1e3, energy: 0.5 * b.Ia * dm.ip(10000 * TAU / 60, 2),
    drive: ring.free ? 0 : ring.mu * 9.81 * Math.min(1, tipOff / 0.0025),
    scrape: dm.atan2(b.zlo, b.c.max) * 180 / Math.PI, reach: b.c.max * 1e3, lock: b.lock,
  };
}
// Same outline, same total mass, different metal: solve for the blade thickness.
export function matchMass(spec, grams) { const s = JSON.parse(JSON.stringify(spec)); let a = 1, b = 24; for (let i = 0; i < 26; i++) { s.blade.thick = (a + b) / 2; if (build(s).m * 1e3 > grams) b = s.blade.thick; else a = s.blade.thick; } return s; }
export const clone = o => JSON.parse(JSON.stringify(o));

// ---- launchers -------------------------------------------------------------
// A hand pulls a rack (winder) or a cord (string) that turns a gear. The hand is a muscle: force falls with speed (Hill).
//   v dv/ds = F0 (1 - v / vm) r^2 / (I_top + J)
// Turns per pull (8.25 and 11) and average shot speeds (10,521 and 9,352 rpm) are published measurements of the real
// launchers; the pull lengths are estimates and F0 is fitted so a 45 g top reproduces those averages.
export const LAUNCHERS = {
  winder: { name: 'Winder (rip rack)', turns: 8.25, L: 0.17, vm: 6.5, F0: 159.3, avg: 10521 },
  string: { name: 'String', turns: 11, L: 0.38, vm: 8.5, F0: 62.7, avg: 9352 },
};
export function pull(def, kind, strength = 1) {
  const q = LAUNCHERS[kind], r = q.L / (2 * Math.PI * q.turns), I = def.Ia + 1.2e-5, n = 240, h = q.L / n; let e = 0, t = 0;      // e = v^2 / 2
  for (let i = 0; i < n; i++) { const v = Math.sqrt(2 * e); e += h * q.F0 * strength * Math.max(0, 1 - v / q.vm) * r * r / I; t += h / Math.max(0.05, Math.sqrt(2 * e)); }
  return { rpm: Math.sqrt(2 * e) / r * 60 / (2 * Math.PI), t, force: q.F0 * strength };
}
// ref = the rpm a 45 g, 12500 g.mm2 top would get: sets how hard the hand pulls
const cal = new Map();
export function launcherRpm(def, ref, kind = 'string') {
  const key = kind + ref; let s = cal.get(key); if (s === undefined) { let a = 0.05, b = 12; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (pull({ Ia: 1.25e-5 }, kind, m).rpm > ref) b = m; else a = m; } cal.set(key, s = (a + b) / 2); }
  return pull(def, kind, s).rpm;
}
