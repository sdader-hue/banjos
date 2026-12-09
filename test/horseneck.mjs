import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createHorse, stepHorse } from '../shared/sim/horse.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R, { arena: 'joute' }), H = createHorse(sim, { x: 0, y: 0, z: 0 }, 0);
sim.substepHooks.push((dt) => stepHorse(H, sim, dt));
const ang = (o) => { const u = M.qrot(o.rb.rotation(), { x: 0, y: 1, z: 0 }); return (Math.atan2(u.z, u.y) * 57.3).toFixed(0); };
for (let k = 0; k <= 180; k++) { sim.tick(1 / 60); if (k % 60 === 0) console.log(k / 60, 's encolure', ang(H.parts.encolure), '° tête', ang(H.parts.tete), '° (attendu', (0.85 * 57.3).toFixed(0), (2.1 * 57.3).toFixed(0), ')'); }
