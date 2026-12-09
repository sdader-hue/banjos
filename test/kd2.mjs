import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 1 }), b = sim.addHuman({ position: { x: 0, y: 0, z: 0.95 }, heading: Math.PI, seed: 8 });
b.input.aimYaw = Math.PI;
for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
for (let i = 0; i < 45; i++) { a.input.kick = i < 3; a.input.aimYaw = 0; sim.tick();
  const K = a.kick, at = a.parts.trunk.rb.translation(), bt = b.parts.trunk.rb.translation();
  if (K) { const f = K.leg.foot.rb.translation(), hp = K.leg.thigh.rb.translation(); console.log(i, K.phase, K.u.toFixed(2), 'A', at.z.toFixed(2), 'foot z', f.z.toFixed(2), 'y', f.y.toFixed(2), 'B', bt.z.toFixed(2), bt.y.toFixed(2)); } }
