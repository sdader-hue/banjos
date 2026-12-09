import R from '@dimforge/rapier3d-compat';
import { Sim } from '/home/claude/dogfall/shared/sim/world.js';
import { CFG } from '/home/claude/dogfall/shared/sim/config.js';
await R.init();
const sim = new Sim(R);
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 1 });
const b = sim.addHuman({ position: { x: 0, y: 0, z: 1.0 }, heading: Math.PI, seed: 8 });
for (let i = 0; i < 60; i++) sim.tick();
const arm = a.arms[0];
console.log('tête cible y', b.parts.head.rb.translation().y.toFixed(2), 'épaule y', a.jointWorld(arm.shoulder).y.toFixed(2));
for (let i = 0; i < 120; i++) { a.input.slapL = i < 60; sim.tick();
  if (arm.phase === 'strike' || (arm.phase==='charge' && i%10==0)) { const hp = arm.hand.rb.translation(), sp = a.jointWorld(arm.shoulder), v = arm.hand.rb.linvel();
    console.log(arm.phase, arm.t.toFixed(3), 'main rel épaule', (hp.x-sp.x).toFixed(2), (hp.y-sp.y).toFixed(2), (hp.z-sp.z).toFixed(2), 'v', v.x.toFixed(1), v.y.toFixed(1), v.z.toFixed(1)); } }
