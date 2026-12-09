// Ivresse extrême : vomissements (perte de contrôle), et bonus de force selon l'ivresse
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const D of [0.5, 0.9, 1.1, 1.3]) {
  CFG.drunk = D; let vom = 0, down = 0; const n = 4;
  for (let s = 0; s < n; s++) {
    const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 3 + s });
    for (let i = 0; i < 60 * 60; i++) { sim.tick(); }
    vom += sim.events.filter((e) => e.type === 'vomit').length; down += h.falls;
  }
  const h = new Sim(R).addHuman({ position: { x: 0, y: 0, z: 0 } });
  console.log(`ivresse ${D} (${['sobre', 'légère', 'avancée', 'extrême'][h.drunkPhase()]}) : force des coups x${h.drunkPower().toFixed(2)} · vomissements ${(vom / n).toFixed(1)}/min · chutes immobile ${(down / n).toFixed(1)}/min`);
}
