// Trace d'une jambe en sprint : position du pied par rapport à la hanche (dans le sens de la course)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const sim = new Sim(R); for (const o of sim.props) { o.rb.setEnabled(false); o.broken = true; }
const h = sim.addHuman({ position: { x: -6, y: 0, z: -6 }, seed: 5, heading: Math.PI / 4 });
for (let i = 0; i < 60 * 3; i++) { h.input.x = 0.707; h.input.z = 0.707; h.input.sprint = true; h.input.aimYaw = Math.PI / 4; sim.tick();
  if (i >= 120 && i < 160) { const v = h.parts.trunk.rb.linvel(), sp = Math.hypot(v.x, v.z);
    const s = h.legs.map((l) => { const f = l.foot.rb.translation(), hp = h.jointWorld(l.hip); const d = ((f.x - hp.x) * v.x + (f.z - hp.z) * v.z) / sp;
      return `${l.swing ? 'S' + (l.swing.t / l.swing.T).toFixed(1) + '/' + l.swing.T.toFixed(2) : l.contact ? 'A   ' : '-   '} ${d >= 0 ? '+' : ''}${d.toFixed(2)} y${f.y.toFixed(2)}`; });
    console.log(i, 'v', sp.toFixed(2), 'h', h.debug.h.toFixed(2), '|', s.join(' | ')); } }
