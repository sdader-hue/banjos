import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'a', bot: true, outfit: randomOutfit(Math.random, 'A') }] });
for (let i = 0; i < 600; i++) { sim.tick(1 / 60); tickRound(round, sim, 1 / 60); if (i % 20 === 0) console.log((i / 60).toFixed(2), sim.swingSigns.map((S) => (S.ang ?? 0).toFixed(2) + ' p' + JSON.stringify(S.board.rb.translation(), (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)).join(' | ')); }
