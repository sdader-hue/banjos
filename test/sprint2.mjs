// Sprint en diagonale de la salle (≈16 m) : vitesse réelle du bassin, chutes, écart bassin/pieds
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const N = +(process.env.N || 6);
for (const d of [0.3, 0.8]) { let falls = 0, vmax = 0, vavg = 0, dist = 0, lead = 0;
  for (let s = 0; s < N; s++) { Object.assign(CFG, DEF, p, { drunk: d }); const sim = new Sim(R, { noStage: true }); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -5.8, y: 0, z: -5.8 }, heading: Math.PI / 4, seed: 70 + s }); for (let i = 0; i < 40; i++) sim.tick();
    const p0 = { ...h.parts.trunk.rb.translation() }; let vs = 0, n = 0, f0 = h.falls || 0, ld = 0;
    for (let i = 0; i < 60 * 2.6; i++) { h.input.x = Math.SQRT1_2; h.input.z = Math.SQRT1_2; h.input.sprint = true; h.input.aimYaw = Math.PI / 4; sim.tick();
      const v = h.parts.trunk.rb.linvel(), sp = Math.hypot(v.x, v.z); vmax = Math.max(vmax, sp); if (i > 60) { vs += sp; n++; }
      const t = h.parts.trunk.rb.translation(), fa = h.legs.map((l) => l.foot.rb.translation()); const fc = { x: (fa[0].x + fa[1].x) / 2, z: (fa[0].z + fa[1].z) / 2 };
      ld = Math.max(ld, ((t.x - fc.x) + (t.z - fc.z)) * Math.SQRT1_2); }
    const p1 = h.parts.trunk.rb.translation(); dist += Math.hypot(p1.x - p0.x, p1.z - p0.z) / N; falls += (h.falls || 0) - f0; vavg += vs / n / N; lead += ld / N; }
  console.log((process.argv[2] || 'défaut').padEnd(28), `ivresse ${d} : chutes ${falls}/${N} · v max ${vmax.toFixed(1)} · v moy ${vavg.toFixed(1)} m/s · distance ${dist.toFixed(1)} m · avance max bassin/pieds ${lead.toFixed(2)} m`); }
