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
  magnesium:{ sig: 8, name: 'Magnesium AZ91', rho: 1810,  E: 45,  nu: .35, sy: 160,  mu: .36, k: 72, cp: 1050, Tm: 743, Kc: 12, C: 0.013, color: 0xb9bdc0, rough: .56 },
  aluminium:{ al: true, sig: 25, name: 'Aluminium 7075', rho: 2810,  E: 72,  nu: .33, sy: 503,  mu: .42, k: 130, cp: 960, Tm: 750, Kc: 26, C: 0.01, color: 0xd6d9de, rough: .36 },
  titanium: { sig: .6, name: 'Titanium 6-4',   rho: 4430,  E: 114, nu: .34, sy: 880,  mu: .40, k: 6.7, cp: 526, Tm: 1877, Kc: 70, C: 0.028, color: 0x8f8a94, rough: .44 },
  zinc:     { sig: 16, name: 'Zinc (Zamak 3)', rho: 6600,  E: 86,  nu: .27, sy: 221,  mu: .26, k: 113, cp: 419, Tm: 654, Kc: 12, C: 0.05, color: 0xb4bbc6, rough: .42 },
  steel:    { sig: 4, iron: 1, name: 'Steel 4140',     rho: 7850,  E: 205, nu: .29, sy: 655,  mu: .24, k: 42.6, cp: 473, Tm: 1689, Kc: 60, C: 0.012, color: 0x9fa6ae, rough: .30 },
  brass:    { sig: 16, name: 'Brass C360',     rho: 8500,  E: 97,  nu: .34, sy: 310,  mu: .24, k: 115, cp: 380, Tm: 1158, Kc: 40, C: 0.009, color: 0xd9a441, rough: .34 },
  copper:   { sig: 58, name: 'Copper',         rho: 8960,  E: 117, nu: .34, sy: 200,  mu: .38, k: 390, cp: 385, Tm: 1356, Kc: 100, C: 0.025, color: 0xd98a62, rough: .36 },
  lead:     { sig: 4.8, name: 'Lead',           rho: 11340, E: 16,  nu: .44, sy: 12,   mu: .55, k: 35, cp: 129, Tm: 600, Kc: 30, C: 0.1, color: 0x5d6168, rough: .70 },
  carbide:  { sig: 5, iron: .08, name: 'Tungsten carbide', rho: 14900, E: 630, nu: .22, sy: 4000, mu: .20, k: 100, cp: 210, Tm: 1700, Kc: 11, C: 0, color: 0x565a61, rough: .38 },   // WC-6Co. sy is compressive; brittle fracture is not modelled
  tungsten: { sig: 18, name: 'Tungsten alloy', rho: 17600, E: 340, nu: .28, sy: 600,  mu: .22, k: 110, cp: 150, Tm: 1720, Kc: 60, C: 0.016, color: 0x7a7c80, rough: .46 },
  uranium:  { name: 'Depleted uranium', rho: 18530, E: 200, nu: .22, sy: 850, mu: .35, k: 27, cp: 117, Tm: 1400, Kc: 40, C: 0.007, color: 0x6a6b60, rough: .58 },   // U-0.75Ti, aged. rho and sy: Koger & Hemperly, Oak Ridge Y-12
  gold:     { sig: 45, name: 'Gold',           rho: 19300, E: 78,  nu: .44, sy: 100,  mu: .42, k: 318, cp: 129, Tm: 1337, Kc: 60, C: 0.02, color: 0xf2b73c, rough: .22 },
  osmium:   { sig: 11, name: 'Osmium',         rho: 22590, E: 550, nu: .25, sy: 1300, mu: .22, k: 88, cp: 130, Tm: 3306, Kc: 8, C: 0, color: 0x8b9bb0, rough: .30 },
  // --- stranger stuff. ft = breaking strength in bending, MPa. `brittle` ones have no give: a crack that starts runs right through and the blade is gone.
  zirconium:{ sig: 2.4, name: 'Zirconium',      rho: 6520,  E: 94,  nu: .34, sy: 380,  mu: .40, k: 22, cp: 285, Tm: 2128, Kc: 60, C: 0.02, color: 0xa39f97, rough: .36 },
  ferro:    { name: 'Ferrocerium',    rho: 6700,  E: 60,  nu: .27, sy: 260,  mu: .42, k: 13, cp: 210, Tm: 1050, Kc: 7, C: 0, color: 0x6b6a6e, rough: .62 },
  rust:     { sig: 5, iron: .9, name: 'Rusty iron',     rho: 7200,  E: 120, nu: .26, sy: 240,  mu: .48, k: 50, cp: 460, Tm: 1430, Kc: 20, C: 0.02, color: 0x8a4a2a, rough: .88, oxide: true },
  glass:    { pcs: 6, name: 'Glass',          rho: 2500,  E: 72,  nu: .22, sy: 3600, mu: .42, k: 1.0, cp: 840, Tm: 1000, Kc: 0.75, ft: 55, C: 0, color: 0xbfe3dc, rough: .06, brittle: true, clear: .42, solid: true },
  ceramic:  { pcs: 3, name: 'Alumina ceramic', rho: 3900, E: 370, nu: .22, sy: 2600, mu: .32, k: 28, cp: 880, Tm: 2300, Kc: 4, ft: 330, C: 0, color: 0xf1ece2, rough: .34, brittle: true, solid: true },
  flint:    { pcs: 4, name: 'Flint',          rho: 2600,  E: 74,  nu: .1,  sy: 3000, mu: .45, k: 3, cp: 740, Tm: 1980, Kc: 1.6, ft: 110, C: 0, color: 0x3c3a3b, rough: .38, brittle: true, solid: true },
  diamond:  { pcs: 4, tribo: true, name: 'Diamond',        rho: 3515,  E: 1100, nu: .07, sy: 20000, mu: .10, k: 1500, cp: 510, Tm: 3800, Kc: 6, ft: 700, C: 0, color: 0xeaf6ff, rough: .03, brittle: true, clear: .3, solid: true },
  ice:      { pcs: 7, name: 'Ice',            rho: 917,   E: 9.3, nu: .33, sy: 25,   mu: .06, k: 2.2, cp: 2050, Tm: 313, Kc: 0.12, ft: 9, C: 0, color: 0xcfe9f7, rough: .12, brittle: true, clear: .5, solid: true },
  chocolate:{ pcs: 4, name: 'Dark chocolate', rho: 1270,  E: 1.1, nu: .35, sy: 9,    mu: .35, k: 0.25, cp: 1600, Tm: 307, Kc: 0.25, ft: 6, C: 0.02, color: 0x3b2116, rough: .40, brittle: true, solid: true },
  acrylic:  { pcs: 4, name: 'Acrylic',        rho: 1180,  E: 3.1, nu: .37, sy: 115,  mu: .40, k: 0.19, cp: 1470, Tm: 390, Kc: 1.3, ft: 85, C: 0.04, color: 0xff5a7a, rough: .10, brittle: true, clear: .55, solid: true },
  oak:      { name: 'Oak',            rho: 720,   E: 11,  nu: .35, sy: 48,   mu: .42, k: 0.17, cp: 2000, Tm: 570, Kc: 9, C: 0.03, color: 0xa9793f, rough: .72, solid: true },
  // --- more metals. sig = electrical conductivity, MS/m. iron: pulled by magnets
  silver:   { name: 'Silver',         rho: 10490, E: 83,  nu: .37, sy: 60,   mu: .36, k: 429, cp: 235, Tm: 1235, Kc: 90, C: 0.02, sig: 62, color: 0xeceae4, rough: .16 },
  platinum: { name: 'Platinum',       rho: 21450, E: 168, nu: .38, sy: 90,   mu: .36, k: 72, cp: 133, Tm: 2041, Kc: 100, C: 0.02, sig: 9, color: 0xd9d6cf, rough: .2 },
  nickel:   { name: 'Nickel',         rho: 8900,  E: 200, nu: .31, sy: 180,  mu: .42, k: 91, cp: 444, Tm: 1728, Kc: 100, C: 0.015, sig: 14, iron: .35, color: 0xb9b3a4, rough: .26 },
  castiron: { name: 'Cast iron',      rho: 7200,  E: 110, nu: .26, sy: 260,  mu: .40, k: 50, cp: 490, Tm: 1470, Kc: 18, C: 0.02, sig: 1.5, iron: 1, color: 0x4e5054, rough: .7 },
  tin:      { name: 'Tin',            rho: 7290,  E: 50,  nu: .36, sy: 14,   mu: .38, k: 67, cp: 228, Tm: 505, Kc: 30, C: 0.03, sig: 9, color: 0xd7d8d6, rough: .3 },
  bell:     { name: 'Bell bronze',    rho: 8600,  E: 100, nu: .34, sy: 190,  mu: .30, k: 50, cp: 380, Tm: 1150, Kc: 16, C: 0.015, sig: 4, color: 0xb98a45, rough: .24 },
  bismuth:  { name: 'Bismuth',        rho: 9780,  E: 32,  nu: .33, sy: 40,   mu: .35, k: 8, cp: 122, Tm: 545, Kc: 1.1, ft: 28, C: 0.02, sig: .8, color: 0xb79ad0, rough: .3, brittle: true, pcs: 5, irid: true },
  // --- metals with a trick
  magnet:   { name: 'Neodymium magnet', rho: 7500, E: 160, nu: .24, sy: 900, mu: .40, k: 9, cp: 440, Tm: 1400, Kc: 4, ft: 270, C: 0, sig: .7, Br: 1.2, color: 0xc9ccd1, rough: .2, brittle: true, pcs: 4 },
  gallium:  { name: 'Gallium',        rho: 5910,  E: 10,  nu: .47, sy: 15,   mu: .30, k: 40, cp: 370, Tm: 303, Kc: 20, C: 0.02, sig: 7, color: 0xc3ccd6, rough: .14 },
  nitinol:  { name: 'Memory metal',   rho: 6450,  E: 60,  nu: .33, sy: 520,  mu: .38, k: 18, cp: 500, Tm: 1583, Kc: 40, C: 0.01, sig: 1.2, heal: .92, color: 0x8f959c, rough: .34 },
  glassy:   { name: 'Metallic glass', rho: 6100,  E: 96,  nu: .36, sy: 1900, mu: .30, k: 6, cp: 420, Tm: 937, Kc: 55, C: 0, sig: .5, color: 0xaeb2b4, rough: .07 },
  // --- more solids
  tempered: { name: 'Tempered glass', rho: 2500,  E: 72,  nu: .22, sy: 3600, mu: .42, k: 1.0, cp: 840, Tm: 1000, Kc: 0.75, ft: 190, C: 0, color: 0xa9dccb, rough: .05, brittle: true, clear: .42, solid: true, dice: true, pcs: 2 },
  porcelain:{ name: 'Porcelain',      rho: 2400,  E: 70,  nu: .20, sy: 2600, mu: .35, k: 1.5, cp: 1070, Tm: 1900, Kc: 1.2, ft: 85, C: 0, color: 0xf4f6f8, rough: .12, brittle: true, solid: true, pcs: 5 },
  marble:   { name: 'Marble',         rho: 2700,  E: 60,  nu: .25, sy: 240,  mu: .42, k: 2.8, cp: 880, Tm: 1100, Kc: 1.2, ft: 26, C: 0, color: 0xe6e2dc, rough: .28, brittle: true, solid: true, pcs: 5 },
  concrete: { name: 'Concrete',       rho: 2300,  E: 30,  nu: .20, sy: 60,   mu: .60, k: 1.4, cp: 880, Tm: 1500, Kc: 0.9, ft: 12, C: 0, color: 0x9b9a95, rough: .95, brittle: true, solid: true, pcs: 6 },
  emery:    { name: 'Grinding stone', rho: 2500,  E: 50,  nu: .20, sy: 1800, mu: .60, k: 4, cp: 800, Tm: 2000, Kc: 3, ft: 70, C: 0, grit: 5, color: 0x6f7f8c, rough: .98, brittle: true, solid: true, pcs: 4 },
  graphite: { name: 'Graphite',       rho: 1850,  E: 11,  nu: .20, sy: 80,   mu: .10, k: 120, cp: 710, Tm: 3900, Kc: 1.2, ft: 45, C: 0, sig: .1, color: 0x3a3b3f, rough: .5, brittle: true, solid: true, pcs: 5 },
  sugar:    { name: 'Rock candy',     rho: 1590,  E: 22,  nu: .30, sy: 130,  mu: .38, k: 0.4, cp: 1240, Tm: 459, Kc: 0.2, ft: 14, C: 0, color: 0xff9fd0, rough: .16, brittle: true, clear: .6, solid: true, tribo: true, pcs: 6 },
  amber:    { name: 'Amber',          rho: 1070,  E: 3,   nu: .38, sy: 100,  mu: .40, k: 0.2, cp: 1300, Tm: 530, Kc: 0.9, ft: 60, C: 0.03, color: 0xe08a1e, rough: .12, brittle: true, clear: .7, solid: true, pcs: 4 },
  bone:     { name: 'Bone',           rho: 1950,  E: 18,  nu: .30, sy: 170,  mu: .40, k: 0.5, cp: 1300, Tm: 900, Kc: 4, ft: 150, C: 0.02, color: 0xe9dfc6, rough: .6, brittle: true, solid: true, pcs: 3 },
  wax:      { name: 'Candle wax',     rho: 900,   E: 0.3, nu: .42, sy: 5,    mu: .25, k: 0.25, cp: 2100, Tm: 330, Kc: 0.25, ft: 5, C: 0.03, color: 0xf3e6c4, rough: .35, brittle: true, solid: true, pcs: 3 },
  aerogel:  { name: 'Aerogel',        rho: 120,   E: 0.05, nu: .2, sy: 1.2,  mu: .50, k: 0.015, cp: 840, Tm: 1470, Kc: 0.01, ft: 0.4, C: 0, color: 0xbfd8f5, rough: .5, brittle: true, clear: .26, solid: true, pcs: 6 },
  cork:     { name: 'Cork',           rho: 210,   E: 0.03, nu: .05, sy: 3,   mu: .55, k: 0.04, cp: 1900, Tm: 500, Kc: 2, C: 0.02, loss: .45, color: 0xc39a68, rough: .95, solid: true },
  carbonf:  { name: 'Carbon fibre',   rho: 1600,  E: 70,  nu: .25, sy: 600,  mu: .22, k: 5, cp: 900, Tm: 700, Kc: 32, C: 0, color: 0x24262a, rough: .22, solid: true },
  superball:{ name: 'Superball rubber', rho: 940, E: 0.012, nu: .49, sy: 40, mu: .95, k: 0.2, cp: 1900, Tm: 450, Kc: 20, C: 0, loss: 1.04, color: 0x39d353, rough: .5, solid: true, soft: true },
  sorbo:    { name: 'Dead rubber',    rho: 1360,  E: 0.004, nu: .49, sy: 20, mu: .90, k: 0.2, cp: 1800, Tm: 450, Kc: 20, C: 0, loss: .12, color: 0x4b3a86, rough: .8, solid: true, soft: true },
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
  tri:   { name: 'Tri-60',  sides: 3, h: 6.0, m: 6.2, lock: 0.0532 },
  quad:  { name: 'Quad-70', sides: 4, h: 7.0, m: 6.4, lock: 0.0582 },
  penta: { name: 'Penta-60', sides: 5, h: 6.0, m: 6.6, lock: 0.0621 },
  nona:  { name: 'Nona-60', sides: 9, h: 6.0, m: 6.3, lock: 0.0672 },
  low:   { name: 'Low-50',  sides: 4, h: 5.0, m: 5.9, lock: 0.0493 },
  high:  { name: 'High-85', sides: 3, h: 8.5, m: 7.0, lock: 0.0518 },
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
// Outline of one lobe, u from its trailing root (0) to its leading root (1), 1 = full radius. `a` is where the rise ends, `sp` how much of the lobe rides
// at full radius, `lead` how much of it the leading face takes. A deburred casting keeps corners of about 0.2 mm, and it is those corners that catch.
export const STYLES = {
  classic: { name: 'Classic', steps: 2 }, saw: { name: 'Saw', steps: 0 }, hook: { name: 'Hooks', steps: 1 }, spike: { name: 'Spikes', steps: 0 }, cusp: { name: 'Crescents', steps: 0 },
  gear: { name: 'Gear', steps: 0 }, shard: { name: 'Shards', steps: 0 }, flame: { name: 'Flames', steps: 1 }, twin: { name: 'Twin fang', steps: 0 }, petal: { name: 'Petals', steps: 0 },
  wing: { name: 'Wings', steps: 0 }, duo: { name: 'Big and small', steps: 0 }, wave: { name: 'Waves', steps: 0 }, bump: { name: 'Bumps', steps: 0 }, arrow: { name: 'Points', steps: 0 }, scythe: { name: 'Scythes', steps: 0 },
};
const clip = (v, a, b) => v < a ? a : v > b ? b : v, saw3 = (u, P) => { for (let i = 1; i < P.length; i++) if (u <= P[i][0]) { const [x, y] = P[i - 1], [X, Y] = P[i]; return X - x < 1e-9 ? Y : y + (Y - y) * (u - x) / (X - x); } return P[P.length - 1][1]; };
export const edgeOf = b => { const n = Math.max(1, Math.round(b.lobes)), S = STYLES[b.style] || STYLES.classic; return { crisp: b.crisp ?? 0.85, steps: Math.round(b.steps ?? (n > 8 ? Math.min(1, S.steps) : S.steps)), cut: b.cut ?? clip(0.16 + 0.1 * b.depth, 0.2, 0.45) }; };
export function contour(b, spin) {
  const R = new Float64Array(N), n = Math.max(1, Math.round(b.lobes)), st = b.style || 'classic', { crisp, steps, cut } = edgeOf(b), arc = TAU * b.R / n;
  // span = share of each lobe that rides at full radius. High span keeps the envelope round and leaves notches that bite.
  const sp0 = Math.min(0.9, b.span ?? 0), w = 1 - sp0, a = (0.5 + 0.44 * b.rake) * w, p = 0.75 + b.edge * 0.75, steep = Math.min(0.5, Math.max(0.42, b.depth * 0.3) / arc);      // steep: the shortest face a 73 degree draft allows
  const lead = Math.max(steep, (w - a) * (1 - crisp)), sp = 1 - a - lead;
  // Uneven lobes: `vary` makes every g-th lobe shorter or taller, where g divides the count so the blade can still balance
  const vary = b.vary || 0, g = [2, 3, 5].find(q => n % q === 0) || 1, H = [1, 0.35, 0.7, 0.15, 0.55], tall = k => 1 - vary * (g > 1 ? 1 - H[k % g] : 0);
  // shards: random straight cuts, repeated two to four times round the rim
  let P = null; if (st === 'shard') { let h = (Math.round(b.seed || 1) * 2654435761) >>> 0; const r = () => (h = (h * 1664525 + 1013904223) >>> 0) / 4294967296; P = [[0, 0]]; const m = 3 + Math.floor(r() * 3); for (let i = 1; i <= m; i++) P.push([(i - 0.25 - r() * 0.5) / m * 0.94, i % 2 ? 0.65 + r() * 0.35 : 0.1 + r() * 0.6]); P[1 + 2 * Math.floor(r() * Math.ceil(m / 2 - 0.01)) % m][1] = 1; P.push([1, 0]); }
  for (let i = 0; i < N; i++) {
    const th = i / N * n, k = Math.floor(th), u = th - k; let f = 1, r;
    if (st === 'classic' || st === 'flame') {
      f = u < a ? dm.pow(u / a, p) : u < a + sp ? 1 : clip((1 - u) / lead, 0, 1); f = (f * f * (3 - 2 * f) * 0.45 + f * 0.55) * (1 - crisp) + f * crisp;
      if (st === 'flame') f *= 0.72 + 0.28 * Math.abs(dm.sin(Math.PI * (2.5 * u + 0.25)));
    } else if (st === 'saw') f = u < 1 - steep ? dm.pow(u / (1 - steep), 0.6 + 0.6 * p) : (1 - u) / steep;
    else if (st === 'hook') { const t = 1 - steep * 0.8; f = u < 0.5 * w ? 0.3 * u / (0.5 * w) : u < t - 0.12 ? 0.3 + 0.5 * dm.pow((u - 0.5 * w) / (t - 0.12 - 0.5 * w), 1.6) : u < t ? 0.8 + 0.2 * (u - t + 0.12) / 0.12 : (1 - u) / (1 - t); }
    else if (st === 'spike') { const c0 = 0.5 + 0.3 * b.rake, q = Math.max(steep * 1.2, 0.16 + 0.3 * sp0); f = u < c0 ? 1 - (c0 - u) / q : 1 - (u - c0) / Math.max(steep, q * (1 - 0.7 * crisp)); f = f < 0 ? 0 : f; }
    else if (st === 'cusp') f = 1 - dm.pow(dm.sin(Math.PI * dm.pow(u, 1 + 0.5 * b.rake)), 0.8);
    else if (st === 'gear') { const h = 0.3 + 0.5 * sp0; f = u < h ? Math.min(1, u / steep, (h - u) / steep) : 0; }
    else if (st === 'shard') f = saw3(u, P);
    else if (st === 'twin') { const q = 0.62; f = u < q ? 0.62 * u / (q - steep) : (u - q) / (1 - q - steep); if (u > q - steep && u < q) f = 0.62 * (q - u) / steep; else if (u > 1 - steep) f = (1 - u) / steep; f = clip(f, 0, 1); }
    else if (st === 'wing') f = saw3(u, [[0, 0], [0.16, 0.5], [0.5, 0.84], [0.94 - steep, 1], [0.95, 0.22], [1, 0]]);
    else if (st === 'duo') f = saw3(u, [[0, 0], [0.28, 0.7], [0.58, 1], [0.58 + steep, 0.12], [0.7, 0.1], [0.84, 0.5], [1 - steep, 0.64], [1, 0]]);
    else if (st === 'wave') { const q = dm.pow(u, 1.5 + 0.9 * b.rake); f = dm.pow(0.5 - 0.5 * dm.cos(TAU * q), 0.8); }
    else if (st === 'bump') f = 0.35 + 0.65 * Math.sqrt(Math.max(0, 1 - dm.ip((u - 0.5) / 0.3, 2)));
    else if (st === 'arrow') { const v = Math.abs(u - 0.5); f = v < 0.09 ? 1 - v / 0.09 * 0.3 : v > 0.46 ? 0.7 - (v - 0.46) / 0.04 * 0.6 : 0.7 - 0.08 * dm.sin(Math.PI * (v - 0.09) / 0.37); }
    else if (st === 'scythe') f = u < 1 - steep ? 0.12 + 0.88 * dm.pow(u / (1 - steep), 2.6) : 0.12 + 0.88 * (1 - u) / steep;
    else if (st === 'petal') f = Math.sqrt(dm.sin(Math.PI * u));
    r = b.R - b.depth * (1 - f * tall(k));
    // small secondary teeth along the crown: each rises gently, then drops off a sharp corner on its leading side
    if (steps > 0 && f > 0.98) { const v = clip((u - a) / sp, 0, 0.9999) * (steps + 1), q = v - Math.floor(v); r -= cut * (1 - q); }
    if (b.heavy && k === 0) r += b.heavy * dm.ip(dm.sin(Math.PI * u), 2); else if (b.heavy) r -= b.heavy * 0.25;
    R[spin > 0 ? i : (N - i) % N] = r * MM;
  }
  return smooth(R, crisp > 0.6 ? 1 : crisp > 0.3 ? 2 : 3, crisp > 0.6 ? 1 : 2);                       // corner radius: about 0.2 mm when crisp, 0.5 mm when worn or cheaply cast
}
function smooth(R, w, times = 2) {
  let a = R;
  for (let k = 0; k < times; k++) {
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
// A ring sector between two cracks, as a body of its own: outline about its own centre of mass, mass, inertia
export function fragment(d, R, a0, a1, rnd) {
  const P = [], n0 = Math.ceil(a0 / TAU * N), n1 = Math.floor(a1 / TAU * N), ri = d.rin, at = a => R[((Math.round(a / TAU * N) % N) + N) % N], crack = (a, out) => { const ro = at(a), L = []; for (let k = 1; k < 4; k++) { const q = k / 4, rr = ri + (ro - ri) * q, w = a + (rnd() - 0.5) * 0.0035 / rr; L.push([dm.cos(w) * rr, dm.sin(w) * rr]); } return out ? L : L.reverse(); };
  P.push([dm.cos(a0) * ri, dm.sin(a0) * ri], ...crack(a0, true), [dm.cos(a0) * at(a0), dm.sin(a0) * at(a0)]); for (let i = n0 + 1; i < n1; i += 3) { const j = (i % N + N) % N, a = i / N * TAU; P.push([dm.cos(a) * R[j], dm.sin(a) * R[j]]); }
  P.push([dm.cos(a1) * at(a1), dm.sin(a1) * at(a1)], ...crack(a1, false), [dm.cos(a1) * ri, dm.sin(a1) * ri]); const m0 = Math.max(1, Math.round((a1 - a0) / 0.12)); for (let k = 1; k < m0; k++) { const a = a1 + (a0 - a1) * k / m0; P.push([dm.cos(a) * ri, dm.sin(a) * ri]); }
  let S = 0, cx = 0, cy = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], w = p[0] * q[1] - q[0] * p[1]; S += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w; } S /= 2; cx /= 6 * S; cy /= 6 * S;
  const Q = P.map(p => [p[0] - cx, p[1] - cy]); let xx = 0, yy = 0, xy = 0; for (let i = 0; i < Q.length; i++) { const p = Q[i], q = Q[(i + 1) % Q.length], w = p[0] * q[1] - q[0] * p[1]; xx += (p[0] * p[0] + p[0] * q[0] + q[0] * q[0]) * w; yy += (p[1] * p[1] + p[1] * q[1] + q[1] * q[1]) * w; xy += (p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * w; }
  const t = d.thick, sig = d.met.rho * (d.spec.blade.fill ?? 0.78) * t, m = S * sig; xx *= sig / 12; yy *= sig / 12; xy *= sig / 24;       // second moments of mass about the centre
  const C = new Float64Array(N); for (let i = 0; i < N; i++) { const a = i / N * TAU, c = dm.cos(a), s = dm.sin(a); let best = 0.0008; for (let k = 0; k < Q.length; k++) { const p = Q[k], q = Q[(k + 1) % Q.length], ex = q[0] - p[0], ey = q[1] - p[1], den = c * ey - s * ex; if (Math.abs(den) < 1e-12) continue; const r = (p[0] * ey - p[1] * ex) / den, u = Math.abs(ex) > Math.abs(ey) ? (c * r - p[0]) / ex : (s * r - p[1]) / ey; if (u >= -1e-9 && u <= 1 + 1e-9 && r > best) best = r; } C[i] = best; }
  const c = finish(C), h = m * t * t / 12, e = Math.sqrt(dm.ip((xx - yy) / 2, 2) + xy * xy), zc = (d.zlo + d.zhi) / 2;
  return { m, Ia: xx + yy, It: (xx + yy) / 2 + h, dI: e, psi: 0.5 * dm.atan2(2 * xy, xx - yy), zc, cx: 0, cy: 0, c, zlo: d.zlo, zhi: d.zhi, bevel: 0, mu: d.mu, mat: d.met, tipRings: [], hull: [{ rim: true, z: d.zlo, mu: d.mu }, { rim: true, z: d.zhi, mu: d.mu }], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: 0.03, Rm: c.max, part: 'frag', spec: d.spec, at: [cx, cy], a0, a1, pts: Q, thick: t };
}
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
  // Everything under and over the blade, as stacked solid slices, so any part of one top can run into any part of another
  const slab = (part, C, a, z) => ({ part, c: C, zlo: a, zhi: z, mu: 0.25, mat: METALS.abs, bevel: 0 }), disc = q => finish(new Float64Array(N).fill(q)), last = tip.rings[tip.rings.length - 1], foot = Math.max(1.0, last[0] + last[1]) * MM;
  const under = [slab('tip', disc(foot), 0, 1.6 * MM), slab('gear', disc(tip.gear * MM), 1.6 * MM, zR)], over = Q ? [slab('trim', disc(Q.Rtop), top, Math.max(top + 0.0008, Q.top))] : [];
  body.slabs = [slab('core', cc, zR, zB), ...under, ...over];
  // what is left after the lock lets go
  body.pieces = [
    { m: bladeM, Ia: bladeIz, It: tr2(bladeM, bladeIz, t, zM) - bladeM * dm.ip(zM - zc, 2), zc: zM, cx: ring.cx / bladeM, cy: ring.cy / bladeM, c, zlo: zB, zhi: top, bevel: 0, mu: metal.mu, mat: metal, dI: ring.dI, psi: ring.psi, tipRings: [], hull: [{ rim: true, z: zB, mu: metal.mu }, { rim: true, z: top, mu: metal.mu }], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: drag, Rm: c.max, part: 'blade', spec },
    { m: lowerM, Ia: lowerIz, It: lowerIz / 2 + cm * (ct * ct / 12 + dm.ip(zC - lz, 2)) + tm * (zR * zR / 12 + dm.ip(zT - lz, 2)), zc: lz, cx: 0, cy: 0, c: cc, zlo: zR, zhi: zR + ct, bevel: 0, mu: 0.25, mat: METALS.abs, tipRings, hull: [{ rd: cr, rf: 0.0006, z: zR + 0.0006, mu: 0.25 }, { rd: cr, rf: 0.0006, z: zR + ct, mu: 0.25 }], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: 0.02, Rm: cc.max, part: 'core', spec },
  ];
  body.pieces[0].slabs = over; body.pieces[1].slabs = under;
  // the plastic hub and cover, which is all that is left up there when a brittle blade goes
  { const M = inner.m + (Q ? Q.m : 0), z = (inner.m * zM + (Q ? Q.m * Q.z : 0)) / M, I = inner.Iz + (Q ? Q.Iz : 0), C = disc(ri - 0.0004); body.hub = { m: M, Ia: I, It: I / 2 + M * t * t / 12, zc: z, cx: 0, cy: 0, c: C, zlo: zB, zhi: top, bevel: 0, mu: 0.25, mat: METALS.abs, tipRings: [], hull: [{ rim: true, z: zB, mu: 0.25 }, { rim: true, z: top, mu: 0.25 }, ...(Q ? [{ rd: Q.Rtop, rf: 0.0005, z: Q.top - 0.0005, mu: 0.25 }] : [])], gear: 0, lock: 1e9, Il: 1, Iu: 1, dragK: 0.03, Rm: C.max, part: 'hub', spec, slabs: over }; }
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
