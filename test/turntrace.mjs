import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: 0, y: 0, z: -4 }, seed: 21, heading: 0 }); for (let i = 0; i < 60; i++) sim.tick();
for (let i = 0; i < 60 * 7; i++) { const tt = i / 60, a = tt < 2.5 ? 0 : Math.sin((tt - 2.5) * 1.2) * 1.3; h.input.x = Math.sin(a); h.input.z = Math.cos(a); h.input.sprint = true;
  const pos = h.parts.trunk.rb.translation(); if (Math.hypot(pos.x, pos.z + 1) > 4.2) { h.input.x = -pos.x; h.input.z = -pos.z; }
  sim.tick(); if (i % 6 === 0) console.log(tt.toFixed(2), h.state, 'h', h.debug.h?.toFixed(2), 'v', h.debug.speed?.toFixed(2), 'vDes', Math.hypot(h.vDes.x, h.vDes.z).toFixed(2), 'tilt', h.debug.tilt?.toFixed(0), h.legs.map((l) => l.swing ? 'S' : l.contact ? 'A' : '-').join(''), 'ch', h.legs.map((l) => (l.loadS / h.mass / 9.81).toFixed(1)).join('/'), 'ctrl', h.ctrl?.toFixed(2), 'loss', (h.ctrlLoss||0).toFixed(2)); if (h.state === 'au sol') break; }
