import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }); const a = sim.addHuman({ position: { x: 20, y: 0, z: 6 }, heading: 0, seed: 3 }); a.role = 'player'; a.aimAssist = false; a.drunkExtra = 0;
for (let i = 0; i < 30; i++) sim.tick();
const o = sim.addBody({ kind: 'caisse', pos: { x: 20, y: 0.25, z: 6.7 }, mass: 10, cols: [{ shape: 'box', size: [0.28, 0.24, 0.28], color: 0xa07840 }] });
for (let i = 0; i < 90 && !a.carry; i++) { a.input.grab = i < 60; sim.tick(); }
a.input.grab = false; for (let i = 0; i < 90; i++) sim.tick();
const hold = Math.round(0.3 * CFG.throw2ChargeTime * 60) + 2; let relI = -1, pre;
for (let i = 0; i < 200; i++) { a.input.aimYaw = 0; a.input.aimPitch = 0; a.input.attack = i < hold; a.energy = 100;
  const pr = a.previewThrow(); if (pr) pre = pr;
  sim.tick(); let ev = sim.events.some((e) => e.type === 'throw'); sim.events.length = 0;
  if (ev) { relI = i; console.log('prev from', JSON.stringify(pre.from), 'vel', JSON.stringify(pre.vel), 'damp', o.rb.linearDamping(), 'grav', o.rb.gravityScale?.()); }
  if (relI >= 0 && i - relI < 40 && (i - relI) % 4 === 0) { const p = o.rb.translation(), v = o.rb.linvel(); console.log(i - relI, 'p', p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), 'v', v.x.toFixed(2), v.y.toFixed(2), v.z.toFixed(2), 'damp', o.rb.linearDamping().toFixed(2), 'gs', o.rb.gravityScale().toFixed(2)); }
}
