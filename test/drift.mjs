import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init(); CFG.drunk = 0; CFG.jointReaction = +(process.argv[2]??0);
for (const k of (process.argv[3]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
let mw=0;
for (let i = 0; i < 600; i++) { sim.tick(); for (const p of h.list){const w=p.rb.angvel(); mw=Math.max(mw,Math.hypot(w.x,w.y,w.z));}
 if (i%120===0){ const p=h.parts.pelvis.rb.translation(), v=h.com().v; console.log((i/60).toFixed(0),'pos',p.x.toFixed(2),p.z.toFixed(2),'v',v.x.toFixed(2),v.z.toFixed(2),'tilt',h.debug.tilt.toFixed(1),'yaw', (h.parts.pelvis.rb.angvel().y).toFixed(2)); } }
console.log('wmax', mw.toFixed(1), 'falls', h.falls);
