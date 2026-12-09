import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) if (Math.abs(o.home.x) < 5 && Math.abs(o.home.z) < 5) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: 0, y: 0, z: -4 }, seed: 3 });
for (let i = 0; i < 60 * 4; i++) { h.input.z = 1; h.input.sprint = process.env.S === '1'; sim.tick(); if (i > 150 && i < 200) { const l = h.legs[0], f = l.foot.rb, v = f.linvel(), w = f.angvel();
  console.log((i / 60).toFixed(2), l.swing ? 'swing ' + (l.swing.t / l.swing.T).toFixed(2) : l.contact ? 'appui' : 'air  ', 'charge', (l.loadS / (h.mass * 9.81)).toFixed(2), 'v pied', Math.hypot(v.x, v.z).toFixed(2), 'w', Math.hypot(w.x, w.z).toFixed(1), 'y', f.translation().y.toFixed(3), 'vtronc', h.debug.speed.toFixed(2)); } }
