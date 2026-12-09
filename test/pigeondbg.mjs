import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
let seed = 11; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const players = Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
const sim = new Sim(R); const round = createRound(sim, R, { mode: 'pigeon', players, turn: 0, rng });
const th = round.players[round.thrower].h;
for (let i = 0; i < 60 * 20; i++) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); for (const h of round.crowd) npcThink(h, sim, 1 / 60, rng); sim.tick(); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) if (e.type === 'throw' || e.type === 'grab') console.log((sim.time).toFixed(1), e.type, e.kind, e.who === th.index ? 'LANCEUR' : e.who);
  sim.events.length = 0;
  if (i % 60 === 0) { const t = th.parts.trunk.rb.translation(), held = th.arms.find((a) => a.hold); console.log(' t', (i / 60).toFixed(0), th.state, 'pos', t.x.toFixed(1), t.y.toFixed(1), t.z.toFixed(1), 'tient', held ? held.hold.obj.kind + ' ' + held.phase + ' c' + (held.c || 0).toFixed(2) : '-', 'attack', th.input.attack, 'grab', th.input.grab, 'ammo libre', round.ammo.filter((o) => !o.heldBy && !o.broken).length); } }
