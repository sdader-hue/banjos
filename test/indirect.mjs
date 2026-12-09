// Spectateur percuté par un corps projeté : il devient combattant et vise celui qui a frappé
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
await R.init();
let ok = 0, n = 6;
for (let s = 0; s < n; s++) {
  const sim = new Sim(R);
  const atk = sim.addHuman({ position: { x: 0, y: 0, z: -2.6 }, seed: 1 + s }); atk.role = 'player';
  const vic = sim.addHuman({ position: { x: 0, y: 0, z: -1.9 }, seed: 2 + s }); vic.role = 'fighter';
  const spec = sim.addHuman({ position: { x: 0.05, y: 0, z: -0.9 }, seed: 3 + s }); spec.role = 'spectator';
  for (let i = 0; i < 150; i++) sim.tick();
  vic.receiveHit('chest', { x: 0, y: 30, z: 330 }, vic.parts.chest.rb.translation(), 5, 0.9); vic.lastHitBy = atk; vic.lastHitT = sim.time;
  for (let i = 0; i < 420; i++) { npcThink(spec, sim, 1 / 60, Math.random, atk); sim.tick(); }
  const good = spec.role === 'fighter' && spec.bot?.target === atk; ok += good ? 1 : 0;
  console.log(`essai ${s}: rôle ${spec.role} · vise ${spec.bot?.target === atk ? "l'agresseur" : spec.bot?.target === vic ? 'le projeté' : '-'}`);
}
console.log(`spectateur percuté par un corps projeté → combattant contre l'agresseur : ${ok}/${n}`);
