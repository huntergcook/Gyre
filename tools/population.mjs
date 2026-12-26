// whole-population check with random tops at each wildness: endings, breakage, length, quiet time
import { randomTop } from '../random.js'; import { PRESETS, METALS, clone, build, launcherRpm } from '../parts.js'; import { Sim, makeArena, openers, rng, FLOORS } from '../physics.js';
if(process.env.BR){const r=+process.env.BR,f=r/128;FLOORS.bowl.R=r;FLOORS.bowl.k=FLOORS.bowl.k.map(([a,b])=>[a>300?a:a*f,b*(+process.env.BK||1)])}
const nb=+process.argv[2]||50,off=+process.argv[3]||0,lock=+process.argv[4]||1;
for(const wild of (process.argv[5]||'1,2').split(',').map(Number)){const how={},T=[];let sh=0,odd=0,snap=0,lid=0,chipM=0,real=0,burst=0,meet=0,tt=0;const R=makeArena(process.env.AR||'basin');
for(let k=0;k<nb;k++){const r0=rng((k+off)*77+wild*5+1),A=[0,1].map(()=>randomTop(clone(PRESETS[0]),{},r0,wild)),D=A.map(a=>build(a)),s=new Sim(D,R,{seed:k+off+5,lock}),r=rng((k+off)*131+7);openers(2,R,r).forEach((o,q)=>s.launch(q,{...o,rpm:launcherRpm(D[q],9400)}));while(!s.over&&s.t<40)s.run(240);const h=s.over?.how||'going';how[h]=(how[h]||0)+1;T.push(s.t);
for(const i of [0,1]){const m=METALS[A[i].blade.metal],b=s.bodies[i];if(m.brittle){odd++;if(b.fin==='Shattered')sh++}else{real++;snap+=b.snaps;chipM+=b.chips}if(b.fin==='Burst')burst++}
let e=0;for(const v of s.events){if(v.type==='lid')lid++;if(v.type==='hit'&&v.b<2&&v.b>=0&&v.peak>30&&v.t-e>.03){e=v.t;meet++}}tt+=s.t}
T.sort((a,b)=>a-b);console.log('wild',wild,JSON.stringify(how),'bursts',burst,'len p10/50/90',[.1,.5,.9].map(p=>T[nb*p|0].toFixed(1)).join(' '),'| brittle tops',odd,'shattered',sh,'| other tops',real,'snaps',snap,'chips',chipM,'| lids off',lid,'| meetings/s',(meet/tt).toFixed(2))}
