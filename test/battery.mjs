import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
for (const k of (process.argv[2]||'').split(',').filter(Boolean)) { const [a,b]=k.split('='); CFG[a]=+b; }
const out=[]; const W=()=>0;
for (const drunk of [0,0.6]) { CFG.drunk=drunk; const row=[];
 for (const imp of [25,45,70,110,200]) { let falls=0, n=0;
  for (const ang of [0,90,180,270]) { const sim=new Sim(R); const h=sim.addHuman({position:{x:0,y:0,z:0},seed:ang+3}); for(let i=0;i<60;i++) sim.tick(); const f0=h.falls; h.push({x:Math.sin(ang*Math.PI/180)*imp,y:0,z:Math.cos(ang*Math.PI/180)*imp}); for(let i=0;i<150;i++) sim.tick(); if(h.falls>f0) falls++; n++; }
  row.push(imp+':'+falls+'/'+n); }
 out.push('push d'+drunk+' '+row.join(' ')); }
for (const drunk of [0,0.6,1]) { CFG.drunk=drunk; let tf=0, td=0, ld=[0,0];
 for (let s=0;s<3;s++){ const sim=new Sim(R); const h=sim.addHuman({position:{x:0,y:0,z:0},seed:s+11}); let maxImb=0; for(let i=0;i<600;i++){ sim.tick(); } tf+=h.falls; const p=h.parts.trunk.rb.translation(); td+=Math.hypot(p.x,p.z); }
 out.push(`idle10s d${drunk}: chutes ${tf}/3 dérive moy ${(td/3).toFixed(2)}m`); }
for (const drunk of [0,0.6,1]) { CFG.drunk=drunk; let tf=0, dist=0;
 for (let s=0;s<3;s++){ const sim=new Sim(R); const h=sim.addHuman({position:{x:0,y:0,z:-5},seed:s+21}); for(let i=0;i<30;i++) sim.tick(); const p0=h.parts.trunk.rb.translation(); for(let i=0;i<360;i++){ h.input.z=1; sim.tick(); } const p1=h.parts.trunk.rb.translation(); tf+=h.falls; dist+=p1.z-p0.z; }
 out.push(`walk6s d${drunk}: chutes ${tf}/3 distance moy ${(dist/3).toFixed(2)}m`); }
console.log(out.join('\n'));
