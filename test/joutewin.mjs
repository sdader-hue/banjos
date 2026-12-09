// Fenêtre de timing : taux de coups au but selon le moment du lâcher (temps avant croisement)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const leads = (process.argv[2] || '0.05,0.15,0.25,0.35,0.5').split(',').map(Number);
for (const lead of leads) {
  let hits = 0, swings = 0;
  for (const seed0 of [1, 2]) {
    let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const players = Array.from({ length: 2 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
    const sim = new Sim(R, { arena: ARENA_OF.joute }); const round = createRound(sim, R, { mode: 'joute', players, rng });
    while (!round.over && round.t < 120) {
      for (const r of round.players) { modeBotThink(r.h, sim, round, 1 / 60, rng); if (r.h.bot) r.h.bot.lead = lead; }
      sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
      for (const e of sim.events) { if (e.type === 'pickSwing') swings++; if (e.type === 'jouteHit') hits++; } sim.events.length = 0;
    }
  }
  console.log('lâcher à', lead, 's du croisement :', hits, '/', swings);
}
