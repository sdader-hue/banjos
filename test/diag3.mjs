import R from '@dimforge/rapier3d-compat';
import * as M from '../shared/sim/math.js';
import { JOINTS } from '../shared/sim/config.js';
import { Humanoid } from '../shared/sim/humanoid.js';
await R.init();
// Ragdoll suspendu en l'air (bassin fixé) : uniquement PD vers la pose de repos
const mode = process.argv[2] || 'pd';
const world = new R.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1/120;
const h = new Humanoid(R, world, { position: { x: 0, y: 0.5, z: 0 } });
h.parts.pelvis.rb.setBodyType(R.RigidBodyType.Fixed, true);
let mw = 0;
for (let i = 0; i < 240; i++) {
  if (mode !== 'none') for (const j of h.joints) { if (mode==='noankle' && j.type==='ankle') continue; if (process.env.ONLY && !process.env.ONLY.split(',').includes(j.type)) continue;
    const jp = JOINTS[j.type]; const w = 6.283*jp.f*(+process.env.FS||1); const kp = j.ieff*w*w, kd = 2*jp.z*j.ieff*w;
    const e = M.qlog(M.qmul(M.qmul(j.parent.rb.rotation(), M.qid()), M.qconj(j.child.rb.rotation())));
    const wp = j.parent.rb.angvel(), wc = j.child.rb.angvel();
    let tq = { x: kp*e.x - kd*(wc.x-wp.x), y: kp*e.y - kd*(wc.y-wp.y), z: kp*e.z - kd*(wc.z-wp.z) };
    tq = M.vclampLen(tq, jp.max);
    j.child.rb.applyTorqueImpulse(M.vscale(tq, 1/120), true); if (!process.env.NOREACT) j.parent.rb.applyTorqueImpulse(M.vscale(tq, -1/120), true);
  }
  world.step();
  for (const p of h.list) { if (process.env.ONLY && p.name.startsWith('foot') && !process.env.ONLY.includes('ankle')) continue; const w = p.rb.angvel(); mw = Math.max(mw, Math.hypot(w.x,w.y,w.z)); }
}
console.log(mode, 'wmax', mw.toFixed(2));
for (const j of h.joints) console.log(j.name, j.type, 'ieff', j.ieff.toFixed(4), 'err', M.vlen(M.qlog(M.qmul(M.qconj(j.parent.rb.rotation()), j.child.rb.rotation()))).toFixed(3));
