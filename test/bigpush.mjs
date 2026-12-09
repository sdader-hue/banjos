import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const dr of [0, 0.6, 1]) for (const imp of [CFG.pushSmall, CFG.pushBig]) { CFG.drunk = dr; let f = 0;
  for (let k = 0; k < 8; k++) { const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, seed: k + 3 }); for (let i = 0; i < 90; i++) sim.tick();
    const a = k * 0.785; h.push({ x: Math.cos(a) * imp, y: 0, z: Math.sin(a) * imp }); for (let i = 0; i < 150; i++) sim.tick(); if (h.falls) f++; }
  console.log('ivresse', dr, 'impulsion', imp, 'chutes', f + '/8'); }
