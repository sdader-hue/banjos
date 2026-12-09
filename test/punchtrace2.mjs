import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 1 });
for (let i = 0; i < 60; i++) { a.input.aimYaw = 0; sim.tick(); }
let vmax = 0;
for (let i = 0; i < 100; i++) { a.input.attack = i < +(process.env.H||60); sim.tick(); const arm = a.punchArm || a.arms[1]; const hp = sim.handPos(arm), v = arm.hand.rb.linvel(), sh = a.jointWorld(arm.shoulder);
  if (arm.phase === 'strike' || (i % 10 === 0)) console.log(i, arm.side, arm.phase, arm.t.toFixed(3), 'main rel épaule', (hp.x - sh.x).toFixed(2), (hp.y - sh.y).toFixed(2), (hp.z - sh.z).toFixed(2), '|v|', Math.hypot(v.x, v.y, v.z).toFixed(1), 'twist', (a.twist||0).toFixed(2), 'wy bassin', a.parts.trunk.rb.angvel().y.toFixed(1), 'buste', a.parts.chest.rb.angvel().y.toFixed(1)); }
