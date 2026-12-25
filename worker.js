import { battle, impact, validate, converge } from './lab.js';
import { Baker } from './baker.js';
import { solveModes } from './modes.js';
import { solo } from './lab.js';
const jobs = { battle, impact, validate, converge, solo, modes: ({ blade, spin, R }) => solveModes(blade, spin, R) };
let cur = 0; const ch = new MessageChannel(); let next = null; ch.port1.onmessage = () => next && next();
onmessage = e => {
  const { id, fn, arg } = e.data;
  if (fn === 'bake') {                                      // stream chunks; a newer job cancels this one
    const me = ++cur, b = new Baker(arg);
    next = () => { if (me !== cur) return; const c = b.chunk(0.1); postMessage({ id, chunk: c }, [c.F.buffer, c.S.buffer, ...c.A.filter(Boolean).map(a => a.buffer)]); if (!c.done) ch.port2.postMessage(0); }; next(); return;
  }
  if (fn === 'stop') { cur++; return; }
  try { postMessage({ id, ok: jobs[fn](arg) }); } catch (x) { postMessage({ id, err: String(x && x.stack || x) }); }
};
