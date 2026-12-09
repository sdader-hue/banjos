import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 } }); h.drunkExtra = -0.6; const c = h.parts.chest.rb;
const L = (arm) => { const v = M.qrot(M.qconj(c.rotation()), M.vsub(sim.handPos(arm), c.translation())); return `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`; };
for (const s of [0, 0.5, 1]) for (const r of [0, 1]) {
  const Ld = lerp({ x: 0.57, y: 0, z: 0.82 }, { x: 0.66, y: 0.4, z: 0.62 }, s), Le = 2.2 - 0.6 * s;
  const Rd = { x: -0.45, y: -0.6, z: 0.66 }, Re = 1.75 + 0.35 * r;
  for (let i = 0; i < 60; i++) { h.input.armPose = { L: { dir: Ld, el: Le, g: 2.8 }, R: { dir: Rd, el: Re, g: 3 } }; h.input.upright = 1; sim.tick(); }
  console.log('glisse', s, 'frappe', r, 'main G', L(h.arms.find((a) => a.side === 'L')), 'main D', L(h.arms.find((a) => a.side === 'R')));
}
