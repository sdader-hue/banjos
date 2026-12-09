// Mesure de la sensation de contrôle : réactivité, vitesse, dérive, arrêt, virage, chutes.
// usage : node test/control.mjs "cle=val,cle=val" [drunk]
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const drunk = process.argv[3] !== undefined ? +process.argv[3] : DEF.drunk;
const N = +(process.env.N || 6);
const pos = (h) => h.parts.trunk.rb.translation();
const vel = (h) => h.parts.trunk.rb.linvel();
const ph = {}; let phase = '';
let R63 = 0, vAvg = 0, dev = 0, stop = 0, turnT = 0, sprintV = 0, falls = 0, n = 0;
for (let s = 0; s < N; s++) {
  Object.assign(CFG, DEF, p, { drunk });
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -4 }, seed: 11 + s, heading: 0 });
  for (let i = 0; i < 60; i++) sim.tick();
  const _t = sim.tick.bind(sim); let lf = h.falls; sim.tick = () => { _t(); if (h.falls > lf) { lf = h.falls; const k = phase + ':' + h.fallCause; ph[k] = (ph[k] || 0) + 1; } };
  phase = 'marche';
  // 1) départ : temps pour atteindre 50 % de la vitesse de marche
  const p0 = pos(h); let tR = 3;
  for (let i = 0; i < 60 * 2.5; i++) { h.input.x = 0; h.input.z = 1; sim.tick(); const v = vel(h); if (tR === 3 && v.z > 0.5 * CFG.walkSpeed) tR = i / 60; }
  const p1 = pos(h); vAvg += (p1.z - p0.z) / 2.5; dev += Math.abs(p1.x - p0.x);
  // 2) arrêt
  phase = 'arrêt';
  h.input.z = 0; const p2 = pos(h); for (let i = 0; i < 60 * 2.5; i++) sim.tick(); const p3 = pos(h); stop += Math.hypot(p3.x - p2.x, p3.z - p2.z);
  phase = 'virage';
  for (let i = 0; i < 60 * 1.5; i++) { h.input.z = 1; sim.tick(); }
  let tT = 3; for (let i = 0; i < 60 * 1.5; i++) { h.input.z = 0; h.input.x = 1; sim.tick(); const v = vel(h); if (tT === 3 && Math.atan2(Math.abs(v.z), v.x) < 0.5 && v.x > 0.3) tT = i / 60; }
  phase = 'sprint';
  h.input.x = -0.6; h.input.z = -0.8; h.input.sprint = true; let vs = 0; for (let i = 0; i < 60 * 2.6; i++) { sim.tick(); if (i > 60) vs = Math.max(vs, Math.hypot(vel(h).x, vel(h).z)); }
  h.input.sprint = false;
  R63 += tR; turnT += tT; sprintV += vs; falls += h.falls; n++;
}
const f = (x) => (x / n).toFixed(2);
console.log((process.argv[2] || 'défaut').slice(0, 60).padEnd(60), `iv ${drunk} | départ ${f(R63)} s | v ${f(vAvg)} m/s | dérive ${f(dev)} m/2,5s | arrêt ${f(stop)} m | virage90 ${f(turnT)} s | sprint ${f(sprintV)} m/s | chutes ${falls}/${n} ${JSON.stringify(ph)}`);
