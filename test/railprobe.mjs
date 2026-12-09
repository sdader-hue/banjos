import R from '@dimforge/rapier3d-compat';
import { Sim, FLOOR } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
CFG.railBreakJ = 1e9;
const pos = (h) => h.parts.trunk.rb.translation();
for (const mode of (process.env.M||'walk,sprint,punched,punch2').split(',')) for (let s=0;s<5;s++) {
  const sim = new Sim(R); const h = sim.addHuman({ position: { x: 1.0, y: FLOOR.h, z: mode.startsWith('punch')?5.7:mode==='sprint'?7.0:6.3 }, seed: 9 + s, heading: Math.PI });
  
  for (let i = 0; i < 40; i++) sim.tick();
  sim.railMax = 0;
  for (let i = 0; i < 3 * 60; i++) {
    if (mode==='walk') { h.input.z=-1; } if (mode==='sprint') { h.input.z=-1; h.input.sprint=true; }
    if (mode==='punched' && i===20) { h.receiveHit('head', {x:0,y:20,z:-200}, h.parts.head.rb.translation(), 10, 0.9); } if (mode==='punch2' && i===20) { h.receiveHit('chest', {x:0,y:10,z:-120}, h.parts.chest.rb.translation(), 6, 0.5); }
    sim.tick(); }
  console.log(mode, s, 'max acc', (sim.railMax||0).toFixed(0), 'y', pos(h).y.toFixed(2));
}
