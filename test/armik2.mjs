import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const at = { x: 0.3, y: 0.0, z: 0.45 };
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.5;
for (let i = 0; i < 100; i++) sim.tick();
const arm = h.arms.find((a) => a.side === 'L'), c = h.parts.chest.rb;
const tw = M.vadd(c.translation(), M.qrot(c.rotation(), at)); const ik = h.armIK(arm, tw, c.rotation());
console.log('ik', JSON.stringify(ik), 'a', arm.lenU, 'b', arm.lenF);
for (let i = 0; i < 150; i++) { h.input.armPose = { L: { dir: ik.dir, el: ik.el, g: 3 } }; h.input.upright = 1; sim.tick(); }
const hp = sim.handPos(arm); const v = M.qrot(M.qconj(c.rotation()), M.vsub(hp, c.translation())); console.log('main', v.x.toFixed(2), v.y.toFixed(2), v.z.toFixed(2), 'cible', JSON.stringify(at));
