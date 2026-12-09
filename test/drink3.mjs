import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init();
const p = {}; for (const k of (process.argv[2] || '').split(',').filter(Boolean)) { const [a, b] = k.split('='); p[a] = +b; } Object.assign(CFG, p);
const fist = (a) => M.vadd(a.hand.rb.translation(), M.qrot(a.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 }));
let F = 0, D = 0, S = 0, Y = 0, n = 0;
for (let s = 0; s < 4; s++) {
  const sim = new Sim(R, { noStage: true }); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 }, heading: 0, seed: 11 + s }); for (let i = 0; i < 40; i++) sim.tick();
  const gl = sim.props.find((o) => o.full && !o.broken); const t = h.parts.trunk.rb.translation(); gl.rb.setTranslation({ x: t.x + 0.25, y: t.y + 0.2, z: t.z + 0.3 }, true); sim.grab(h, gl);
  for (let i = 0; i < 30; i++) sim.tick();
  const arm = h.arms.find((a) => a.hold), other = h.arms.find((a) => a !== arm); h.autoDrink = arm; const f0 = h.falls;
  const pts = [];
  for (let i = 0; i < 150; i++) { sim.tick(); if (arm.phase === 'drink' && arm.t > 0.8) { const a = fist(arm), b = fist(other), hd = h.parts.head.rb.translation(), cq = h.parts.chest.rb.rotation(), ch = h.parts.chest.rb.translation();
    pts.push(M.qrot(M.qconj(cq), M.vsub(a, ch))); D += Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); Y += a.y - hd.y; n++; } }
  const m = pts.reduce((s, q) => M.vadd(s, q), { x: 0, y: 0, z: 0 }), c = M.vscale(m, 1 / pts.length); S += Math.sqrt(pts.reduce((s, q) => s + (q.x - c.x) ** 2 + (q.y - c.y) ** 2 + (q.z - c.z) ** 2, 0) / pts.length) / 4; F += h.falls - f0;
}
console.log((process.argv[2] || 'défaut').padEnd(40), `chutes ${F} · écart des deux poings ${(D / n).toFixed(2)} m · agitation du poing ${S.toFixed(3)} m · poing / tête ${(Y / n).toFixed(2)} m`);
