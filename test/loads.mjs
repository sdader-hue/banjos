import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
for (const mode of ['repos', 'course', 'sprint']) { let L = 0, n = 0;
  const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
  const h = sim.addHuman({ position: { x: -2.9, y: 0, z: -5.0 }, seed: 5, heading: Math.PI / 4 });
  for (let i = 0; i < 60 * 3.5; i++) { if (mode !== 'repos') { h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = mode === 'sprint'; } sim.tick(); if (i === 60) { h.dbgLift = 0; h.dbgRescue = 0; } if (i > 60) { L += (h.legs[0].loadS + h.legs[1].loadS) / (h.mass * 9.81); n++; } }
  console.log(mode, 'charge moyenne portée par les pieds', Math.round(100 * L / n) + '% du poids', 'aide contrôle', Math.round(100 * h.dbgLift / (h.mass * 9.81 * (n / 60))) + '%', 'secours', Math.round(100 * h.dbgRescue / (h.mass * 9.81 * (n / 60))) + '%', 'chutes', h.falls, 'v', h.debug.speed.toFixed(2)); }
