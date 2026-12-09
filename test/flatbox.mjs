// Témoin : même course, sur le sol plat (boîte) de la ville
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }), hs = [];
for (let k = 0; k < 4; k++) { const h = sim.addHuman({ position: { x: -20, y: 0.02, z: 8 + k * 1.3 }, heading: Math.PI / 2, color: 0x884422, seed: 7 + k }); h.noFight = true; h.drunkExtra = 0; h.sprintCost = 0; hs.push(h); }
let n = 0; const prev = hs.map(() => 'debout'), why = [];
for (let i = 0; i < 30 * 60; i++) { for (const h of hs) { const t = h.parts.trunk.rb.translation(); h.input.x = 1; h.input.z = 0; h.input.sprint = process.argv[2] !== 'walk'; h.energy = 100; if (t.x > 90) { h.heading = Math.PI / 2; h.respawn({ x: -20, y: 0.02, z: t.z }); } }
  sim.tick(1 / 60); hs.forEach((h, k) => { if (h.state === 'au sol' && prev[k] !== 'au sol') { n++; why.push(h.fallCause); } prev[k] = h.state; }); }
console.log('sol boîte :', n, 'chutes', why.join(' '));
