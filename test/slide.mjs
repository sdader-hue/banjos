import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init(); CFG.drunk=0;
for (const k of (process.argv[2]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim=new Sim(R); const h=sim.addHuman({position:{x:0,y:0,z:0}});
const W=h.mass*9.81; const [L,Rr]=h.legs;
for(let i=0;i<30;i++) sim.tick();
h.startSwing = () => {}; // pas de pas : on observe juste le transfert
h.transfer = { leg: L, t: -100 };
let ms=0;
for(let i=0;i<60;i++){ sim.tick(); h.transfer = { leg: L, t: -100 }; const sv=(l)=>{const v=l.foot.rb.linvel(); return Math.hypot(v.x,v.z)}; ms=Math.max(ms,sv(L),sv(Rr));
 if(i%6===0){ const c=h.com(); console.log((i/60).toFixed(2),'comx',c.p.x.toFixed(3),'ld',(L.loadS/W).toFixed(2),(Rr.loadS/W).toFixed(2),'slide',sv(L).toFixed(2),sv(Rr).toFixed(2),'Lx',L.foot.rb.translation().x.toFixed(3),'Rx',Rr.foot.rb.translation().x.toFixed(3),'tilt',h.debug.tilt.toFixed(1)); } }
console.log(process.argv[2], 'max slide', ms.toFixed(2));
