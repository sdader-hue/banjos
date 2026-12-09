// Mêlée : 1 joueur passif (qui se défend pas) + 2 IA. Les IA doivent aussi se battre entre elles.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
let m = { 'IA→IA': 0, 'IA→joueur': 0 }, falls = [0, 0, 0];
for (let s = 0; s < 3; s++) {
  const sim = new Sim(R); let seed = 7 + s; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }].map((p, i) => sim.addHuman({ position: { x: p.x, y: 0, z: p.z }, heading: p.h, seed: s * 3 + i }));
  for (let i = 0; i < 60 * 60; i++) { botThink(H[1], H[0], 1 / 60, rng, sim); botThink(H[2], H[0], 1 / 60, rng, sim); sim.tick();
    for (const e of sim.events.splice(0)) if (e.type === 'slap' || e.type === 'push') { if (e.from > 0 && e.to > 0) m['IA→IA']++; else if (e.from > 0 && e.to === 0) m['IA→joueur']++; } }
  H.forEach((h, k) => falls[k] += h.falls); }
console.log('3 × 60 s, coups/poussées :', JSON.stringify(m), '| chutes joueur/IA1/IA2 :', falls.join('/'));
