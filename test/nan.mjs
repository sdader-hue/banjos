import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = 0;
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
// instrument applyJoint
const orig = h.applyJoint.bind(h);
h.applyJoint = (j, tq, dt) => { if (!isFinite(tq.x+tq.y+tq.z)) { console.log('NaN torque at', j.name, h.t.toFixed(3), JSON.stringify(h.legs.map(l=>l.swing))); process.exit(); } orig(j,tq,dt); };
const os = h.stepTarget.bind(h); h.stepTarget = (...a) => { const r = os(...a); if (!isFinite(r.x)) { console.log('args', JSON.stringify(a.slice(1,6))); process.exit(); } return r; };
for (let i=0;i<400;i++) sim.tick();
console.log('no nan');
