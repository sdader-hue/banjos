import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY } from '../shared/sim/arenas.js';
await R.init();
const sim = new Sim(R, { arena: 'bowling' }); sim.world.step();
let miss = 0, tot = 0, bad = [];
for (let x = -3; x <= 3; x += 0.37) for (let z = 0; z < 38; z += 0.53) { tot++;
  for (const h0 of [0.16, 1.0]) { const hit = sim.world.castRay(new R.Ray({ x, y: bowlY(x, z) + h0, z }, { x: 0, y: -1, z: 0 }), 0.6 + h0, true);
    if (!hit) { miss++; if (bad.length < 30) bad.push(["miss", x.toFixed(2), z.toFixed(2), h0]); } else if (Math.abs(hit.timeOfImpact - h0) > 0.06 && Math.abs(x) < 2.5) { if (bad.length < 30) bad.push(['err', x.toFixed(2), z.toFixed(2), h0, hit.timeOfImpact.toFixed(3)]); } } }
console.log('rayons ratés', miss, '/', tot * 2, JSON.stringify(bad));
