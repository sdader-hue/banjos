// Les trois nouveaux mini-jeux joués de bout en bout par des IA : déroulement, vainqueur, durée, incidents.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, roundRanking, ARENA_OF } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const modes = (process.argv[2] || 'chairs,quilles,parkour').split(','), N = +(process.argv[3] || 6), runs = +(process.argv[4] || 1);
for (const mode of modes) for (let k = 0; k < runs; k++) for (const turn of mode === 'quilles' ? [0, 1] : [0]) {
  const sim = new Sim(R, { arena: ARENA_OF[mode] }), players = Array.from({ length: N }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'IA' + i) }));
  const round = createRound(sim, R, { mode, players, turn }); const TICK = 1 / 60; let ms = 0, n = 0, ev = {};
  const t0 = performance.now();
  while (!round.over && round.t < 900) {
    for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, Math.random); else npcThink(h, sim, TICK, Math.random, null); }
    const a = performance.now(); sim.tick(TICK); tickRound(round, sim, TICK); ms += performance.now() - a; n++;
    for (const e of sim.events) if (!e._t) { e._t = 1; ev[e.type] = (ev[e.type] || 0) + 1; } sim.events.length = 0;
  }
  const rk = roundRanking(round);
  console.log(`\n${mode}${mode === 'quilles' ? ' tour ' + (turn + 1) : ''} : fini=${round.over} à ${round.t.toFixed(1)} s · ${(ms / n).toFixed(1)} ms/pas · gagnant ${round.winner || rk[0].name} · humains ${sim.humans.length}`);
  console.log('  événements', JSON.stringify(Object.fromEntries(Object.entries(ev).filter(([k]) => !['shout', 'propAdd', 'impact', 'step'].includes(k)))));
  for (const r of rk) console.log(`  ${r.rank}. ${r.name} score ${(+r.score).toFixed(1)} ${JSON.stringify(r.stats, (k, v) => typeof v === 'number' ? Math.round(v * 10) / 10 : v)}`);
  if (round.log.length) console.log('  journal', round.log.slice(0, 14).map((l) => `${l.t.toFixed(1)}s ${l.type} ${l.who || ''}${l.why ? ' (' + l.why + ')' : ''}`).join(' | '));
}
