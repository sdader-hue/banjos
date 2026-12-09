// Barman (cycle de service et d'occupations) et pianiste (joue, s'arrête si la bagarre arrive)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { populateSaloon, npcThink } from '../shared/sim/bot.js';
await R.init();
const sim = new Sim(R); let seed = 5; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const player = sim.addHuman({ position: { x: 0, y: 0, z: -1.5 } }); player.role = 'player';
populateSaloon(sim, R, rng);
const acts = {}, served = { n: 0 }; let playing = 0, frames = 0, notes = new Set(), maxKey = 0, minKey = 99;
const bm = sim.humans.find((h) => h.role === 'barman'), pi = sim.humans.find((h) => h.role === 'pianist');
// des verres vides posés sur le comptoir pour qu'il les ramasse
for (let k = 0; k < 2; k++) { const g = sim.props.find((o) => o.kind === 'verre' && !o.slot && o.rb.translation().y < 0.9); if (g) { g.full = false; g.home = null; g.rb.setTranslation({ x: -2 + k * 2.2, y: 1.12, z: 5.75 }, true); } }
for (let i = 0; i < 60 * 60; i++) {
  for (const h of sim.humans) if (h !== player) npcThink(h, sim, 1 / 60, rng, player);
  // le joueur vide un verre du comptoir de temps en temps
  if (i % 600 === 300) { const sl = sim.barSlots[Math.floor(rng() * 9)]; if (sl.glass) sl.glass.full = false; }
  sim.tick(); frames++;
  const a = bm.barAnim?.act || (bm.role !== 'barman' ? '(parti se battre)' : '-'); acts[a] = (acts[a] || 0) + 1;
  if (pi.piano) { playing++; notes.add(pi.piano.i); maxKey = Math.max(maxKey, pi.piano.right); minKey = Math.min(minKey, pi.piano.left); }
  for (const e of sim.events.splice(0)) if (e.type === 'serve') served.n++;
}
console.log('barman (secondes par action) :', Object.fromEntries(Object.entries(acts).map(([k, v]) => [k, +(v / 60).toFixed(1)])));
console.log(`verres servis : ${served.n} en 60 s · pianiste : joue ${(playing / frames * 100).toFixed(0)} % du temps, ${notes.size} croches jouées, touches ${minKey}..${maxKey} · rôle final ${pi.role}`);
