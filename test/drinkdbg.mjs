import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 11 }); for (let i = 0; i < 40; i++) sim.tick();
const gl = sim.props.find((o) => o.full && !o.broken); const t = h.parts.trunk.rb.translation(); gl.rb.setTranslation({ x: t.x + 0.25, y: t.y + 0.2, z: t.z + 0.3 }, true); sim.grab(h, gl);
for (let i = 0; i < 30; i++) sim.tick();
const arm = h.arms.find((a) => a.hold), other = h.arms.find((a) => a !== arm); h.autoDrink = arm;
const fist = (a) => M.vadd(a.hand.rb.translation(), M.qrot(a.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 }));
for (let i = 0; i < 120; i++) { sim.tick(); if (i % 10 === 0) { const a = fist(arm), b = fist(other), ch = h.parts.chest.rb.translation(); const cq = h.parts.chest.rb.rotation(); const la = M.qrot(M.qconj(cq), M.vsub(a, ch)), lb = M.qrot(M.qconj(cq), M.vsub(b, ch));
  console.log(i, arm.side, arm.phase, arm.t.toFixed(2), 'drink fist', JSON.stringify({ x: +la.x.toFixed(2), y: +la.y.toFixed(2), z: +la.z.toFixed(2) }), 'support', JSON.stringify({ x: +lb.x.toFixed(2), y: +lb.y.toFixed(2), z: +lb.z.toFixed(2) }), 'phase', other.phase, 'atC', other.atC ? Object.values(other.atC).map((v) => v.toFixed(2)).join(',') : '-'); } }
