// Driving mode: the broken pieces. Each is a flat or long block with an uneven outline, and remembers which part of which building it was, so a slab still has its carpet
// and a wall panel its windows.
import * as THREE from 'three';
import { FACE } from './cells.js';
import { NZ } from './noise.js';
const ROT = `vec3 qr(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }`;
// unit block, 12 points round the outline (three a side) at two levels, plus four bars that stick out of the ends
function block() {
  const P = [], X = [], ring = []; for (let s = 0; s < 4; s++) for (let i = 0; i < 3; i++) { const t = -1 + i * 2 / 3, c = [[t, -1], [1, t], [-t, 1], [-1, -t]][s]; ring.push(c); } const v = (i, z) => { P.push(ring[i][0], ring[i][1], z); X.push(i, 0); }, o = z => { P.push(0, 0, z); X.push(-1, 0); };
  for (let i = 0; i < 12; i++) { const j = (i + 1) % 12; o(1); v(i, 1); v(j, 1); o(-1); v(j, -1); v(i, -1); v(i, -1); v(j, -1); v(j, 1); v(i, -1); v(j, 1); v(i, 1); }
  for (let b = 0; b < 4; b++) { const y = (b - 1.5) * .45; for (const [a, c] of [[0, 1], [1, 2], [2, 0]]) { const q = [[0, 1], [.87, -.5], [-.87, -.5]]; for (const [e, k] of [[0, a], [1, a], [1, c], [0, a], [1, c], [0, c]]) { P.push(q[k][0], y, q[k][1]); X.push(100 + b, e); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.length).fill(.577), 3)); g.setAttribute('aX', new THREE.BufferAttribute(new Float32Array(X), 2)); return g;
}
const VS = `attribute vec2 aX; attribute vec4 aP; attribute vec4 aQ; attribute vec3 aV; attribute vec3 aW; attribute vec4 aH; attribute vec4 aT; attribute vec2 aU; uniform float uK; varying vec3 vL; flat varying vec4 vH; flat varying vec4 vT; flat varying vec3 vU; varying float vB; varying vec3 vW;`;
// kinds: 0 slab, 1 wall panel, 2 concrete or steel member, 3 cut stone, 4 timber, 5 thatch, 6 lump, 7 sheet metal, 8 building block
const VB = `int kd=int(aP.w+.5); float id=aH.w*91.7; vec3 u=position; vB=0.; float k=1.-uK;
 if(aX.x>99.){ float b=aX.x-100.; float sg=h1(id+b)<.5?-1.:1.; bool on=(kd==0||kd==2||kd==1&&aT.x>.5&&aT.x<1.5)&&aT.x!=0.&&aT.x!=2.&&aT.x<4.5&&h1(id*3.+b*5.)<.8; float len=.18+.5*h1(id*7.+b); vec3 r=vec3(sg*(aH.x-.12+aX.y*(len+.12)),position.y*aH.y+ (h1(id+b*3.)-.5)*aH.y*.3,(h1(id*5.+b)-.5)*aH.z); r.yz+=position.xz*.016; r.z+=aX.y*(h1(id*9.+b)-.4)*len*.8; u=r; vB=on?1.:-1.; }
 else { float j=(kd==0||kd==1)?.30:kd==6?.34:kd==3||kd==8?.10:kd==5?.25:.05; if(aX.x>-.5){ float a=h1(aX.x*3.1+id),b=h1(aX.x*5.7+id*1.3); float z=position.z; bool sx=abs(position.x)>.99,sy=abs(position.y)>.99; float in1=a*j+(z>0.?b*.05:0.); if(kd==2||kd==4){ if(sx) u.x*=1.-a*.22/max(1.,aH.x)-b*.05*z; } else { if(sx) u.x*=1.-in1; if(sy) u.y*=1.-in1; if(sx&&sy) u.xy*=1.-j*.45*b; } if(kd==6) u.z*=.55+.45*b; } else if(kd==6) u.z*=1.15; u*=aH.xyz; }`;
