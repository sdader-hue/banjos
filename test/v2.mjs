import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init(); CFG.drunk = +(process.argv[2]??0);
for (const k of (process.argv[3]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const sim = new Sim(R); const h = sim.addHuman({ position: { x: 0, y: 0, z: 0 } });
const W = h.mass*CFG.gravity; let mw=0;
for (let i = 0; i < 60*+(process.argv[4]||6); i++) { if (process.argv[5]) h.input.z = 1; sim.tick();
  for (const p of h.list){const w=p.rb.angvel(); mw=Math.max(mw,Math.hypot(w.x,w.y,w.z));}
  if (i%15===0){ const p=h.parts.trunk.rb.translation(); const [L,Rr]=h.legs;
   console.log((i/60).toFixed(2), h.state.padEnd(8), 'tilt', h.debug.tilt.toFixed(0).padStart(3), 'hCom', h.debug.h.toFixed(2), 'pos', p.x.toFixed(2), p.z.toFixed(2), 'load L/R %', (L.loadS/W*100).toFixed(0).padStart(4), (Rr.loadS/W*100).toFixed(0).padStart(4), 'sw', (L.swing?'L':'-')+(Rr.swing?'R':'-'), 'cpOut', (h.debug.cpOut??0).toFixed(2), 'v', (h.debug.speed??0).toFixed(2)); } }
console.log('wmax', mw.toFixed(1), 'falls', h.falls, 'comRest', h.comRest.toFixed(3));
