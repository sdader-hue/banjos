import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = 0;
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity; const [L,Rr]=h.legs;
const log = {}; const orig = h.applyJoint.bind(h);
h.applyJoint = (j, tq, dt) => { (log[j.name] ||= []).push(tq); orig(j,tq,dt); };
for (let i=0;i<60;i++) sim.tick();
const kang=(l)=>M.qlog(M.qmul(M.qconj(l.thigh.rb.rotation()), l.shin.rb.rotation())).x;
for (let i = 0; i < 45; i++) { h.input.z = 0.5; for (const k in log) log[k]=[]; sim.tick();
  if (i>=22) { const f=(n)=> (log[n]||[]).map(t=>t.x.toFixed(0)+'/'+t.y.toFixed(0)+'/'+t.z.toFixed(0)).slice(0,3).join(' ');
   console.log((i/60+1).toFixed(3), 'sw', (L.swing?'L':'-')+(Rr.swing?'R':'-')+(h.transfer?'T':' '), 'wR', Rr.w.toFixed(2), 'cR', +Rr.contact, 'ldR', (Rr.loadS/W).toFixed(2), 'kR', kang(Rr).toFixed(2), 'Ry', Rr.foot.rb.translation().y.toFixed(3), '| shinR', f('shinR'), '| thighR', f('thighR'), '| footR', f('footR'), '| thighL', f('thighL')); } }
