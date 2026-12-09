import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let seed = 11; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const players = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
const sim = new Sim(R); const round = createRound(sim, R, { mode: 'koth', players, rng });
for (let i = 0; i < 60 * 40; i++) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); for (const h of round.crowd) npcThink(h, sim, 1 / 60, rng); sim.tick(); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0;
  if (i % 300 === 0) console.log((i / 60).toFixed(0), round.players.map((r) => { const t = r.h.parts.trunk.rb.translation(); return `${r.name}:${r.h.bot?.zone?.id || '-'}@${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)} ${r.h.state[0]}${r.h.bot?.mode?.[0] || ''}`; }).join(' | ')); }
