import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init(); globalThis.LEAN_SGN = -1; const dd = []; globalThis.DBG_SLAP = (S, dh) => { if (!S._l) { S._l = 1; dd.push(S.minD.toFixed(2) + "/" + dh.toFixed(2)); } }; process.on("exit", () => console.log("main-tête min / tête-buste", dd.join(" ")));
let s = 5; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: ARENA_OF.mine }), players = Array.from({ length: 2 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'mine', players, rng });
const [a, b] = round.players; let near = 0, swings = 0, hits = 0, ej = 0;
// les deux wagonnets côte à côte : A essaie de baffer B à chaque seconde
for (let i = 0; i < 60 * 25; i++) {
  for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
  b.h.bot.lane = 0.7; a.h.bot.lane = -0.7; a.h.bot.laneT = b.h.bot.laneT = 99;
  a.h.input.cartSlap = round.t > 4 && i % 60 === 0;
  sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  const d = Math.hypot(...['x', 'y', 'z'].map((k) => a.h.parts.head.rb.translation()[k] - b.h.parts.head.rb.translation()[k])); if (d < 1.9) near++;
  for (const e of sim.events) { if (e.type === 'swing') swings++; if (e.type === 'slap') hits++; if (e.type === 'eject') ej++; } sim.events.length = 0;
}
console.log('proches', (near / 60).toFixed(1), 's · gestes', swings, '· touchés', hits, '· éjections', ej, JSON.stringify(a.stats), JSON.stringify(b.stats));
