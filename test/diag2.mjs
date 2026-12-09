import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init();
CFG.drunk = 0;
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const rel = (a,b)=>M.qlog(M.qmul(M.qconj(h.parts[a].rb.rotation()), h.parts[b].rb.rotation()));
for (let i = 0; i < 120; i++) {
  sim.tick();
  if (i % 10 === 0) { const k = rel('thighL','shinL'), e = rel('uarmL','farmL'), a = rel('shinL','footL'), hp=rel('pelvis','thighL');
    const kj = h.joints.find(j=>j.name==='shinL'); const tk = M.qlog(kj.target);
    console.log((i/60).toFixed(2), 'knee', k.x.toFixed(2), 'tgt', tk.x.toFixed(2), '| elbow', e.x.toFixed(2), '| ankle', a.x.toFixed(2), a.y.toFixed(2), a.z.toFixed(2), '| hip', hp.x.toFixed(2), hp.z.toFixed(2)); }
}
