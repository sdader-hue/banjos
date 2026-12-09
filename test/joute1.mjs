// Atelier joute : 2 IA à cheval font des allers-retours au galop. Chutes, vitesses, cavaliers en selle.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = 3; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const N = +(process.argv[2] || 2), T = +(process.argv[3] || 60);
const sim = new Sim(R, { arena: ARENA_OF.joute }), players = Array.from({ length: N }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'joute', players, rng });
const t0 = Date.now(); const ev = {};
while (round.t < T) {
  for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
  sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) { if (['horseFall', 'horseUp'].includes(e.type)) { ev[e.type] = (ev[e.type] || 0) + 1; console.log('  ', e.type, e.why || '', round.t.toFixed(1)); } } sim.events.length = 0;
  if (Math.round(round.t * 60) % 300 === 0) console.log(round.t.toFixed(0) + ' s', round.players.map((r) => { const p = r.horse.body.rb.translation(), tp = r.h.parts.trunk.rb.translation(); return `[x${p.x.toFixed(0)} z${p.z.toFixed(1)} vw${r.horse.vWant.toFixed(1)} v${r.horse.speed.toFixed(1)} ${r.horse.gait}${r.h.seat ? ' selle' : ' À PIED'} cav.dy ${(tp.y - p.y).toFixed(2)}]`; }).join(' '));
}
console.log('calcul', ((Date.now() - t0) / 1000).toFixed(1), 's', JSON.stringify(ev), round.players.map((r) => JSON.stringify(r.stats)).join(' '));
