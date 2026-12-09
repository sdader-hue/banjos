import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = +(process.argv[2]??0);
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity;
const kang = (l)=> { const e=M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())); return e.x; };
const t0=+(process.argv[3]||0), t1=+(process.argv[4]||4), every=+(process.argv[5]||6);
for (let i = 0; i < 60*t1; i++) { sim.tick();
  if (i>=60*t0 && i%every===0){ const c=h.com(); const [L,Rr]=h.legs; const fl=L.foot.rb.translation(), fr=Rr.foot.rb.translation();
   console.log((i/60).toFixed(2), h.state.slice(0,5), 'tilt', h.debug.tilt.toFixed(0), 'h', h.debug.h.toFixed(2), 'com', c.p.x.toFixed(2), c.p.z.toFixed(2), 'feet', fl.x.toFixed(2), fl.z.toFixed(2), fr.x.toFixed(2), fr.z.toFixed(2), 'w', L.w.toFixed(2), Rr.w.toFixed(2), 'ld', (L.loadS/W).toFixed(2), (Rr.loadS/W).toFixed(2), 'c', +L.contact, +Rr.contact, 'knee', kang(L).toFixed(2), kang(Rr).toFixed(2), 'Fy', (h.debug.F?.y/W||0).toFixed(2), 'Fh', (h.debug.F?.x||0).toFixed(0),(h.debug.F?.z||0).toFixed(0)); } }
