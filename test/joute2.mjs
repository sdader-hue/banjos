// Joute : deux IA, 3 manches. Coups (zone, force), désarçonnages, chutes de cheval, verdicts.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const seed0 of (process.argv[2] || '3').split(',').map(Number)) {
  let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = Array.from({ length: 2 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.joute }); const round = createRound(sim, R, { mode: 'joute', players, rng, difficulty: process.argv[3] || 'normal' });
  const ev = {}, hits = [];
  while (!round.over && round.t < 200) {
    for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'gripLost') { const r = round.byIdx.get(e.who); ev.gl = (ev.gl || '') + round.joute.phase[0] + (r.h.seat ? 's' : '-') + ' '; } if (['horseFall', 'gripLost', 'eject', 'horseClash', 'pickSwing', 'jouteRound', 'dismember'].includes(e.type)) ev[e.type] = (ev[e.type] || 0) + 1; if (e.type === 'pickSwing') hits.push('S' + e.ttc.toFixed(2)); if (e.type === 'pickEnd') hits.push('d' + (e.minD ?? 9).toFixed(2) + (e.hit ? '!' : '') + '[r' + e.reach.toFixed(2) + ' t' + e.tdist.toFixed(2) + ' a' + e.ang.toFixed(0) + ' lat' + e.lat.toFixed(2) + ']'); if (e.type === 'jouteHit') hits.push(`${e.zone}:${Math.round(e.J)}`); }
    sim.events.length = 0;
  }
  console.log('graine', seed0, 't', round.t.toFixed(0), JSON.stringify(ev), 'coups', hits.join(' '));
  console.log('  manches :', round.joute.results.map((r) => r.text).join(' | '), '→', round.joute.msg);
}
