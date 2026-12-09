import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const cases = [[{ x: 0, y: 0, z: 1 }, 0], [{ x: 0, y: 0, z: 1 }, 1.5], [{ x: 0, y: -1, z: 0 }, 0], [{ x: 0, y: -1, z: 0 }, 1.5], [{ x: 1, y: 0, z: 0 }, 0], [{ x: 1, y: 0, z: 0 }, 1.5], [{ x: 0, y: -0.7, z: 0.7 }, 1.0]];
for (const side of ['L', 'R']) for (const [dir, el] of cases) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.5;
  for (let i = 0; i < 150; i++) { h.input.armPose = { [side]: { dir, el, g: 3 } }; h.input.upright = 1; sim.tick(); }
  const arm = h.arms.find((a) => a.side === side), c = h.parts.chest.rb, hp = sim.handPos(arm), sh = h.jointWorld(arm.shoulder), el2 = h.jointWorld(arm.elbow);
  const L = (p) => { const v = M.qrot(M.qconj(c.rotation()), M.vsub(p, c.translation())); return `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`; };
  console.log(side, JSON.stringify(dir), 'el', el, 'épaule', L(sh), 'coude', L(el2), 'main', L(hp));
}
