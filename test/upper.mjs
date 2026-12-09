// Haut du corps : angle buste/bassin (retard, balancement) dans différentes situations + chutes
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const DEF = JSON.parse(JSON.stringify(CFG));
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; }
const rel = (h) => { const a = h.parts.trunk.rb.rotation(), b = h.parts.chest.rb.rotation(); const d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; return 2 * Math.acos(Math.min(1, Math.abs(d))) * 57.3; };
const res = []; let falls = 0;
const phases = [['départ', 0, 0.7], ['course', 0.7, 2.2], ['freinage', 2.2, 3.0], ['demi-tour', 3.0, 4.2], ['sprint', 4.2, 5.6], ['arrêt net', 5.6, 6.6]];
const acc = Object.fromEntries(phases.map(([n]) => [n, { s: 0, m: 0, n: 0, lagT: null }]));
for (let sd = 0; sd < 3; sd++) { Object.assign(CFG, DEF, p);
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const h = sim.addHuman({ position: { x: -2.9, y: 0, z: -5.0 }, seed: 5 + sd, heading: Math.PI / 4 }); for (let i = 0; i < 40; i++) sim.tick();
  for (let i = 0; i < 60 * 6.6; i++) { const t = i / 60;
    let dx = 0.707, dz = 0.707, mv = 1, spr = false;
    if (t >= 2.2 && t < 3.0) mv = 0; if (t >= 3.0 && t < 4.2) { dx = -0.707; dz = -0.707; } if (t >= 4.2 && t < 5.6) { spr = true; dx = 0.707; dz = 0.707; } if (t >= 5.6) mv = 0;
    h.input.x = dx * mv; h.input.z = dz * mv; h.input.sprint = spr; sim.tick();
    const ph = phases.find(([, a, b]) => t >= a && t < b); if (!ph || h.state !== 'debout') continue; const A = acc[ph[0]], r = rel(h); A.s += r; A.m = Math.max(A.m, r); A.n++; }
  falls += h.falls; }
console.log((process.argv[2] || 'défaut'), '| chutes', falls + '/3', '\n  ' + phases.map(([n]) => `${n}: moy ${(acc[n].s / acc[n].n).toFixed(0)}° max ${acc[n].m.toFixed(0)}°`).join(' | '));