export class Pieces {
  constructor(n, U, scene, cells) {
    this.n = n; this.cells = cells; const src = block(), g = this.geo = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); const A = this.A = {}; for (const [k, w] of [['aP', 4], ['aQ', 4], ['aV', 3], ['aW', 3], ['aH', 4], ['aT', 4], ['aU', 2]]) { const a = A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * w), w); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } for (let i = 0; i < n; i++) A.aP.array[i * 4 + 3] = -9; this.top = 0; g.instanceCount = 0;
    const unif = s => { for (const k of ['uK', 'tNz', 'uAo']) s.uniforms[k] = U[k]; }, post = `vL=u; vH=aH; vT=aT; vU=vec3(aU,aP.w); vec4 q=normalize(aQ-.5*k*vec4(aW*aQ.w+cross(aW,aQ.xyz),-dot(aW,aQ.xyz))); vec3 transformed=aP.w<-1.||vB<-.5?vec3(0.,0.,-1e4):aP.xyz-aV*k+qr(q,u); vW=transformed;`;
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => { unif(s); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NZ}\n${ROT}\n${VS}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,0.,1.);').replace('#include <begin_vertex>', VB + post);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NZ}\nuniform float uAo; varying vec3 vL; flat varying vec4 vH; flat varying vec4 vT; flat varying vec3 vU; varying float vB; varying vec3 vW;\n${FACE}\nSf SF;
        void shard(){ Sf f; f.c=vec3(.5); f.r=.95; f.m=0.; f.h=0.; f.e=vec3(0.); f.cut=0.; int kd=int(vU.z+.5), st=int(vT.x+.5); float z=vL.z/vH.z, s=vT.y, id=vH.w; vec2 p=vec2(vT.z+vL.x*vU.x,vT.w+vL.y); FX=fwidth(p.x)+1e-5; FY=fwidth(p.y)+1e-5; float n=fb(vL.xy*1.7+id*9.+vL.z*3.), n1=n3(vL*5.+id*30.); vec3 con=vec3(.50,.48,.45)*(.55+.7*n);
          bool up=z>.93, dn=z<-.93; bool panel=kd==1&&up&&st<8; if(panel) facade(st,p,s,floor(p.y/3.6),.75,vec2(0.),true,f);
          if(vB>.5){ f.c=vec3(.17,.085,.05); f.m=.5; f.r=.65; }
          else if(kd==0){ f.h=n1*.04; if(up){ float hq=vU.y; vec3 ca=hq<.4?vec3(.16,.19,.24):hq<.7?vec3(.30,.25,.19):vec3(.34,.33,.31); vec2 u=floor(p/.6); f.c=mix(st==4?con:ca*(.8+.25*mod(u.x+u.y,2.)),vec3(.44,.42,.38),clamp(n*1.5-.2,0.,.85)); } else if(dn){ vec2 u=fract(p/.6); f.c=mix(vec3(.60,.59,.56)*(.8+.3*step(.04,min(u.x,u.y))),con,smoothstep(.3,.6,n)); } else { f.c=con*(.8+.4*n1); vec2 q=vec2(fract((vL.x+vL.y)/.3)-.5,z*vH.z/.3); if(length(q)<.07) f.c=vec3(.18,.08,.05); } }
          else if(kd==1){ if(!panel){ f.c=dn?vec3(.60,.57,.52)*(.6+.5*n):st==2?mix(vec3(.38,.16,.11),vec3(.50,.46,.40),step(.72,fract((vL.x+vL.y)/.09)))*(.7+.5*n1):st==6?vec3(.45,.37,.25)*(.6+.5*n):st==0?vec3(.30,.31,.32):con; f.r=.95; f.h=n1*.05; } }
          else if(kd==2){ f.c=st==0?mix(vec3(.30,.17,.11),vec3(.34,.34,.33),n):st==2?vec3(.38,.16,.11)*(.6+.7*n1):st==6?vec3(.13,.085,.05):con; f.h=n1*.04; if(st==0){ f.m=.4; f.r=.7; } }
          else if(kd==3){ f.c=mix(vec3(.47,.43,.36),vec3(.40,.385,.355),h1(id*7.))*(.55+.75*fb(vL.xy*2.+id*5.))*(.75+.4*n1); f.h=n1*.05; }
          else if(kd==4){ f.c=mix(vec3(.22,.14,.085),vec3(.44,.32,.20),h1(id*7.))*(.65+.7*n2(vec2(vL.x*2.,(vL.y+vL.z)*40.))); if(abs(vL.x)>vH.x*.86) f.c=vec3(.52,.40,.26)*(.7+.5*n1); }
          else if(kd==5){ f.c=mix(vec3(.38,.30,.17),vec3(.24,.20,.13),n)*(.55+.9*n2(vL.yx*vec2(26.,3.)/max(.3,vH.y))); f.r=1.; }
          else if(kd==7){ f.c=st==8?vec3(.70,.69,.65):vec3(.30,.31,.32); f.c*=.7+.5*n; f.m=.7; f.r=.45; f.h=n*.02; }
          else if(kd==8){ f.c=(up||dn||abs(vL.y)>vH.y*.9)?vec3(.70,.69,.64)*(.8+.3*n):vec3(.46,.45,.43)*(.6+.7*n1); f.h=n1*.01; }
          else { f.c=mix(vec3(.46,.44,.40),vec3(.36,.33,.29),h1(id*7.))*(.55+.8*n1); f.h=n1*.05; }
          SF=f; }`)
        .replace('#include <map_fragment>', 'shard(); if(SF.cut>.5) discard; diffuseColor.rgb=mix(SF.c,vec3(.47,.45,.41),.22*n2(vL.xy*2.+vH.w*7.));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=max(.12,SF.r);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=SF.m;')
        .replace('#include <normal_fragment_begin>', 'vec3 fd=cross(dFdx(vViewPosition),dFdy(vViewPosition)); vec3 normal=normalize(fd); if(dot(normal,vViewPosition)<0.) normal=-normal; vec3 nonPerturbedNormal=normal;').replace('#include <normal_fragment_maps>', 'normal=bump(normal,-vViewPosition,SF.h);').replace('#include <emissivemap_fragment>', ''); };
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.onBeforeCompile = s => { unif(s); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${NZ}\n${ROT}\n${VS}`).replace('#include <begin_vertex>', VB + post); };
    const e = this.mesh = new THREE.Mesh(g, m); e.customDepthMaterial = d; e.frustumCulled = false; e.castShadow = e.receiveShadow = true; scene.add(e);
  }
  set(NW, R) {
    const { aP, aQ, aV, aW, aH, aT, aU } = this.A, C = this.cells, M = C.map; let lo = 1e9, hi = -1;
    for (let o = 0; o < NW.length; o += 10) { const i = NW[o], k = NW[o + 1], c = NW[o + 5]; aP.array[i * 4 + 3] = k < 0 ? -9 : k; if (i < lo) lo = i; if (i > hi) hi = i; if (k < 0) continue; aH.array.set([NW[o + 2], NW[o + 3], NW[o + 4], NW[o + 9]], i * 4); const s = c >= 0 ? M.structs[C.st[c]] : null; aT.array.set([c >= 0 ? C.sty[c] : 7, s ? s.seed : 0, NW[o + 6], NW[o + 7]], i * 4); aU.array.set([NW[o + 8], (c * 7919 % 997) / 997], i * 2); if (i >= this.top) this.top = i + 1; }
    if (hi >= 0) for (const a of [aH, aT, aU]) { a.addUpdateRange(lo * a.itemSize, (hi - lo + 1) * a.itemSize); a.needsUpdate = true; }
    for (let o = 0; o < R.length; o += 14) { const i = R[o], p = i * 4, v = i * 3; if (i < lo) lo = i; if (i > hi) hi = i; aP.array[p] = R[o + 1]; aP.array[p + 1] = R[o + 2]; aP.array[p + 2] = R[o + 3]; for (let k = 0; k < 4; k++) aQ.array[p + k] = R[o + 4 + k]; for (let k = 0; k < 3; k++) { aV.array[v + k] = R[o + 8 + k]; aW.array[v + k] = R[o + 11 + k]; } }
    if (hi >= 0) for (const a of [aP, aQ, aV, aW]) { a.addUpdateRange(lo * a.itemSize, (hi - lo + 1) * a.itemSize); a.needsUpdate = true; } this.geo.instanceCount = this.top; this.mesh.visible = this.top > 0;
  }
}
