import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let seed = 3; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const players = Array.from({ length: 7 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
const sim = new Sim(R); const round = createRound(sim, R, { mode: 'chairs', players, rng, difficulty: 'normal' });
const st = { slaps: 0, onSeated: 0, pw: [], atk: 0, kick: 0 };
for (let i = 0; i < 60 * 60 && !round.over; i++) {
  for (const r of round.players) { modeBotThink(r.h, sim, round, 1 / 60, rng); if (round.phase === 'stop') { if (r.h.input.attack) st.atk++; if (r.h.input.kick) st.kick++; } }
  sim.tick(); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) if (e.type === 'slap') { st.slaps++; const v = round.byIdx.get(e.to); if (v?.h.seat) { st.onSeated++; st.pw.push(+(e.power || 0).toFixed(2)); } }
  sim.events.length = 0;
}
console.log(JSON.stringify(st));
