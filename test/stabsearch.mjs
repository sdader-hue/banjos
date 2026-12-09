import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import { botThink } from '../shared/sim/bot.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const RANGES = { stepTrigger: [0.05, 0.13], swingTime: [0.3, 0.44], stepGain: [0.85, 1.2], legPushTan: [0.15, 0.35], heightK: [1400, 2600], trunkK: [500, 1300],
  assist: [0.8, 1.4], rescueLift: [0.2, 0.5], maxStep: [0.4, 0.55], kneeBend: [0.15, 0.4], buckleRate: [0.15, 0.4], staggerForce: [0.5, 1.0], slapLunge: [1.5, 3.5] };
let seed = +(process.argv[2] || 11); const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function evalCfg(p) {
  let brawl = 0, turn = 0, stuck = 0;
  for (let s = 0; s < 2; s++) {
    Object.assign(CFG, DEF, p); const sim = new Sim(R); let rs = 500 + s; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
    const H = [{ x: 0, z: -1.5, h: 0 }, { x: -1.5, z: 2, h: 2.6 }, { x: 2, z: 1.2, h: -2.2 }].map((sp, i) => sim.addHuman({ position: { x: sp.x, y: 0, z: sp.z }, heading: sp.h, seed: s * 10 + i + 1 }));
    for (let i = 0; i < 60 * 60; i++) { H.forEach((h, k) => botThink(h, H[(k + 1) % 3], 1 / 60, rng, sim)); sim.tick(); sim.events.length = 0; }
    brawl += H.reduce((a, h) => a + h.falls, 0);
  }
  for (let s = 0; s < 8; s++) { Object.assign(CFG, DEF, p); const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, seed: 50 + s });
    let tgt = { x: 3, z: 0 }, rs = s + 1; const rng = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
    for (let i = 0; i < 60 * 15; i++) { const me = h.parts.trunk.rb.translation(); const dx = tgt.x - me.x, dz = tgt.z - me.z, d = Math.hypot(dx, dz);
      if (d < 0.5 || i % 180 === 0) tgt = { x: (rng() - 0.5) * 6, z: (rng() - 0.5) * 6 }; h.input.x = dx / d; h.input.z = dz / d; sim.tick(); }
    turn += h.falls; }
  return { brawl, turn, score: -(brawl + 2 * turn) };
}
const base = evalCfg({}); console.log('BASE', JSON.stringify(base));
let best = { ...base, p: {} };
const N = +(process.argv[3] || 12);
for (let i = 0; i < N; i++) {
  const p = {};
  // perturbation autour du meilleur (recherche locale) ou tirage libre une fois sur 3
  for (const [k, [a, b]] of Object.entries(RANGES)) { const cur = best.p[k] ?? DEF[k]; const free = i % 3 === 0;
    p[k] = +(free ? a + (b - a) * rnd() : Math.min(b, Math.max(a, cur + (b - a) * (rnd() - 0.5) * 0.4))).toFixed(3); }
  const r = evalCfg(p);
  console.log(`#${i} brawl ${r.brawl} turn ${r.turn} score ${r.score} ${JSON.stringify(p)}`);
  if (r.score > best.score) { best = { ...r, p }; console.log('  -> meilleur'); }
}
console.log('BEST', JSON.stringify(best));
