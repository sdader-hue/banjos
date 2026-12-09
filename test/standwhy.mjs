// Pourquoi les clients assis / musiciens se lèvent
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink, populateSaloon } from '../shared/sim/bot.js';
await R.init();
let seed = 7; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sim = new Sim(R);
const player = sim.addHuman({ position: { x: 0.3, y: 0, z: -2.6 }, heading: 0 }); player.role = 'player'; player.contestant = true;
const npcs = populateSaloon(sim, R, rng);
const was = new Map(npcs.map((h) => [h, !!h.seat]));
for (let i = 0; i < 60 * 40; i++) {
  for (const h of npcs) npcThink(h, sim, 1 / 60, rng, player);
  sim.tick(); sim.events.length = 0;
  for (const h of npcs) { const s = !!h.seat; if (was.get(h) && !s) {
    let cd = 99, who = null; for (const o of sim.humans) if (o !== h && (o.role === 'fighter' || o.role === 'player')) { const a = o.parts.trunk.rb.translation(), b = h.parts.trunk.rb.translation(); const d = Math.hypot(a.x - b.x, a.z - b.z); if (d < cd) { cd = d; who = o.role; } }
    console.log(`${sim.time.toFixed(1)} s · #${h.index} ${h.isMusician ? 'musicien' : 'client'} se lève · combattant le plus proche ${cd.toFixed(2)} m (${who}) · touché il y a ${(sim.time - (h.lastHitT ?? -99)).toFixed(1)} s · état ${h.state}`); }
    was.set(h, s); }
}
