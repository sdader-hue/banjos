// Parcours : un essai d'IA, trace de la progression (position, état, checkpoint)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const N = +(process.argv[2] || 1), seed = +(process.argv[3] || 1);
let s = seed; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: 'town' }), players = Array.from({ length: N }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'parkour', players, rng });
const TICK = 1 / 60; let last = '';
while (!round.over && round.t < N * 250) {
  for (const h of sim.humans) if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, rng);
  sim.tick(TICK); tickRound(round, sim, TICK);
  const A = round.pk.A; if (A) { const h = A.rec.h, t = h.parts.trunk.rb.translation(); const k = `${A.rec.name} s${A.sec} ${A.phase} ${h.state}${h.hang ? ' H' : ''}`;
    if (k !== last || Math.round(round.t * 60) % 60 === 0) { console.log(round.t.toFixed(2), k, t.x.toFixed(2), t.y.toFixed(2), t.z.toFixed(2), 'v', h.parts.trunk.rb.linvel().x.toFixed(2)); last = k; } }
  for (const e of sim.events) if (!e._t && ['checkpoint', 'pkFall', 'finish', 'pkTimeout', 'grabBar', 'pkStart'].includes(e.type)) { e._t = 1; console.log('  EV', e.type, e.name || ''); } sim.events.length = 0;
}
for (const r of round.players) console.log(r.name, JSON.stringify(r.stats));
