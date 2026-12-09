// Joute en tournoi : N joueurs IA, duels successifs (2 par 2). Vérifie l'enchaînement, la durée, les scores.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const n of (process.argv[2] || '2,5,8').split(',').map(Number)) {
  let s = 7 + n; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = Array.from({ length: n }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.joute }); const round = createRound(sim, R, { mode: 'joute', players, rng });
  const log = [];
  while (!round.over && round.t < 400) {
    for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'jouteDuelEnd') log.push(`duel→${e.winner ?? 'nul'}@${round.t.toFixed(0)}`); } sim.events.length = 0;
  }
  console.log(n, 'joueurs :', round.joute.pairs.length, 'duels,', round.t.toFixed(0), 's,', log.join(' '), '|', round.joute.msg, '|', round.players.map((r) => `${r.h.index}:${r.score}`).join(' '));
}
