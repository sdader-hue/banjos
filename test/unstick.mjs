// Deux persos collés (ils avancent l'un dans l'autre). A donne un coup de jambe : écart avant / après.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
import { CFG } from '../shared/sim/config.js';
for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); CFG[a] = +b; }
let tot = { hit: 0, gap0: 0, gap1: 0, bF: 0, aF: 0, n: 0 }, kinds = {};
for (let seed = 1; seed <= 6; seed++) {
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const a = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed }), b = sim.addHuman({ position: { x: 0, y: 0, z: 0.7 }, heading: Math.PI, seed: seed + 7 });
  const toward = (h, o, k) => { const p = h.parts.trunk.rb.translation(), q = o.parts.trunk.rb.translation(), dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; h.input.x = dx / l * k; h.input.z = dz / l * k; h.input.aimYaw = Math.atan2(dx, dz); };
  for (let i = 0; i < 90; i++) { toward(a, b, 1); toward(b, a, 1); sim.tick(); }
  const g = () => { const p = a.parts.trunk.rb.translation(), q = b.parts.trunk.rb.translation(); return Math.hypot(q.x - p.x, q.z - p.z); };
  const g0 = g(); let hit = 0, kind;
  for (let i = 0; i < 70; i++) { toward(a, b, 0); a.input.kick = i < 3; toward(b, a, 1); sim.tick(); if (a.kick) kind = a.kick.type; for (const e of sim.events) if (e.kick) hit++; sim.events.length = 0; }
  kinds[kind] = (kinds[kind] || 0) + 1;
  tot.hit += hit ? 1 : 0; tot.gap0 += g0; tot.gap1 += g(); tot.bF += b.falls ? 1 : 0; tot.aF += a.falls ? 1 : 0; tot.n++;
}
console.log(`coups ${JSON.stringify(kinds)} · touchés ${tot.hit}/${tot.n} · écart collé ${(tot.gap0 / tot.n).toFixed(2)} m -> après ${(tot.gap1 / tot.n).toFixed(2)} m (B continue d'avancer) · B tombe ${tot.bF} · A tombe ${tot.aF}`);
