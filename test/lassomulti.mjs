// Un cavalier (IA) contre 3 piétons immobiles (sans IA) : peut-il en attraper plusieurs à la suite et les ramener ensemble ?
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let s = 7; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const players = Array.from({ length: 4 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const sim = new Sim(R, { arena: ARENA_OF.lasso }); const round = createRound(sim, R, { mode: 'lasso', players, rng, mi: 0 });
const cav = round.players.find((r) => r.team === 'cav'), ev = [], frees = {}; let maxHeld = 0;
// les trois piétons à quelques mètres les uns des autres, à portée de galop
round.players.filter((r) => r !== cav).forEach((r, k) => r.h.respawn({ x: 12 + k * 5, y: 1, z: [-4, 3, -1][k] }));
while (!round.over && round.t < 90) {
  modeBotThink(cav.h, sim, round, 1 / 60, rng);
  for (const r of round.players) if (r !== cav) { r.h.input.x = r.h.input.z = 0; r.h.input.pick = false; }
  sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  maxHeld = Math.max(maxHeld, round.lasso.caps.filter((c) => c.by === cav).length);
  for (const e of sim.events) { if (e.type === 'lassoCatch' || e.type === 'lassoValid') ev.push(`${e.type === 'lassoCatch' ? 'prise' : 'VALIDÉ'}@${round.t.toFixed(1)}(${round.lasso.caps.filter((c) => c.by === cav).length})`); if (e.type === 'lassoFree') frees[e.why] = (frees[e.why] || 0) + 1; }
  sim.events.length = 0;
}
console.log(ev.join(' '), '| max tenus en même temps', maxHeld, '| libérés', JSON.stringify(frees), '| fin', round.t.toFixed(0), round.lasso.msg);
