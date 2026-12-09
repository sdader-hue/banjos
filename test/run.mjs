// Course en ligne droite sur la diagonale de la salle : vitesse de pointe, accélération, chutes (causes)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const N = +(process.env.N || 4); const out = [];
for (const sprint of [false, true]) { let vmax = 0, t90 = 0, falls = 0, causes = {}, chest = 0, cn = 0;
  for (let s = 0; s < N; s++) { Object.assign(CFG, DEF, p);
    const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
    const h = sim.addHuman({ position: { x: -2.9, y: 0, z: -5.0 }, seed: 31 + s, heading: Math.PI / 4 }); for (let i = 0; i < 40; i++) sim.tick();
    let vm = 0, ta = -1, lf = 0; const target = (sprint ? CFG.sprintMul : 1) * CFG.walkSpeed;
    for (let i = 0; i < 60 * 4.5; i++) { h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = sprint; sim.tick();
      const v = h.parts.trunk.rb.linvel(), sp = (v.x + v.z) * 0.707; vm = Math.max(vm, sp); if (ta < 0 && sp > 0.9 * target) ta = i / 60;
      if (h.falls > lf) { lf = h.falls; causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; }
      if (h.state === 'debout') { const q = h.parts.chest.rb.rotation(); chest += Math.acos(Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z))) * 57.3; cn++; }
      const t = h.parts.trunk.rb.translation(); if (t.x > 4.4) break; }
    vmax += vm; t90 += ta < 0 ? 4.5 : ta; falls += h.falls; }
  out.push(`${sprint ? 'sprint' : 'course'} : vmax ${(vmax / N).toFixed(2)} m/s (voulu ${((sprint ? CFG.sprintMul : 1) * CFG.walkSpeed).toFixed(1)}) | 90% en ${(t90 / N).toFixed(2)} s | buste penché ${(chest / cn).toFixed(0)}° | chutes ${falls}/${N} ${JSON.stringify(causes)}`); }
console.log((process.argv[2] || 'défaut').slice(0, 70), '\n  ' + out.join('\n  '));
