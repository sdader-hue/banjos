import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: -6, y: 0, z: -6 }, seed: 31, heading: Math.PI / 4 }); for (let i = 0; i < 40; i++) sim.tick();
for (let i = 0; i < 60 * 4; i++) { h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = true; sim.tick();
  if (i % 6 === 0) console.log((i / 60).toFixed(2), h.state, 'h', h.debug.h?.toFixed(2), 'v', h.debug.speed?.toFixed(2), 'tilt', h.debug.tilt?.toFixed(0), 'appuis', h.legs.map((l) => l.swing ? 'S' : l.contact ? 'A' : '-').join(''), 'charge', h.legs.map((l) => (l.loadS / h.mass / 9.81).toFixed(1)).join('/'), 'ctrl', h.ctrl?.toFixed(2)); }
