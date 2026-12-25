import { PRESETS, build, launcherRpm } from '../parts.js';
import { Sim, makeArena, openers, rng } from '../physics.js';
const n=+(process.argv[2]||4), arena=process.argv[3]||'basin', V=process.argv[4];
const defs=PRESETS.map(p=>build(p)), names=PRESETS.map(p=>p.name), wins=names.map(()=>0), games=names.map(()=>0), how={}, tab=names.map(()=>names.map(()=>0)); let T=0,c=0,steps=0,hits=0,pk=[],mx=0; const t0=performance.now();
for(let i=0;i<8;i++)for(let j=i+1;j<8;j++)for(let k=0;k<n;k++){
 const ar=makeArena(arena), s=new Sim([defs[i],defs[j]],ar,{seed:k*77+i*9+j}), r=rng(k*131+i*17+j*3); openers(2,ar,r).forEach((o,q)=>s.launch(q,{...o,rpm:launcherRpm(q?defs[j]:defs[i],o.rpm)}));
 while(!s.over&&s.t<240){s.run(2400);for(const e of s.events)if(e.type==='hit'){hits++;pk.push(e.peak)}s.events.length=0;for(const b of s.bodies){const v=Math.hypot(b.s[3],b.s[4]);if(v>mx)mx=v}}
 const w=s.over?.winner, h=s.over?.how||'timeout'; how[h]=(how[h]||0)+1; if(w>=0){const a=w?j:i,l=w?i:j;wins[a]++;tab[a][l]++} games[i]++;games[j]++;T+=s.t;c++;steps+=s.n;
 if(V&&k<2)console.log(names[i],'v',names[j],s.t.toFixed(1),h,w>=0?names[w?j:i]:'-',s.bodies.slice(0,2).map(b=>b.hits+'h '+b.peakHit.toFixed(0)+'N lock'+b.lockPhi.toFixed(2)+' L'+[...b.loss].map(x=>x.toFixed(1))).join(' | '));
}
pk.sort((a,b)=>a-b);
console.log(arena,'avg',(T/c).toFixed(1)+'s',JSON.stringify(how),'hits/battle',(hits/c).toFixed(0),'peak p50/p90/max',pk[pk.length>>1]?.toFixed(0),pk[pk.length*.9|0]?.toFixed(0),pk.at(-1)?.toFixed(0),'vmax',mx.toFixed(1),((performance.now()-t0)/steps*1e3).toFixed(2)+'us/step');
console.log(names.map((m,i)=>m+' '+(100*wins[i]/games[i]).toFixed(0)+'%').join('  '));
if(V)tab.forEach((r,i)=>console.log(names[i].padEnd(10),r.join('\t')));
