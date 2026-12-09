// Temps de réponse : démarrage (temps pour atteindre 0.3 m/s), demi-tour de cap (90°), arrêt
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const res = { start: [], turn: [], fall: 0 };
for (let s = 0; s < 8; s++) {
  Object.assign(CFG, DEF, p);
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -2 }, seed: 70 + s });
  for (let i = 0; i < 60; i++) sim.tick();
  // démarrage vers +Z
  let t0 = null;
  for (let i = 0; i < 180; i++) { h.input.x = 0; h.input.z = 1; sim.tick(); const v = h.parts.trunk.rb.linvel(); if (t0 === null && v.z > 0.3) t0 = i / 60; }
  res.start.push(t0 ?? 3);
  // virage à 90° vers +X : temps pour que la vitesse pointe à moins de 30° de +X
  let t1 = null;
  for (let i = 0; i < 240; i++) { h.input.x = 1; h.input.z = 0; sim.tick(); const v = h.parts.trunk.rb.linvel(); const a = Math.atan2(v.z, v.x); if (t1 === null && Math.hypot(v.x, v.z) > 0.2 && Math.abs(a) < 0.52) t1 = i / 60; }
  res.turn.push(t1 ?? 4);
  res.fall += h.falls;
}
const avg = (a) => (a.reduce((x, y) => x + y, 0) / a.length).toFixed(2);
console.log((process.argv[2] || 'défaut').padEnd(34), `démarrage ${avg(res.start)} s · virage 90° ${avg(res.turn)} s · chutes ${res.fall}/8`);
