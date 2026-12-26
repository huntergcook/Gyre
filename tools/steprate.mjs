// same battles at different step sizes: does the winner change, and do the averages?
import { randomTop } from '../random.js'; import { PRESETS, clone, build, launcherRpm } from '../parts.js'; import { Sim, makeArena, openers, rng } from '../physics.js';
const R=makeArena('basin'),fid=+process.argv[2],n=+process.argv[3],out=[];for(let k=0;k<n;k++){const r0=rng(k*77+6),D=[0,1].map(()=>build(randomTop(clone(PRESETS[0]),{metal:1},r0,1))),s=new Sim(D,R,{seed:k+5,fid}),r=rng(k*131+7);openers(2,R,r).forEach((o,q)=>s.launch(q,{...o,rpm:launcherRpm(D[q],9400)}));while(!s.over&&s.t<30)s.run(240);out.push([s.over?s.over.winner:-9,s.over?.how||'going',+s.t.toFixed(2)])}
console.log(JSON.stringify(out));
