import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 30 }); h.manualGetup = true; for (let i = 0; i < 40; i++) sim.tick();
for (const p of h.list) p.rb.applyImpulse({ x: 0, y: 0, z: 4 * p.mass }, true); h.setState('au sol');
let last = '';
for (let i = 0; i < 60 * 6; i++) { h.input.getup = i > 60; sim.tick(); const s = h.state + (h.getupWhy ? JSON.stringify(h.getupWhy) : ''); if (s !== last) { console.log((i / 60).toFixed(2), s); last = s; } }
