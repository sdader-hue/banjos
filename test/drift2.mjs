import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG, JOINTS } from '../shared/sim/config.js';
await R.init(); CFG.drunk = 0;
const [jt, val] = (process.argv[2]||'none=0').split('='); if (JOINTS[jt]) JOINTS[jt].max = +val; else if (jt in CFG) CFG[jt] = +val;
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
for (let i = 0; i < 480; i++) sim.tick();
const p=h.parts.pelvis.rb.translation(); console.log(process.argv[2], 'drift z', p.z.toFixed(2), 'x', p.x.toFixed(2), 'falls', h.falls, 'h', h.debug.h.toFixed(2));
