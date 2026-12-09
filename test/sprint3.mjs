// Sprint en courbe (on tourne la caméra en courant) au milieu de la salle : chutes et vitesse
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const N = +(process.env.N || 6), turn = +(process.env.TURN || 1.6), T = +(process.env.T || 6);
for (const d of [0.3, 0.8]) { let falls = 0, vavg = 0, first = 0;
  for (let s = 0; s < N; s++) { Object.assign(CFG, DEF, p, { drunk: d }); const sim = new Sim(R, { noStage: true }); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -4.2, y: 0, z: 0 }, heading: 0, seed: 90 + s }); for (let i = 0; i < 40; i++) sim.tick();
    let vs = 0, n = 0, f0 = h.falls || 0, yaw = 0, ft = null;
    for (let i = 0; i < 60 * T; i++) { const t = i / 60; yaw += turn * (t < 0.8 ? t / 0.8 : 1) / 60;
      // on reste dans la salle : la courbe est centrée
      h.input.x = Math.sin(yaw); h.input.z = Math.cos(yaw); h.input.sprint = true; h.input.aimYaw = yaw; sim.tick();
      if (ft === null && (h.falls || 0) > f0) { ft = t; if (process.env.V) { const v = h.parts.trunk.rb.linvel(); console.log('  chute', t.toFixed(2), 's cause', h.fallCause, 'v', Math.hypot(v.x, v.z).toFixed(1), 'lead', (h.lead ?? 0).toFixed(2), 'leadK', (h.leadK ?? 1).toFixed(2)); } }
      const v = h.parts.trunk.rb.linvel(); vs += Math.hypot(v.x, v.z); n++; }
    falls += (h.falls || 0) - f0; vavg += vs / n / N; if (ft !== null) first += ft / N; }
  console.log((process.argv[2] || 'défaut').padEnd(28), `ivresse ${d} : chutes ${falls}/${N} · v moy ${vavg.toFixed(1)} m/s · 1re chute à ${(first).toFixed(1)} s (moy.)`); }
