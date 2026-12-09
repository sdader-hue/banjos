import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = +(process.argv[2]??0);
const imp = +(process.argv[3]||60), ang = +(process.argv[4]||0) * Math.PI/180, every=+(process.argv[5]||6);
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity;
for (let i=0;i<60;i++) sim.tick();
h.push({ x: Math.sin(ang)*imp, y: 0, z: Math.cos(ang)*imp });
for (let i = 0; i < 60*4; i++) { sim.tick();
  if (i%every===0){ const c=h.com(); const [L,Rr]=h.legs; const fl=L.foot.rb.translation(), fr=Rr.foot.rb.translation();
   console.log((i/60).toFixed(2), h.state.slice(0,5), 'tilt', h.debug.tilt.toFixed(0), 'h', h.debug.h.toFixed(2), 'com', c.p.x.toFixed(2), c.p.z.toFixed(2), 'v', c.v.x.toFixed(2), c.v.z.toFixed(2), 'L', fl.x.toFixed(2), fl.z.toFixed(2), 'R', fr.x.toFixed(2), fr.z.toFixed(2), 'sw', (L.swing?'L':'-')+(Rr.swing?'R':'-'), 'tgt', L.swing?.target? L.swing.target.x.toFixed(2)+','+L.swing.target.z.toFixed(2): Rr.swing?.target? Rr.swing.target.x.toFixed(2)+','+Rr.swing.target.z.toFixed(2):'', 'ld', (L.loadS/W).toFixed(2), (Rr.loadS/W).toFixed(2), 'cpo', (h.debug.cpOut??0).toFixed(2)); } }
console.log('falls', h.falls);
