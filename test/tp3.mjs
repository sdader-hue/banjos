import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }); const a = sim.addHuman({ position: { x: 20, y: 0, z: 6 }, heading: Math.PI / 2, seed: 3 }); a.role = 'player'; a.aimAssist = false; a.drunkExtra = 0;
for (let i = 0; i < 30; i++) sim.tick();
const o = sim.addBody({ kind: 'bouteille', pos: { x: 20.45, y: 0.9, z: 5.85 }, mass: 0.6, cols: [{ shape: 'cyl', size: [0.11, 0.04], off: [0, 0.11, 0], color: 0x6b4a1e }] });
o.rb.setBodyType(R.RigidBodyType.Fixed, true);
for (let i = 0; i < 90 && !a.arms.some((x) => x.hold); i++) { a.input.grab = i % 10 < 3; sim.tick(); }
o.rb.setBodyType(R.RigidBodyType.Dynamic, true); a.input.grab = false; for (let i = 0; i < 90; i++) sim.tick();
const key = a.arms[1].hold ? 'slapR' : 'slapL'; const hold = Math.round(CFG.slapChargeTime * 60) + 2; let relI = -1, ref;
for (let i = 0; i < 300; i++) { a.input.aimYaw = Math.PI / 2; a.input.aimPitch = 0.8; a.input[key] = i < hold; a.energy = 100;
  sim.tick(); const ev = sim.events.some((e) => e.type === 'throw'); sim.events.length = 0;
  if (ev) { relI = i; ref = { p: { ...o.rb.translation() }, v: { ...o.rb.linvel() } }; { const pr = 0; } console.log('damp', o.rb.linearDamping(), 'gs', o.rb.gravityScale(), 'mass', o.rb.mass()); }
  if (relI >= 0) { const k = i - relI; if (k % 6 === 0 || k > 60) { const p = o.rb.translation(), v = o.rb.linvel(); console.log(k, 'x', p.x.toFixed(2), 'z', p.z.toFixed(2), 'y', p.y.toFixed(2), 'vz', v.z.toFixed(2), 'vy', v.y.toFixed(2)); } if (k > 110) break; } }
