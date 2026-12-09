import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let seed = 5; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const players = Array.from({ length: 3 }, (_, i) => ({ id: 'p' + i, bot: i < 2, outfit: randomOutfit(rng, 'B' + i) }));
const sim = new Sim(R, { arena: ARENA_OF.quilles }); const round = createRound(sim, R, { mode: 'quilles', players, rng });
const th = round.players.find((r) => r.i === round.thrower).h;
for (let i = 0; i < 240; i++) { th.input.x = i > 60 && i < 150 ? 1 : 0; sim.tick(); tickRound(round, sim, 1 / 60, rng); if (i % 30 === 0) console.log(i, th._lat, th.parts.trunk.rb.translation().x.toFixed(2)); }
