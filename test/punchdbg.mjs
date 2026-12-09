import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const dist = +(process.env.D || 1.0), H = +(process.env.H || 30);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 1 }), b = sim.addHuman({ position: { x: 0, y: 0, z: dist }, heading: Math.PI, seed: 8 });
b.input.aimYaw = Math.PI; for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
for (let i = 0; i < 70; i++) { a.input.attack = i < H; sim.tick(); const arm = a.punchArm; if (!arm) continue;
  const hp = sim.handPos(arm), hd = b.parts.head.rb.translation(), sh = a.jointWorld(arm.shoulder), v = arm.hand.rb.linvel();
  if (arm.phase === 'strike') console.log(i, arm.phase, arm.t.toFixed(2), 'main-tête', (hp.x - hd.x).toFixed(2), (hp.y - hd.y).toFixed(2), (hp.z - hd.z).toFixed(2), 'éloignement main/épaule', Math.hypot(hp.x - sh.x, hp.y - sh.y, hp.z - sh.z).toFixed(2), '|v|', Math.hypot(v.x, v.y, v.z).toFixed(1), 'bassin z', a.parts.trunk.rb.translation().z.toFixed(2), 'hit', arm.hit, 'foe', a.foe?.dist.toFixed(2));
  for (const e of sim.events) if (e.type === 'slap') console.log('IMPACT', e.head, e.power.toFixed(2)); sim.events.length = 0; }
