import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk=+(process.env.D||0);
for (const k of (process.argv[2]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim=new Sim(R); const h=sim.addHuman({position:{x:0,y:0,z:-5}});
const W=h.mass*9.81; const [L,Rr]=h.legs;
const kang=(l)=>M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())).x;
const every=+(process.env.E||3), T=+(process.env.T||5);
for(let i=0;i<60*T;i++){ h.input.z=+(process.env.IZ??1); sim.tick(); const c=h.com();
 const tag=(L.swing?'L':'-')+(Rr.swing?'R':'-')+(h.transfer?'T':' ');
 const sv=(l)=>{const v=l.foot.rb.linvel(); return Math.hypot(v.x,v.z).toFixed(1)};
 const fl=L.foot.rb.translation(), fr=Rr.foot.rb.translation();
 if(i%every===0) console.log((i/60).toFixed(2), tag, 'tilt',h.debug.tilt.toFixed(0),'h',h.debug.h.toFixed(2),'com',c.p.x.toFixed(2),c.p.z.toFixed(2),'v',c.v.x.toFixed(2),c.v.z.toFixed(2),'L',fl.x.toFixed(2),fl.y.toFixed(2),fl.z.toFixed(2),'R',fr.x.toFixed(2),fr.y.toFixed(2),fr.z.toFixed(2),'ld',(L.loadS/W).toFixed(2),(Rr.loadS/W).toFixed(2),'sl',sv(L),sv(Rr),'k',kang(L).toFixed(2),kang(Rr).toFixed(2));
 if(h.falls) { console.log('FALL', h.fallCause); break; } }
