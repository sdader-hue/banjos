import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let seed = 5; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (const mode of ['dm', 'koth', 'pigeon']) { const players = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
  const sim = new Sim(R); const round = createRound(sim, R, { mode, players, turn: 0, rng }); console.log(mode, 'joueurs', round.players.length, 'figurants', round.crowd.length, 'humains total', sim.humans.length); }
