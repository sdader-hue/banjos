// réglages du wagonnet : une IA seule descend toute la piste ; tangage max, éjections, temps
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { MINE } from '../shared/sim/minecart.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const k of (process.env.P || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); MINE[a] = +b; }
const out = [];
for (const seed of [1, 2, 3]) {
  let s = seed; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const sim = new Sim(R, { arena: ARENA_OF.mine }), players = [{ id: 'ia0', bot: true, outfit: randomOutfit(rng, 'IA0') }];
  const round = createRound(sim, R, { mode: 'mine', players, rng }); const r = round.players[0], C = r.cart; let pmax = 0, ej = [], air = 0, airMax = 0;
  while (!round.over && round.t < 150) { modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) if (e.type === 'eject') ej.push(e.why[0] + Math.round(e.s)); sim.events.length = 0;
    const q = C.o.rb.rotation(); pmax = Math.max(pmax, Math.abs(Math.asin(M2(2 * (q.y * q.z - q.w * q.x))) * 57.3));
    if (!C.contact && r.h.seat) { air += 1 / 60; airMax = Math.max(airMax, air); } else air = 0;
    if (round.players[0].stats.finished) break; }
  out.push({ t: r.stats.time, ej: ej.join(' '), pitch: +pmax.toFixed(0), vol: +airMax.toFixed(2), roues: +r.stats.wheelDmg.toFixed(2), vmax: +r.stats.topSpeed.toFixed(1) });
}
function M2(x) { return Math.max(-1, Math.min(1, x)); }
console.log(process.env.P || 'défaut', JSON.stringify(out));
