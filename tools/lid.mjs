// throw tops hard inside a lidded arena: nothing may pass through the sheet, and energy must not grow
import { build, clone, PRESETS } from '../parts.js'; import { Sim, makeArena, rng, ARENA_PRESETS } from '../physics.js';
const r=rng(4);let esc=0,thru=0,bad=0,n=0,worst=0;
for(const shape of ['round','hex','oval'])for(let k=0;k<120;k++){const ar=makeArena({...ARENA_PRESETS.hex,shape,lid:true}),d=build(clone(PRESETS[k%8])),s=new Sim([d],ar,{bursts:false,seed:k,model:{Ms:0,Ew:0}}),b=s.bodies[0];s.launch(0,{rpm:9000,tilt:r()*40,dir:r()*360,x:(r()-.5)*.12,y:(r()-.5)*.12,z:.005,vx:(r()-.5)*6,vy:(r()-.5)*6,vz:1+r()*3});let e0=s.energy(),was=false;n++;const o=new Float64Array(4);let up=0;
 for(let i=0;i<14000;i++){const pz=b.s[2],pov=b.over;s.step();const e=s.energy();if(e>e0+1e-3)up=Math.max(up,e-e0);e0=Math.min(e0,e);ar.rho(b.s[0],b.s[1],o);if(b.over&&!was){was=true;if(o[0]>ar.lid.ro+.012)thru++;else esc++}if(!isFinite(b.s[0])){bad++;break}if(s.over)break}worst=Math.max(worst,up)}
console.log('throws',n,'left through opening',esc,'passed through sheet',thru,'broken',bad,'worst energy gain J',worst.toFixed(4));
