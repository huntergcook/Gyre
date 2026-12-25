import { CHECK_IDS, validate, converge, impact } from '../lab.js'; import { PRESETS, METALS, clone } from '../parts.js';
for (const i of CHECK_IDS) { const r = validate(i); console.log(r.pass ? 'PASS' : 'FAIL', r.name.padEnd(40), r.theory.toPrecision(5), r.got.toPrecision(5), r.unit, (r.err * 100).toFixed(3) + '%'); }


