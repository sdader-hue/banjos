import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { STATE } from '../shared/sim/humanoid.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
let stuck = 0, longest = 0, falls = 0, selfFalls = 0, hits = 0, kos = 0, explode = 0; const causes = {};
for (let s = 0; s < 4; s++) {
  Object.assign(CFG, DEF, p);
  const sim = new Sim(R); let rs = 1000 + s; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.5, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: s * 10 + i + 1 }));
  const downSince = H.map(() => -1);
  for (let i = 0; i < 60 * 60; i++) {
    const t = i / 60;
    H.forEach((h, k) => botThink(h, H[(k + 1) % 3], 1 / 60, rng, sim));
    const before = H.map((h) => h.falls);
    sim.tick();
    for (const e of sim.events.splice(0)) { hits++; }
    H.forEach((h, k) => {
      if (h.falls > before[k]) { falls++; causes[h.fallCause] = (causes[h.fallCause] || 0) + 1; }
      if (h.state === STATE.FALLEN || h.state === STATE.GETUP) { if (downSince[k] < 0) downSince[k] = t; const d = t - downSince[k]; if (!h.ko) longest = Math.max(longest, d); if (d > 15 && !h.ko && !h._st) { stuck++; h._st = 1; h._stinfo = `${h.state} E=${h.energy.toFixed(0)}`; } }
      else { downSince[k] = -1; h._st = 0; }
      for (const pt of h.list) { const v = pt.rb.linvel(); if (Math.hypot(v.x, v.y, v.z) > 25) explode++; }
    });
  }
  kos += H.reduce((a, h) => a + (h.koCount || 0), 0);
}
console.log((process.argv[2] || 'défaut').padEnd(28), `4×60 s : baffes ${hits}, chutes ${falls} ${JSON.stringify(causes)}, coincé >15 s : ${stuck}, plus long au sol (hors KO) ${longest.toFixed(1)}s, vitesses >25 m/s : ${explode}`);
