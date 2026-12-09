import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY } from '../shared/sim/arenas.js';
await R.init();
const sim = new Sim(R, { arena: 'bowling' }); sim.world.step();
let o = '';
for (let z = 24; z < 29; z += 0.1) { const hit = sim.world.castRay(new R.Ray({ x: 0.3, y: 20, z }, { x: 0, y: -1, z: 0 }), 40, true); o += `${z.toFixed(1)}:${bowlY(0.3, z).toFixed(2)}/${hit ? (20 - hit.timeOfImpact).toFixed(2) : 'MISS'} `; }
console.log(o);
