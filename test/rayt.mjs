import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { bowlY } from '../shared/sim/arenas.js';
import { GROUP, groups } from '../shared/sim/config.js';
await R.init();
const sim = new Sim(R, { arena: 'bowling' }); sim.tick();
for (const [x, z] of [[0, 8], [0.13, 8.27], [-1.2, 20.5], [1.7, 33.3]]) { const y0 = bowlY(x, z);
  for (const [nm, g] of [['STATIC/STATIC', groups(GROUP.STATIC, GROUP.STATIC)], ['tout', undefined]]) { const h = sim.world.castRayAndGetNormal(new R.Ray({ x, y: y0 + 0.5, z }, { x: 0, y: -1, z: 0 }), 3, true, undefined, g);
    console.log(x, z, 'sol', y0.toFixed(3), nm, h ? (y0 + 0.5 - h.timeOfImpact).toFixed(3) + ' n.y ' + h.normal.y.toFixed(2) + ' ' + h.collider.shape.type : 'rien'); } }
