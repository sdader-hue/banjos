import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: -6, y: 0, z: -6 }, seed: 5, heading: Math.PI / 4 });
for (let i = 0; i < 60 * 2.2; i++) { h.input.x = 0.707; h.input.z = 0.707; sim.tick(); if (i > 90) { const l = h.legs[0]; const kn = h.legs[0].knee;
  console.log(i, h.state, 'h', h.debug.h.toFixed(2), l.swing ? 'S' : l.contact ? 'A' : '-', 'w', l.w.toFixed(2), 'Fy voulu', (l.dbgFy || 0).toFixed(0), 'axeY', (l.dbgAxisY || 0).toFixed(2), 'charge', l.loadS.toFixed(0), 'force', l.strength.toFixed(2), '| autre', h.legs[1].swing ? 'S' : h.legs[1].contact ? 'A' : '-', h.legs[1].w.toFixed(2), h.legs[1].loadS.toFixed(0)); } }
