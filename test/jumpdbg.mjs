import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: -4, y: 0, z: -6 }, heading: 0, seed: 1 }); h.jumpCost = 5;
for (let i = 0; i < 150; i++) { h.input.z = 1; h.input.sprint = true; h.input.aimYaw = 0; h.input.jump = i >= 120 && i < 122; sim.tick(); if (i === 121) console.log("lastJumpT", h.lastJumpT, "airLock", h.airLockT);
  if (i >= 118 && i < 140) { const v = h.parts.trunk.rb.linvel(), p = h.parts.trunk.rb.translation(); console.log(i, h.state, 'vy', v.y.toFixed(2), 'y', p.y.toFixed(2), 'vz', v.z.toFixed(2), 'jT', h.jumpT.toFixed(2), 'E', h.energy | 0); } }
