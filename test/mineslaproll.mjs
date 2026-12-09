// baffe entre wagonnets : roulis du wagonnet touché (max dans la seconde qui suit), renversements
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
import * as M from '../shared/sim/math.js';
await R.init();
let s = 2; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: ARENA_OF.mine }), players = Array.from({ length: 8 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'mine', players, rng }); const watch = []; const res = [];
while (!round.over && round.t < 120) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) if (e.type === 'slap') { const r = round.players.find((x) => x.h.index === e.to); watch.push({ r, t: 0, roll: 0, ej: r.stats.ejected }); } sim.events.length = 0;
  for (const w of watch) { if (w.t > 1) continue; w.t += 1 / 60; const u = M.qrot(w.r.cart.o.rb.rotation(), { x: 0, y: 1, z: 0 }); w.roll = Math.max(w.roll, Math.acos(Math.min(1, u.y)) * 57.3); if (w.t > 1) res.push({ roll: w.roll, ej: w.r.stats.ejected > w.ej }); } }
const rolls = res.map((x) => x.roll).sort((a, b) => a - b);
console.log('baffes', res.length, '· roulis médian', rolls[rolls.length >> 1]?.toFixed(0) + '°', '· max', rolls[rolls.length - 1]?.toFixed(0) + '°', '· éjections dans la seconde', res.filter((x) => x.ej).length);
