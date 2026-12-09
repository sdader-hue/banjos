import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = 0;
for (const k of (process.argv[2]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity;
for (let i=0;i<60;i++) sim.tick();
const [L,Rr]=h.legs; const kang=(l)=>M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())).x;
for (let i = 0; i < 60*2; i++) { h.input.z = +(process.argv[3]||0.5); sim.tick();
  if (i%3===0){ const c=h.com(); const fl=L.foot.rb.translation(), fr=Rr.foot.rb.translation();
   console.log((i/60).toFixed(2), h.state.slice(0,5), 'tilt', h.debug.tilt.toFixed(0), 'h', h.debug.h.toFixed(2), 'com', c.p.x.toFixed(2), c.p.z.toFixed(2), 'vz', c.v.z.toFixed(2), 'L', fl.x.toFixed(2), fl.y.toFixed(2), fl.z.toFixed(2), 'R', fr.x.toFixed(2), fr.y.toFixed(2), fr.z.toFixed(2), 'sw', (L.swing?'L':'-')+(Rr.swing?'R':'-')+(h.transfer?'T':' '), 'tgt', (L.swing||Rr.swing)?.target ? (L.swing||Rr.swing).target.x.toFixed(2)+','+(L.swing||Rr.swing).target.z.toFixed(2):'         ', 'ld', (L.loadS/W).toFixed(2), (Rr.loadS/W).toFixed(2), 'k', kang(L).toFixed(2), kang(Rr).toFixed(2)); } }
