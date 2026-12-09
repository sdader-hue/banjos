// Un combattant au rez-de-chaussée doit rejoindre sa cible au balcon (et inversement)
import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR, levelOf } from '../shared/sim/world.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
let seed = 3; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const starts = [[2, 0], [-4, 2], [4, -4], [-2, -3], [0, 3]];
let okUp = 0, okDown = 0, tUp = 0, tDown = 0, falls = 0;
for (const [sx, sz] of starts) {
  const sim = new Sim(R);
  const tgt = sim.addHuman({ position: { x: 3, y: FLOOR.h, z: 6.3 }, heading: Math.PI }); tgt.role = 'player';
  const b = sim.addHuman({ position: { x: sx, y: 0, z: sz }, heading: 0, seed: 4 }); b.role = 'fighter';
  let t = 0, up = false;
  for (; t < 30 * 60; t++) { botThink(b, tgt, 1 / 60, rng, sim); sim.tick(); const p = b.parts.trunk.rb.translation(), q = tgt.parts.trunk.rb.translation(); if (levelOf(p) === 1 && Math.hypot(p.x - q.x, p.z - q.z) < 1.4) { up = true; break; } }
  okUp += up ? 1 : 0; tUp += t / 60; falls += b.falls;
  // redescendre : la cible se téléporte en bas
  tgt.respawn({ x: 2, y: 0, z: -2 }); let down = false, td = 0;
  for (; up && td < 30 * 60; td++) { botThink(b, tgt, 1 / 60, rng, sim); sim.tick(); const p = b.parts.trunk.rb.translation(), q = tgt.parts.trunk.rb.translation(); if (levelOf(p) === 0 && Math.hypot(p.x - q.x, p.z - q.z) < 1.4) { down = true; break; } }
  okDown += down ? 1 : 0; tDown += td / 60;
  console.log(`départ (${sx},${sz}) : monté ${up} en ${(t / 60).toFixed(1)} s · redescendu ${down} en ${(td / 60).toFixed(1)} s · chutes ${b.falls} · fin ${JSON.stringify(b.parts.trunk.rb.translation())}`);
}
console.log(`monter rejoindre la cible ${okUp}/${starts.length} (${(tUp / starts.length).toFixed(1)} s) · redescendre ${okDown}/${okUp} (${(tDown / Math.max(1, okUp)).toFixed(1)} s) · chutes ${falls}`);
