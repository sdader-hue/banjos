// Relevé du joueur : on le fait tomber, il demande à se relever ; temps jusqu'à debout, réussite, rechutes
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const mode = process.env.MODE || 'clic';
let ok = 0, tsum = 0, refall = 0, N = +(process.env.N || 8);
for (let s = 0; s < N; s++) { CFG.drunk = s % 2 ? 0.8 : 0.3;
  const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 30 + s }); h.manualGetup = true; for (let i = 0; i < 40; i++) sim.tick();
  for (const q of h.list) q.rb.applyImpulse({ x: (s % 3 - 1) * 1.5 * q.mass, y: 0, z: (s % 2 ? 4 : -4) * q.mass }, true); h.setState('au sol');
  let tFall = null, tUp = null;
  for (let i = 0; i < 60 * 8; i++) { const t = i / 60;
    if (tFall === null && h.state === 'au sol') tFall = t;
    h.input.getup = mode === 'clic' && tFall !== null && t - tFall > 0.35; sim.tick();
    if (tFall !== null && tUp === null && h.state === 'debout') tUp = t;
    if (tUp !== null && h.state === 'au sol' && t - tUp < 2) { refall++; tUp = null; tFall = t; } }
  if (tUp !== null) { ok++; tsum += tUp - tFall; } }
console.log((process.argv[2] || mode).padEnd(30), `debout ${ok}/${N} · temps moyen au sol → debout ${(tsum / Math.max(1, ok)).toFixed(2)} s · rechutes ${refall}`);
