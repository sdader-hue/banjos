// passage immédiat aux résultats : la manche est conclue sans être jouée, les IA tirées selon la difficulté
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, resolveSkipped, roundRanking, ARENA_OF } from '../shared/game/modes.js';
import { Series } from '../shared/game/series.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = 9; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
for (const diff of ['facile', 'coriace']) for (const mode of ['dm', 'koth', 'pigeon', 'chairs', 'quilles', 'parkour', 'mine']) {
  const players = [{ id: 'moi', bot: false, outfit: randomOutfit(rng, 'Moi') }, ...Array.from({ length: 7 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }))];
  const S = new Series(players, diff, [mode, 'dm', 'koth']);
  const sim = new Sim(R, { arena: ARENA_OF[mode] }); const round = createRound(sim, R, { mode, players, difficulty: diff, rng });
  for (let i = 0; i < 60 * 3; i++) { for (const r of round.players) if (r.bot) modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(); tickRound(round, sim, 1 / 60, rng); }
  const me = round.players[0]; if (mode === 'dm') me.h.ko = true, me.outT = round.t;
  const t0 = performance.now(); resolveSkipped(round, rng); S.finishTurn(round); const ms = performance.now() - t0;
  const L = S.results[0]?.list; console.log(diff, mode, `${ms.toFixed(1)} ms`, L ? L.map((r) => `${r.rank}.${r.name.split(' ')[0]}:${r.points}$`).join(' ') : 'tour 1 : ' + roundRanking(round).map((r) => `${r.rank}.${r.name.split(' ')[0]}:${Math.round(r.score)}`).join(' ') + ' · ' + round.winner);
}
