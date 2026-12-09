// Vomi : le verre de trop déclenche le vomissement ; la flaque fait glisser ceux qui marchent dessus
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
let vom = 0, slips = 0, falls = 0, n = 6, falls0 = 0;
for (let s = 0; s < n; s++) {
  const sim = new Sim(R); const a = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 3 + s, heading: 0 });
  const b = sim.addHuman({ position: { x: 0, y: 0, z: -4.5 }, seed: 9 + s, heading: 0 });
  for (let i = 0; i < 60; i++) sim.tick();
  a.drunkExtra = CFG.vomitAt - CFG.drunk + 0.01; a.vomitPending = 0.2;   // il vient de dépasser le seuil
  for (let i = 0; i < 4 * 60; i++) sim.tick();
  if (sim.events.some((e) => e.type === 'vomit')) vom++;
  const p = sim.puddles?.[0];
  // b traverse la flaque
  a.respawn({ x: 3, y: 0, z: 2 }); const f0 = b.falls; let sl = 0;
  for (let i = 0; i < 5 * 60; i++) { b.input.z = 1; b.input.x = p ? (p.x - b.parts.trunk.rb.translation().x) * 0.5 : 0; sim.tick(); if (b.slipped && b.slipped !== b._s) { b._s = b.slipped; sl++; } }
  slips += sl; falls += b.falls - f0;
  console.log(`essai ${s}: vomi ${sim.events.some((e) => e.type === 'vomit')} · flaque r=${p ? p.r.toFixed(2) : '-'} m · glissades ${sl} · chutes ${b.falls - f0}`);
}
// témoin : même marche sans flaque
for (let s = 0; s < n; s++) { const sim = new Sim(R); const b = sim.addHuman({ position: { x: 0, y: 0, z: -4.5 }, seed: 9 + s }); for (let i = 0; i < 60; i++) sim.tick(); for (let i = 0; i < 5 * 60; i++) { b.input.z = 1; sim.tick(); } falls0 += b.falls; }
console.log(`vomissement au seuil ${vom}/${n} · glissades ${(slips / n).toFixed(1)} par traversée · chutes sur la flaque ${falls}/${n} (sans flaque : ${falls0}/${n})`);
