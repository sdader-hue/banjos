import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const ev = {}, pw = []; const fc = {}; let falls = 0, ko = 0, drinks = 0, drunkEnd = 0, stuck = 0;
for (let s = 0; s < 3; s++) {
  Object.assign(CFG, DEF, p);
  const sim = new Sim(R); let rs = 77 + s; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
  const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: s * 10 + i + 1 }));
  const down = H.map(() => 0);
  for (let i = 0; i < 60 * 90; i++) {
    H.forEach((h, k) => botThink(h, H[(k + 1) % 3], 1 / 60, rng, sim));
    const f0 = H.map((h) => h.falls); sim.tick(); H.forEach((h, k) => { if (h.falls > f0[k]) fc[h.fallCause] = (fc[h.fallCause] || 0) + 1; });
    for (const e of sim.events) if (e.type === 'slap' && !e.projectile) pw.push(e.power);
    for (const e of sim.events.splice(0)) { const k = e.type + (e.projectile ? '(' + e.projectile + ')' : ''); ev[k] = (ev[k] || 0) + 1; }
    H.forEach((h, k) => { if (h.state === 'au sol' && !h.ko) { down[k] += 1 / 60; if (down[k] > 20 && !h._s) { stuck++; h._s = 1; } } else { down[k] = 0; h._s = 0; } });
  }
  H.forEach((h) => { falls += h.falls; ko += h.koCount || 0; drinks += h.drinks || 0; drunkEnd += h.dk() / 9; });
}
console.log((process.argv[2] || 'défaut').padEnd(20), `3×90 s, 3 bots : événements ${JSON.stringify(ev)} | chutes ${falls}, K.O. ${ko}, verres bus ${drinks}, ivresse finale moy ${drunkEnd.toFixed(2)}, coincés ${stuck}`);
pw.sort((a, b) => a - b); const q = (x) => pw[Math.floor(x * (pw.length - 1))]?.toFixed(2);
console.log(`   coups : ${pw.length}, puissance médiane ${q(0.5)}, 90e centile ${q(0.9)}, > seuil ragdoll ${pw.filter((x) => 420 * x ** 1.6 + 12 >= CFG.ragdollImpulse).length} | causes de chute ${JSON.stringify(fc)}`);
