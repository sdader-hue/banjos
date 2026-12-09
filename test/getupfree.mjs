// Se relever ne coûte pas d'énergie, même à 0
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
let ok = 0, n = 6;
for (let s = 0; s < n; s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 3 + s });
  for (let i = 0; i < 30; i++) sim.tick();
  h.receiveHit('chest', { x: 0, y: 20, z: -300 }, h.parts.chest.rb.translation(), 5, 0.9);
  for (let i = 0; i < 30; i++) sim.tick();
  h.energy = 0; const e0 = h.energy; let up = false;
  for (let i = 0; i < 12 * 60; i++) { sim.tick(); if (h.state === 'debout' && i > 60) { up = true; break; } }
  console.log(`essai ${s}: relevé ${up} · énergie avant ${e0} · après ${h.energy.toFixed(1)}`); ok += up ? 1 : 0;
}
console.log(`relevé sans énergie : ${ok}/${n}`);
