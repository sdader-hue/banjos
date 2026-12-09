import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const T = [{ x: 0.3, y: 0.0, z: 0.45 }, { x: 0.4, y: 0.05, z: 0.42 }, { x: 0.2, y: -0.1, z: 0.35 }, { x: -0.12, y: -0.18, z: 0.28 }, { x: 0.0, y: 0.1, z: 0.4 }];
for (const side of ['L', 'R']) for (const at of T) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.5;
  for (let i = 0; i < 200; i++) { h.input.armPose = { [side]: { at } }; h.input.upright = 1; sim.tick(); }
  const arm = h.arms.find((a) => a.side === side), c = h.parts.chest.rb, tw = M.vadd(c.translation(), M.qrot(c.rotation(), at)), hp = sim.handPos(arm);
  const loc = M.qrot(M.qconj(c.rotation()), M.vsub(hp, c.translation()));
  console.log(side, JSON.stringify(at), 'erreur', Math.hypot(hp.x - tw.x, hp.y - tw.y, hp.z - tw.z).toFixed(2), 'main (buste)', loc.x.toFixed(2), loc.y.toFixed(2), loc.z.toFixed(2));
}
