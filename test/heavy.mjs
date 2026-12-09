// Gros meubles : saisir d'un appui, marcher avec, lancer pour de bon
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import * as M from '../shared/sim/math.js';
await R.init();
const kinds = (process.env.K || 'banquette,tonneau,malle,mange-debout,fût,table,chaise,tabouret').split(',');
for (const kind of kinds) {
  const sim = new Sim(R, { noStage: true });
  const o = sim.props.find((p) => p.kind === kind && !p.fixed); if (!o) { console.log(kind, 'absent'); continue; }
  if (process.env.OPEN) { o.rb.setTranslation({ x: 0, y: 0.02, z: 1.5 }, true); o.rb.setRotation(o.homeQ, true); for (let i = 0; i < 30; i++) sim.tick(); }
  const op = o.rb.translation();
  // on place le perso juste devant l'objet, face à lui
  const ang = Math.atan2(-op.x, -op.z), d = 0.75 + (sim.bbox(o).max[0] + sim.bbox(o).max[2]) * 0.25;
  const h = sim.addHuman({ position: { x: op.x + Math.sin(ang) * d, y: op.y > 0.5 ? op.y : 0, z: op.z + Math.cos(ang) * d }, heading: ang + Math.PI, seed: 5 });
  for (let i = 0; i < 50; i++) sim.tick();
  const f0 = h.falls;
  h.input.grab = true; sim.tick(); h.input.grab = false; for (let i = 0; i < 20; i++) sim.tick();
  if (h.carry?.obj !== o) { console.log(kind.padEnd(13), '❌ pas saisi', h.drag ? '(traîné)' : '', h.arms.some((a) => a.hold?.obj === o) ? '(à une main)' : ''); continue; }
  // marcher 2 s vers le centre de la salle
  const t0 = { ...h.parts.trunk.rb.translation() }, toC = Math.atan2(-t0.x, -t0.z);
  if (process.env.SLOW) { const y0 = h.heading; let dd = toC - y0; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); for (let i = 0; i < 60; i++) { h.input.aimYaw = y0 + dd * (i / 60); sim.tick(); } }
  for (let i = 0; i < 120; i++) { h.input.x = Math.sin(toC); h.input.z = Math.cos(toC); h.input.aimYaw = toC; sim.tick(); if (process.env.V && i % 10 === 0) { const t = h.parts.trunk.rb.translation(), op = o.rb.translation(); const C = h.carry; let err = -1; if (C) { const ch = h.parts.chest.rb; const want = M.vadd(ch.translation(), M.qrot(ch.rotation(), C.anchor)); const b = sim.bbox(o); const ctr = { x: (b.min[0] + b.max[0]) / 2, y: (b.min[1] + b.max[1]) / 2, z: (b.min[2] + b.max[2]) / 2 }; const cur = M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), ctr)); err = M.vlen(M.vsub(want, cur)); } console.log('   marche', i, h.state, 'err', err.toFixed(2), 'tronc incl.', (1 - 2 * ((h.parts.chest.rb.rotation().x) ** 2 + (h.parts.chest.rb.rotation().z) ** 2)).toFixed(2), h.fallCause || '', 'bassin y', t.y.toFixed(2), 'objet', op.x.toFixed(2), op.y.toFixed(2), op.z.toFixed(2), 'contacts', sim.world.contactPairsWith ? '' : ''); } }
  const t1 = h.parts.trunk.rb.translation(), walked = Math.hypot(t1.x - t0.x, t1.z - t0.z);
  h.input.x = h.input.z = 0;
  // charger 0,8 s puis lâcher = lancer
  h.input.attack = true; for (let i = 0; i < 48; i++) { sim.tick(); if (process.env.V && i % 8 === 0) console.log('   charge', i, h.state, h.carry?.phase, (h.carry?.c ?? 0).toFixed(2), h.fallCause || '', 'énergie', h.energy.toFixed(0)); } h.input.attack = false;
  if (o.removed) { console.log(kind, 'cassé'); continue; }
  let vmax = 0, thrown = false; const p0 = { ...o.rb.translation() };
  for (let i = 0; i < 90; i++) { sim.tick(); if (o.removed) break; if (process.env.V && i % 10 === 0) console.log('   après', i, h.state, h.carry?.phase, h.fallCause || ''); if (!o.heldBy) { thrown = true; const v = o.rb.linvel(); vmax = Math.max(vmax, Math.hypot(v.x, v.y, v.z)); } }
  const p1 = o.removed ? p0 : o.rb.translation();
  console.log(kind.padEnd(13), `${o.mass} kg · saisi ✔ · marche ${walked.toFixed(2)} m en 2 s · lancé ${thrown ? '✔' : '❌'} · ${vmax.toFixed(1)} m/s · parti à ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} m · chutes ${h.falls - f0}`);
}
