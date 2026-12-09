import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
import * as M from '../shared/sim/math.js';
await R.init(); CFG.drunk = 0;
for (const k of (process.argv[2]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity;
for (let i=0;i<60;i++) sim.tick();
const [L,Rr]=h.legs;
// force R en l'air sur place, CdM doit d'abord passer sur L
h.stepTarget = (leg) => { const f = leg.swing.start; return { x: f.x, z: f.z }; };
const orig = h.startSwing.bind(h);
Rr.swing = { t: 0, T: 1e9, start: { x: -0.10, z: 0.05 }, noise: {x:0,z:0} };
for (let i = 0; i < 60*3; i++) { Rr.swing.t = 0.5*0.38; Rr.swing.T = 0.38*100; sim.tick();
  if (i%6===0){ const c=h.com(); const fl=L.foot.rb.translation(), fr=Rr.foot.rb.translation(); const kL=M.qlog(M.qmul(M.qconj(L.thigh.rb.rotation()), L.shin.rb.rotation())).x;
   console.log((i/60).toFixed(2), h.state.slice(0,5), 'tilt', h.debug.tilt.toFixed(0), 'h', h.debug.h.toFixed(2), 'com', c.p.x.toFixed(2), c.p.z.toFixed(2), 'L', fl.x.toFixed(2), fl.y.toFixed(3), fl.z.toFixed(2), 'R', fr.x.toFixed(2), fr.y.toFixed(2), fr.z.toFixed(2), 'ld', (L.loadS/W).toFixed(2), (Rr.loadS/W).toFixed(2), 'kneeL', kL.toFixed(2), 'wL', L.w.toFixed(2)); } }
