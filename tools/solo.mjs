import { build, PRESETS, clone, launcherRpm } from '../parts.js'; import { Sim, makeArena } from '../physics.js';
for(const i of [1,2]){const d=build(clone(PRESETS[i])),s=new Sim([d],makeArena('basin'),{});s.launch(0,{rpm:launcherRpm(d,9352),tilt:1,x:.02,y:0,z:.01});while(s.bodies[0].alive&&s.t<420)s.run(2400);console.log(PRESETS[i].name,s.t.toFixed(0)+'s')}
