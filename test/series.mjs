// Série complète sans affichage : 6 IA, les trois modes ; vérifie que chaque manche se termine et produit un classement
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, roundRanking, modeBotThink, ORDER, MODES } from '../shared/game/modes.js';
import { randomOutfit, BOT_NAMES } from '../shared/game/outfit.js';
await R.init();
let seed = 11; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const N = +(process.env.N || 6), only = process.env.MODE;
const players = Array.from({ length: N }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, BOT_NAMES[i]) }));
for (const mode of only ? [only] : ORDER) {
  const turns = mode === 'pigeon' ? 2 : 1;
  for (let turn = 0; turn < turns; turn++) {
    const sim = new Sim(R); const round = createRound(sim, R, { mode, players, difficulty: 'normal', turn, rng });
    const t0 = performance.now(); let ticks = 0;
    while (!round.over && ticks < 60 * 200) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); for (const h of round.crowd) npcThink(h, sim, 1 / 60, rng); sim.tick(); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0; ticks++; }
    const rk = roundRanking(round);
    console.log(`\n${MODES[mode].name}${mode === 'pigeon' ? ' (tour ' + (turn + 1) + ', tireurs ' + round.players.filter((r) => round.shooters.has(r.i)).map((r) => r.name).join('+') + ')' : ''} : ${round.over ? 'terminée' : 'PAS terminée'} en ${round.t.toFixed(0)} s (${((performance.now() - t0) / ticks).toFixed(1)} ms/tick, ${sim.humans.length} persos)${round.winner ? ' · gagnant : ' + round.winner : ''}`);
    for (const r of rk) console.log(`  ${r.rank}. ${r.name.padEnd(20)} score ${r.score.toFixed(1).padStart(5)} · ${JSON.stringify(Object.fromEntries(Object.entries(r.stats).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(1) : v])))}`);
    if (mode === 'koth') console.log('  zones :', round.zones.map((z) => `${z.name} → ${z.owner ? round.players.find((r) => r.pid === z.owner).name : '-'}`).join(' · '));
  }
}
