// Train de la mine : une course de 8 IA (temps, éjections, dégâts, classement)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, roundRanking, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const seed0 = +(process.argv[2] || 1); let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: ARENA_OF.mine }), players = Array.from({ length: 8 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'mine', players, rng });
const t0 = Date.now(); let ev = {};
while (!round.over && round.t < 220) {
  for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
  sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) { if (e.type === 'eject') console.log('   éjection', round.players.find((r) => r.h.index === e.who).name, e.why, 's', e.s.toFixed(0), 't', round.t.toFixed(1)); } for (const e of sim.events) if (['eject', 'cartDamage', 'slap', 'finish', 'respawn'].includes(e.type)) ev[e.type] = (ev[e.type] || 0) + 1; sim.events.length = 0;
  if (Math.round(round.t * 60) % 600 === 0) console.log(round.t.toFixed(0) + ' s', round.players.map((r) => `${r.s.toFixed(0)}${r.h.seat ? '' : '*'}`).join(' '));
}
console.log('durée', round.t.toFixed(1), 's · calcul', ((Date.now() - t0) / 1000).toFixed(1), 's · événements', JSON.stringify(ev));
for (const r of roundRanking(round)) console.log(r.rank, r.name, JSON.stringify({ fin: r.stats.finished, t: r.stats.time, prog: +r.stats.prog.toFixed(2), baffes: r.stats.slaps, ejecte: r.stats.ejected, ejections: r.stats.ejects, roues: +r.stats.wheelDmg.toFixed(2), vmax: +r.stats.topSpeed.toFixed(1) }));
