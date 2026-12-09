import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: -4 }, seed: 3 });
const tl = (rb) => { const q = rb.rotation(); const uy = 1 - 2 * (q.x * q.x + q.z * q.z); return (Math.acos(Math.max(-1, Math.min(1, uy))) * 57.3).toFixed(0); };
for (let i = 0; i < 60 * 6; i++) { if (i > 120) h.input.z = 1; sim.tick(); if (i % 20 === 0) console.log((i / 60).toFixed(2), h.state, 'bassin', tl(h.parts.trunk.rb), 'buste', tl(h.parts.chest.rb), 'h', h.debug.h?.toFixed(2), 'v', h.debug.speed?.toFixed(2), 'ctrl', h.ctrl?.toFixed(2)); }
