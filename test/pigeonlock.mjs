// Tir au pigeon : les tireurs restent à l'étage, la rambarde ne casse pas, les objets passent au travers
import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const turn of [0, 1]) {
  let seed = 11 + turn; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const players = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
  const sim = new Sim(R); const round = createRound(sim, R, { mode: 'pigeon', players, turn, rng });
  const sh = round.players.filter((r) => round.shooters.has(r.i));
  let minY = 9, maxZout = 0, throws = 0, below = 0; const thrown = new Set();
  for (let i = 0; i < 60 * 45 && !round.over; i++) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); for (const h of round.crowd) npcThink(h, sim, 1 / 60, rng); sim.tick(); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) if (e.type === 'throw') throws++; sim.events.length = 0;
    // pousser les tireurs vers la rambarde (comme un joueur qui voudrait sauter en bas)
    if (i % 600 < 120) for (const r of sh) { r.h.input.move = { x: 0, z: -1 }; r.h.input.sprint = true; }
    for (const r of sh) { const t = r.h.parts.trunk.rb.translation(); minY = Math.min(minY, t.y); maxZout = Math.max(maxZout, FLOOR.z0 - t.z); }
    for (const o of sim.props) if (o.thrown && o.thrown.by && sh.some((r) => r.h === o.thrown.by)) { const p = o.rb.translation(); if (p.z < FLOOR.z0 - 0.5 && p.y < 2) thrown.add(o); }
  }
  console.log('tour', turn, 'tireurs', sh.length, 'y mini tronc tireur', minY.toFixed(2), '(étage', FLOOR.h, ') dépassement côté salle', maxZout.toFixed(2), 'm · lancers', throws, '· objets arrivés en bas', thrown.size, '· rambardes cassées', sim.rails.filter((o) => o.broken).length, '/', sim.rails.length);
}
