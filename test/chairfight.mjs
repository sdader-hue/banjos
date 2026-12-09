// Chaise musicale : on se bat pour déloger les assis non validés. Éjections, chaises immobiles, fin de manche.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const seed0 of (process.argv[2] || "3").split(",").map(Number)) {
  let seed = seed0; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const players = Array.from({ length: 6 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
  const sim = new Sim(R); const round = createRound(sim, R, { mode: 'chairs', players, rng, difficulty: 'normal' });
  const home = new Map(round.chairs.map((c) => [c, { ...c.rb.translation() }]));
  const ev = {}; let moved = 0, ejQuick = 0; const ejT = [];
  for (let i = 0; i < 60 * 200 && !round.over; i++) {
    for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); for (const h of round.crowd) npcThink(h, sim, 1 / 60, rng);
    sim.tick(); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (['chairEject', 'seatHeld', 'claim', 'chairOut', 'seatOk', 'sitTry'].includes(e.type)) ev[e.type] = (ev[e.type] || 0) + 1; if (e.type === 'chairEject') ejT.push(sim.time); if (e.type === 'sitTry') { if (ejT.some((t) => sim.time - t < 1.5)) ejQuick++; } }
    sim.events.length = 0;
    for (const [c, p] of home) if (!c.removed) { const q = c.rb.translation(); moved = Math.max(moved, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z)); }
  }
  console.log('graine', seed0, 'fin', round.over, 't', round.t.toFixed(0), 's', JSON.stringify(ev), '· déplacement max d’une chaise', moved.toFixed(3), 'm · assis peu après une éjection', ejQuick);
}
