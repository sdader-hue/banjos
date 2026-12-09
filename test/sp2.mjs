import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }), a = sim.addHuman({ position: { x: 20, y: 0, z: 5 }, heading: 0, seed: 3 }), b = sim.addHuman({ position: { x: 20, y: 0, z: 11 }, heading: Math.PI, seed: 4 });
a.role = 'player'; b.role = 'fighter';
for (let i = 0; i < 150; i++) { const p = a.parts.trunk.rb.translation(), q = b.parts.trunk.rb.translation(), d = Math.hypot(q.x - p.x, q.z - p.z);
  a.input.x = (q.x - p.x) / d; a.input.z = (q.z - p.z) / d; a.input.sprint = true; a.input.aimYaw = Math.atan2(q.x - p.x, q.z - p.z); a.input.attack = d < 1.7; a.energy = 100;
  sim.tick(1 / 60); if (i % 6 === 0) console.log(i, d.toFixed(2), a.state, 'sprintK', (a.sprintK||0).toFixed(2), 'v', Math.hypot(a.parts.trunk.rb.linvel().x, a.parts.trunk.rb.linvel().z).toFixed(1), 'shove', a.shove?.phase || '-', a.arms.map(x=>x.phase).join(','), sim.events.filter(e=>e.J).map(e=>e.type+Math.round(e.J)).join(' ')); sim.events.length = 0; }
