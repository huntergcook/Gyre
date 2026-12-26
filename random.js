// Random tops. Any group can be locked and is then carried over untouched.
import { METALS, CORES, TIPS, STYLES, readout, clone } from './parts.js';
import { TRIMS, FINISHES } from './trim.js';
export const GROUPS = { metal: 'Material', shape: 'Blade shape', base: 'Core and tip', trim: 'Plastic', paint: 'Colours' };
const PAINT = `e8402a 1b1d22 ffc247|2f6fd0 f2f4f7 ffb03a|12a594 12211f f6e7c1|f4b400 1c1c20 e6392f|d7263d f7f3ea 1b2a49|7a3ff2 15111f 6ff0d0|0b7fab f5efe0 ff6b35|2b2d42 ef233c edf2f4|ff7f50 23395b fff1d6|1f9d55 f7f7ef ffd23f|e84393 2b1230 ffe3f1|0d3b66 faf0ca f95738|a4161a 0b090a f5cb5c|3a86ff 111827 ff4d8d|f28482 1d3557 f1faee|8ac926 1c2321 fdfcdc|c77dff 240046 ffd166|ffffff 20242c 00a6fb|202124 ff5a1f ffd9a0|b5651d f8edd8 1d4e4a|00b4d8 03121f caf0f8|ff9f1c 2b1a4a f5f3f7|6b7f3a 1f1d16 f2c14e|e63946 a8dadc 1d3557`.split('|').map(x => x.split(' ').map(c => '#' + c));
const ADJ = 'Cinder Salt Hollow Crooked Static Velvet Loud Paper Midnight Copper Restless Glass Bitter Sunken Lucky Rusted Silent Electric Feral Polar Marble Wicked Humming Tidal Dusty Scarlet Drifting Stubborn Molten Gilded'.split(' '), NOUN = 'Anvil Jackal Comet Lantern Thistle Magpie Kiln Piston Quarry Gimlet Bramble Tusk Halyard Ember Badger Cyclone Sundial Mantis Turbine Beetle Corsair Marlin Hornet Obelisk Rook Monsoon Dynamo Heron Cog Vandal'.split(' ');
export const WILD = ['Tame', 'Wild', 'Crazy'];
const REAL = Object.keys(METALS).filter(k => k !== 'abs' && !METALS[k].solid && !METALS[k].brittle), ODD = Object.keys(METALS).filter(k => METALS[k].solid || METALS[k].brittle);
export function randomTop(cur, locks = {}, rnd = Math.random, wild = 1) {
  const R = (a, b, s = 0) => { const v = a + rnd() * (b - a); return s ? +(Math.round(v / s) * s).toFixed(4) : v; }, I = (a, b) => a + Math.floor(rnd() * (b - a + 1)), P = l => l[Math.floor(rnd() * l.length) % l.length], C = p => rnd() < p; let s = null;
  for (let q = 0; q < 200; q++) {
    s = clone(cur); s.blurb = ''; delete s.serial; const b = s.blade;
    if (!locks.metal) { b.metal = P(C([0, .3, .45][wild]) ? ODD : REAL); delete b.body; delete b.split; b.pole = C(.5) ? 1 : -1; if (C(.22)) { const o = P(['aluminium', 'magnesium', 'titanium', 'zinc', 'steel'].filter(k => k !== b.metal)); b.body = o; b.split = R(1.5, 4.5, .1); } }
    const rho = METALS[b.metal].rho;
    if (!locks.shape) {
const few = C(.55), W = wild; b.lobes = few ? I(2, 5) : I(5, W ? 14 : 12); b.R = R(23 - W, 25.5 + W * .8, .1); b.depth = few ? R(.6 + W * .5, 3 + W * 1.1, .1) : R(.3 + W * .3, 1.8 + W * .8, .1); b.span = few ? R(.2, .84, .02) : R(.15, .7, .02); b.rake = R(-.95, .95, .05); b.edge = R(.6, 2.4, .1); b.bevel = C(.5) ? 0 : I(-15 - W * 4, 15 + W * 4); b.inner = R(12.5 - W * .5, 16.5, .5); b.heavy = C(.08 * W) ? R(.2, .3 + W * .3, .1) : 0;
      b.style = C(W ? .82 : .35) ? P(Object.keys(STYLES)) : 'classic'; b.seed = I(1, 99); b.vary = C(.22 * W) ? R(.2, .3 + W * .3, .05) : 0; b.crisp = R(.55, 1, .05); b.steps = C(.6) ? I(0, 4) : 0; b.cut = R(.15, .3 + W * .25, .05);
      b.thick = Math.max(3.5, Math.min(9.5, +(R(4.8 - wild * .5, 7.4 + wild * .8) * (6600 / rho) ** .4).toFixed(1))); b.rim = C(.84) ? 'bare' : P(['rubber', 'nylon']); delete b.fill;
    }
    if (!locks.base) { s.core = P(Object.keys(CORES)); s.tip = P(Object.keys(TIPS)); s.spin = C(.72) ? 1 : -1; }
    if (!locks.trim) { const n = Math.round(b.lobes) || 3; s.trim = { style: P(Object.keys(TRIMS).filter(k => k !== 'none')), n: C(.7) && n >= 2 ? (n > 6 && C(.5) && n % 2 === 0 ? n / 2 : n) : I(3, 8), h: R(2.2, 5 + wild, .1), reach: R(.72, .96, .01), sweep: R(-.2, .7, .05), width: R(.62, 1, .02), layers: C(.5) ? 2 : 1, finish: P(['satin', 'satin', 'satin', 'matte', 'matte', 'frosted', 'clear', 'glossy', 'pearl', 'chrome']) }; s.emblem = I(0, 7); }
    if (!locks.paint) s.colors = [...P(PAINT)];
    if (playable(s, wild) || (locks.metal && locks.shape && locks.base)) break;
  }
  s.name = P(ADJ) + ' ' + P(NOUN); s.kind = kindOf(s); return s;
}
export function playable(s, wild = 1) {
  const b = s.blade, r = readout(s), ring = b.R - b.depth - b.inner, brittle = METALS[b.metal].Kc < 15; const v = [r.mass, r.Ia, r.topple, r.scrape]; if (!v.every(Number.isFinite)) return false;
  return r.mass > 20 && r.mass < 115 && r.topple < 750 && r.scrape > 14 && r.imbalance < .3 + .15 * wild && ring > (brittle ? 6.5 : 5) && b.thick >= 3;
}
const c01 = v => Math.max(0, Math.min(1, v));
// scores for the bars, all from the physics readout: weight, how long it should spin, floor grip, how hard the edge catches, resistance to bursting
export function statsOf(s) {
  const b = s.blade, r = readout(s), t = TIPS[s.tip], ring = t.rings[0], arm = t.free ? .05 : (ring[0] + ring[1] * .12) * t.mu * (s.tip === 'rubber' ? 1.1 : 1);
  return { weight: c01((r.mass - 20) / 70), stamina: c01(Math.sqrt(r.Ia / 32000) * (1 - .62 * c01(arm / .34)) + .12 - .05 * b.depth), grip: c01(Math.sqrt(r.drive / 3.1)), bite: c01(.12 + b.depth / 3.8 * (.45 + .35 * c01(1.1 - (b.span ?? 0)) + .3 * c01(b.rake)) + (b.rim === 'rubber' ? .2 : 0)), burst: c01((CORES[s.core].lock * 2e3 - 92) / 46 + (b.depth < 1 ? .15 : 0)) };
}
export function kindOf(s) {
  const q = statsOf(s); if (s.blade.heavy > .15 || s.tip === 'rubber' && q.bite < .35) return 'Wild card';
  if (q.grip > .45 && q.bite > .3 || q.bite > .62) return 'Attack'; if (q.burst > .7 && q.weight > .44 && q.bite < .4 && q.stamina < .78) return 'Defense'; if (q.grip < .4 && q.stamina > .6 && q.weight < .55) return 'Stamina'; if (q.weight > .5 && q.bite < .5) return 'Defense'; return q.grip < .4 && q.stamina > .55 ? 'Stamina' : q.bite > .55 ? 'Attack' : 'Balance';
}
