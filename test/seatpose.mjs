import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink, populateSaloon, banjoFrame } from '../shared/sim/bot.js';
import * as M from '../shared/sim/math.js';
await R.init();
const BF = banjoFrame();
for (const [dir, el] of [[{ x: -0.5, y: -0.3, z: 0.81 }, 2.2], [{ x: -0.4, y: -0.1, z: 0.9 }, 2.2], [{ x: -0.3, y: 0, z: 0.95 }, 1.9], [{ x: -0.6, y: 0.1, z: 0.8 }, 2.3], [{ x: -0.2, y: -0.2, z: 0.96 }, 1.6], [{ x: -0.7, y: -0.3, z: 0.65 }, 2.4]]) {
  const sim = new Sim(R); const npcs = populateSaloon(sim, R, Math.random, { spectators: 0, seated: 0, fighters: 0 }); const h = npcs.find((x) => x.isMusician);
  for (let i = 0; i < 240; i++) { sim.musicT = 10 + i / 60; for (const x of npcs) npcThink(x, sim, 1 / 60, Math.random); h.input.armPose.R = { dir, el, g: 3.2 }; sim.tick(); }
  const c = h.parts.chest.rb, r = M.vsub(M.qrot(M.qconj(c.rotation()), M.vsub(sim.handPos(h.arms.find((a) => a.side === 'R')), c.translation())), BF.O);
  console.log(JSON.stringify(dir), el, 'D / caisse', [r.x, r.y, r.z].map((v) => v.toFixed(2)).join(','), 'dist', M.vlen(r).toFixed(2));
}
