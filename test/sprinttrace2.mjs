import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: -6.5, y: 0, z: -6.5 }, seed: 11, heading: Math.PI / 4 }); for (let i = 0; i < 40; i++) sim.tick();
for (let i = 0; i < 60 * 3.5; i++) { h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = true; h.input.aimYaw = Math.PI / 4; sim.tick();
  if (i % 4) continue; const v = h.parts.trunk.rb.linvel(), sp = (v.x + v.z) * 0.707;
  const L = h.legs.map((l) => { const f = l.foot.rb.translation(), hp = h.jointWorld(l.hip), k = h.jointWorld(l.knee); const d = ((f.x - hp.x) * 0.707 + (f.z - hp.z) * 0.707);
    return `${l.swing ? 'S' + (l.swing.t / l.swing.T).toFixed(1) : l.contact ? 'A  ' : '-  '} pied${d >= 0 ? '+' : ''}${d.toFixed(2)} genou${k.y.toFixed(2)}`; });
  console.log((i / 60).toFixed(2), 'v', sp.toFixed(2), 'h', h.debug.h.toFixed(2), 'sk', (h.sprintK || 0).toFixed(2), 'f', (h.gaitF || 0).toFixed(2), '|', L.join(' | ')); }
