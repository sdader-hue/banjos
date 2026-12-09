import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const dist = +(process.argv[2] || 0.95), seed = +(process.argv[3] || 1);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: seed + 7 });
a.drunkExtra = 0.3 - CFG.drunk; b.input.aimYaw = Math.PI;
for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
for (let i = 0; i < 50; i++) { a.input.kick = i < 3; sim.tick(); const K = a.kick; const hit = sim.events.some((e) => e.type === 'slap' && e.kick); sim.events.length = 0;
  const f = K ? K.leg.foot.rb.translation() : null, bt = b.parts.trunk.rb.translation(), bc = b.parts.chest.rb.translation(), at = a.parts.trunk.rb.translation();
  if (K || hit) console.log(i, K?.type, K?.phase, K?.u?.toFixed(2), 'foeD', K?.foeD?.toFixed(2), 'gap', (bt.z - at.z).toFixed(2), f ? 'foot z ' + f.z.toFixed(2) + ' y ' + f.y.toFixed(2) + ' →tronc ' + Math.hypot(f.x - bt.x, f.y - bt.y, f.z - bt.z).toFixed(2) : '', hit ? 'TOUCHE' : ''); }
