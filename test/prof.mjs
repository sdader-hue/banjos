import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { npcThink } from '../shared/sim/bot.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const sim = new Sim(R), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, 'B' + i) }));
const round = createRound(sim, R, { mode: 'dm', players });
const TICK = 1 / 60; let tb = 0, ts = 0, tr = 0;
for (let n = 0; n < 900; n++) {
  let t0 = performance.now();
  for (const h of sim.humans) { if (round.byIdx.has(h.index)) modeBotThink(h, sim, round, TICK, Math.random); else npcThink(h, sim, TICK, Math.random, null); }
  let t1 = performance.now(); sim.tick(TICK); let t2 = performance.now(); tickRound(round, sim, TICK); let t3 = performance.now();
  tb += t1 - t0; ts += t2 - t1; tr += t3 - t2;
}
console.log('par pas : IA', (tb / 900).toFixed(2), 'ms · sim', (ts / 900).toFixed(2), 'ms · manche', (tr / 900).toFixed(2), 'ms · humains', sim.humans.length);
