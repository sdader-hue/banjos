import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const dist of [0.6, 0.95, 1.15]) for (let seed=1; seed<=3; seed++) {
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
  b.input.aimYaw = Math.PI;
  for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
  const d0 = a.foe?.dist; let minF = 9, type, hit=0, ph=[];
  for (let i = 0; i < 60; i++) { a.input.kick = i < 3; sim.tick(); if (a.kick) { type = a.kick.type; const f = a.kick.leg.foot.rb.translation(), bt = b.parts.trunk.rb.translation(); if (a.kick.phase==='strike') minF = Math.min(minF, Math.hypot(f.x-bt.x, f.z-bt.z)); } for (const e of sim.events) if (e.kick) hit++; sim.events.length=0; }
  console.log(dist, seed, 'foeDist', d0?.toFixed(2), type, 'minFoot-trunk', minF.toFixed(2), 'hit', hit, 'state', a.state, 'energy', a.energy|0);
}
