import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = +(process.argv[2]??0);
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
let cnt=0, tot=0;
for (let i = 0; i < 600; i++) { sim.tick();
  const w = h.parts.thighL.rb.angvel(); const wl = M.qrot(M.qconj(h.parts.thighL.rb.rotation()), w); const m=Math.hypot(w.x,w.y,w.z); tot++; if (m>20) cnt++;
  if (i%60===0) console.log((i/60).toFixed(0), 'thighL w local', wl.x.toFixed(1), wl.y.toFixed(1), wl.z.toFixed(1)); }
console.log('frames |w|>20:', cnt, '/', tot);
