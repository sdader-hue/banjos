import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { populateSaloon, npcThink } from '../shared/sim/bot.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const sim = new Sim(R); const player = sim.addHuman({ position: { x: 0.3, y: 0, z: -2.6 } }); player.role = 'player';
populateSaloon(sim, R, Math.random);
const ws = sim.world.step.bind(sim.world); let tw = 0; sim.world.step = (...a) => { const t = performance.now(); ws(...a); tw += performance.now() - t; };
const hs = sim.humans.map(h => { const f = h.step.bind(h); return h; }); let th = 0;
for (const h of sim.humans) { const f = h.step.bind(h); h.step = (dt) => { const t = performance.now(); f(dt); th += performance.now() - t; }; }
for (let i = 0; i < 300; i++) { for (const h of sim.humans) if (h !== player) npcThink(h, sim, 1/60, Math.random, player); sim.tick(); }
tw = 0; th = 0; const t0 = performance.now();
for (let i = 0; i < 600; i++) { for (const h of sim.humans) if (h !== player) npcThink(h, sim, 1/60, Math.random, player); sim.tick(); }
const tot = performance.now() - t0;
console.log(`${sim.humans.length} persos · ${(tot/600).toFixed(1)} ms/tick · rapier ${(tw/600).toFixed(1)} · humains JS ${(th/600).toFixed(1)} · reste ${((tot-tw-th)/600).toFixed(1)}`);
