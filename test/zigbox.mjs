// Témoin : zigzag au sprint sur sol plat (ville)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }), hs = [];
for (let k = 0; k < 4; k++) { const h = sim.addHuman({ position: { x: -20, y: 0.02, z: 10 + k * 2.5 }, heading: Math.PI / 2, color: 0x884422, seed: 7 + k }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0; hs.push(h); }
let n = 0; const prev = hs.map(() => 'debout');
for (let i = 0; i < 60 * 60; i++) { hs.forEach((h, k) => { const t = h.parts.trunk.rb.translation(); const gz = Math.sin(sim.time * 1.3 + k) * 1.6 + (10 + k * 2.5 - t.z) * 0.5, l = Math.hypot(1, gz); h.input.x = 1 / l; h.input.z = gz / l; h.input.sprint = true; h.energy = 100; if (t.x > 90) { h.heading = Math.PI / 2; h.respawn({ x: -20, y: 0.02, z: 10 + k * 2.5 }); } });
  sim.tick(1 / 60); hs.forEach((h, k) => { if (h.state === 'au sol' && prev[k] !== 'au sol') n++; prev[k] = h.state; }); }
console.log('zigzag sol plat :', n, 'chutes en 60 s × 4');
