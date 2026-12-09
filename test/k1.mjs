import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const want = +(process.argv[2] || 1);
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 1 }), b = sim.addHuman({ position: { x: 0, y: 0, z: 2 }, heading: Math.PI, seed: 8 });
let i0 = -1;
for (let i = 0; i < 400; i++) { const at = a.parts.trunk.rb.translation(), bt = b.parts.trunk.rb.translation(), gap = bt.z - at.z;
  a.input.aimYaw = 0; b.input.aimYaw = Math.PI; if (i0 < 0) { a.input.z = gap > want ? 0.5 : 0; if (i > 60 && gap <= want && Math.hypot(...Object.values(a.parts.trunk.rb.linvel())) < 0.3) i0 = i; }
  else { a.input.z = 0; a.input.kick = i - i0 < 3; }
  sim.tick(); for (const e of sim.events) if (e.type === 'slap') console.log('  COUP', e.kick, 'J', e.J.toFixed(0), 'puissance', e.power.toFixed(2), 'partie', sim.humans[e.to].list.find(()=>1) && e.head);
  sim.events.length = 0;
  if (i0 >= 0 && (i - i0) % 6 === 0) console.log('   t', i - i0, 'A z', at.z.toFixed(2), 'B z', bt.z.toFixed(2), 'B v', b.parts.trunk.rb.linvel().z.toFixed(2), 'vDes', b.vDes.z.toFixed(2), 'swing', b.legs.map((l) => l.swing ? 'S' : '-').join(''), 'pieds', b.legs.map((l) => l.foot.rb.translation().z.toFixed(2)).join('/'), 'ctrl', (b.ctrl || 0).toFixed(2), 'loss', (b.ctrlLoss || 0).toFixed(2));
  if (false) { const k = a.kick; const f = k ? k.leg.foot.rb.translation() : null; console.log(i - i0, 'gap', gap.toFixed(2), k ? `${k.type} ${k.phase} ${k.u.toFixed(2)} pied z+${(f.z - at.z).toFixed(2)} y${f.y.toFixed(2)}` : '-', 'A', a.state, 'B', b.state); }
  if (i0 >= 0 && i - i0 > 90) break; }
const at = a.parts.trunk.rb.translation(), bt = b.parts.trunk.rb.translation(); console.log('fin gap', (bt.z - at.z).toFixed(2), 'A', a.state, a.falls, 'B', b.state, b.falls, 'hp B', b.hp);
