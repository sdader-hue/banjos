// Mobilier destructible : chaise lancée, perso projeté contre une table, marche contre une chaise (ne casse pas), coups de pied
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init();
const res = {};
const inc = (k, v = 1) => (res[k] = (res[k] || 0) + v);
for (let s = 0; s < 6; s++) {
  // 1) chaise lancée contre un mur à 12 m/s
  { const sim = new Sim(R); for (let i = 0; i < 130; i++) sim.tick(); const ch = sim.props.find((o) => o.kind === 'chaise');
    ch.rb.setTranslation({ x: 0, y: 1.2, z: 3 }, true); ch.rb.setLinvel({ x: 0, y: 1, z: -(10 + s) }, true);
    for (let i = 0; i < 90; i++) sim.tick(); if (ch.removed) inc('chaise lancée cassée'); inc('chaise lancée'); inc('débris', sim.debris.length); }
  // 2) un perso projeté contre une table (gros coup)
  { const sim = new Sim(R); const tb = sim.props.find((o) => o.kind === 'table' && Math.abs(o.rb.translation().x - 4.8) < 0.1);
    const tp = tb.rb.translation(); const h = sim.addHuman({ position: { x: tp.x - 1.0, y: 0, z: tp.z }, heading: Math.PI / 2, seed: 3 + s });
    for (let i = 0; i < 130; i++) sim.tick();
    h.receiveHit('chest', { x: 280 + s * 20, y: 30, z: 0 }, h.parts.chest.rb.translation(), 5, 0.9);
    for (let i = 0; i < 90; i++) sim.tick(); if (tb.removed) inc('table cassée par un corps projeté'); inc('corps projeté');
    // chaîne : d'autres meubles cassés dans la foulée
    inc('meubles cassés en tout', sim.events.filter((e) => e.type === 'furnBreak').length); }
  // 3) marcher contre une chaise : ne casse pas, ne fait pas tomber
  { const sim = new Sim(R); const ch = sim.props.find((o) => o.kind === 'chaise'); const cp = ch.rb.translation();
    const h = sim.addHuman({ position: { x: cp.x - 2.0, y: 0, z: cp.z }, heading: Math.PI / 2, seed: 7 + s }); for (let i = 0; i < 130; i++) sim.tick();
    const f0 = h.falls; let past = false;
    for (let i = 0; i < 240; i++) { h.input.x = 1; h.input.z = 0; sim.tick(); if (h.parts.trunk.rb.translation().x > cp.x + 0.8) past = true; }
    inc('marche dans une chaise'); if (!ch.removed) inc('chaise intacte'); if (h.falls === f0) inc('sans chute'); if (past) inc('passé au-delà'); }
}
console.log(JSON.stringify(res));
