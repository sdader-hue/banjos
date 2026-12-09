// Sélection contextuelle : verre plein près du comptoir, gros mobilier ailleurs
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
const sim = new Sim(R); for (let i = 0; i < 30; i++) sim.tick();
const full = sim.props.filter((o) => o.full && o.kind !== 'bouteille' && !o.heldBy);
const res = { comptoir: [0, 0], salle: [0, 0], salleObjets: {} };
// 1) devant chaque verre plein posé sur le comptoir : on se place côté salle, à 0,6 m du verre
for (const g of full) { const p = g.rb.translation(); if (p.y < 0.9) continue;
  const h = sim.addHuman({ position: { x: p.x, y: 0, z: p.z - 0.75 }, heading: 0, seed: 3 }); for (let i = 0; i < 20; i++) sim.tick();
  const o = sim.pickObject(h); if (process.env.D && !(o && o.full && o.kind !== 'bouteille')) console.log('COMPTOIR', g.kind, p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), 'près', sim.nearCounter(h), 'choisi', o?.kind, 'dist', (() => { const t = h.parts.trunk.rb.translation(); return Math.hypot(p.x - t.x, p.z - t.z).toFixed(2); })(), h.state); res.comptoir[1]++; if (o && o.full && o.kind !== 'bouteille') res.comptoir[0]++; sim.removeHuman ? sim.removeHuman(h) : h.respawn({ x: 0, y: -50, z: 0 }); }
// 2) dans la salle, à côté de chaque table / chaise / tabouret / tonneau
for (const b of sim.props.filter((o) => ['table', 'chaise', 'tabouret', 'tonneau'].includes(o.kind)).slice(0, 14)) { const p = b.rb.translation();
  for (const [dx, dz, hd] of [[0, -1.0, 0], [-1.0, 0, Math.PI / 2]]) {
    const h = sim.addHuman({ position: { x: p.x + dx, y: 0, z: p.z + dz }, heading: hd, seed: 5 }); for (let i = 0; i < 20; i++) sim.tick();
    if (sim.nearCounter(h)) { h.respawn({ x: 0, y: -50, z: 0 }); continue; }
    const o = sim.pickObject(h); if (o && o.mass < 2 && process.env.D) { const t = h.parts.trunk.rb.translation(), q = b.rb.translation(), bb = sim.bbox(b), r = Math.max(bb.max[0], -bb.min[0], bb.max[2], -bb.min[2]); console.log(b.kind, b.broken, 'd centre', Math.hypot(q.x - t.x, q.z - t.z).toFixed(2), 'r', r.toFixed(2), 'tenu', !!b.heldBy, 'drag', !!b.drag, 'masse', b.mass, 'choisi', o.kind, 'cap', h.heading.toFixed(2), 'front', (((q.x - t.x) * Math.sin(h.heading) + (q.z - t.z) * Math.cos(h.heading)) / Math.hypot(q.x - t.x, q.z - t.z)).toFixed(2), 'état', h.state); } res.salle[1]++; if (o && o.mass >= 2) res.salle[0]++; res.salleObjets[o?.kind || 'rien'] = (res.salleObjets[o?.kind || 'rien'] || 0) + 1; h.respawn({ x: 0, y: -50, z: 0 }); } }
console.log('près du comptoir : verre plein choisi', res.comptoir.join('/'), '· dans la salle : gros objet choisi', res.salle.join('/'), JSON.stringify(res.salleObjets));
