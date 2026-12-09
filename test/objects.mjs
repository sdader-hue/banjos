import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { CFG } from '../shared/sim/config.js';
await R.init(); CFG.drunk = +(process.env.D || 0.3);
const log = (...a) => console.log(...a);
// 1) Attraper la bouteille de la table (-4.5,-1.5) : on place le perso à côté
{
  const sim = new Sim(R); const tb = sim.props.find((o) => o.kind === 'bouteille' && Math.hypot(o.home.x + 4.5, o.home.z + 1.5) < 0.5);
  const h = sim.addHuman({ position: { x: tb.home.x + 0.1, y: 0, z: tb.home.z - 0.55 }, heading: 0 });
  for (let i = 0; i < 40; i++) sim.tick();
  let got = false;
  for (let i = 0; i < 30; i++) { h.input.grab = i < 3; sim.tick(); if (h.arms.some((a) => a.hold)) got = true; }
  const arm = h.arms.find((a) => a.hold);
  log('attraper la bouteille sur la table :', got ? `OK (${arm.side === 'L' ? 'main gauche' : 'main droite'}, ${arm.hold.obj.kind})` : 'raté', 'chutes', h.falls);
  // boire
  const e0 = h.energy; h.energy = 20; const d0 = h.dk();
  for (let i = 0; i < 120; i++) { h.input.drink = true; sim.tick(); }
  h.input.drink = false;
  log('boire :', `énergie 20 -> ${h.energy.toFixed(0)}, ivresse ${d0.toFixed(2)} -> ${h.dk().toFixed(2)}, verre vide: ${!arm.hold?.obj.full}`, 'chutes', h.falls);
  // marcher en portant 3 s
  const p0 = h.parts.trunk.rb.translation(); for (let i = 0; i < 180; i++) { h.input.z = -1; sim.tick(); } h.input.z = 0;
  const p1 = h.parts.trunk.rb.translation(); log('marcher en portant :', `${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)} m, tient toujours: ${!!h.arms.find((a) => a.hold)}, chutes ${h.falls}`);
}
// 2) Lancer une bouteille sur quelqu'un à 3 m
for (const c of [0.4, 1]) {
  const sim = new Sim(R); const a = sim.addHuman({ position: { x: 0, y: 0, z: -1.5 }, heading: 0 }); const b = sim.addHuman({ position: { x: 0, y: 0, z: 1.3 }, heading: Math.PI, seed: 9 });
  const bt = sim.props.find((o) => o.kind === 'bouteille' && o.home.y > 1.5); // une bouteille d'étagère, téléportée dans la main
  for (let i = 0; i < 40; i++) sim.tick();
  const arm = a.arms[1]; const hp = sim.handPos(arm); bt.rb.setTranslation({ x: hp.x, y: hp.y - 0.15, z: hp.z + 0.05 }, true); bt.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
  const f = sim.nearestGrabbable(a, arm); sim.grab(a, arm, f);
  for (let i = 0; i < 30; i++) sim.tick();
  const hold = Math.round(c * CFG.slapChargeTime * 60) + 1; let ev = [];
  for (let i = 0; i < 200; i++) { a.input.slapR = i < hold; sim.tick(); ev.push(...sim.events.splice(0)); }
  const hit = ev.find((e) => e.type === 'slap'), br = ev.find((e) => e.type === 'break'), th = ev.find((e) => e.type === 'throw');
  log(`lancer charge ${c} :`, th ? 'lancée' : 'pas lancée', hit ? `touché ${hit.head ? 'tête' : 'corps'} -${hit.dmg} PV` : 'raté', br ? 'bouteille cassée' : '', `cible tombe ${b.falls > 0}`, `lanceur tombe ${a.falls > 0}`);
}
// 3) Porter une chaise
{
  const sim = new Sim(R); const ch = sim.props.find((o) => o.kind === 'chaise');
  const t = ch.rb.translation(); const h = sim.addHuman({ position: { x: t.x + 0.15, y: 0, z: t.z - 0.6 }, heading: 0 });
  for (let i = 0; i < 30; i++) sim.tick();
  const arm = h.arms[1]; const hp = sim.handPos(arm); const f = sim.nearestGrabbable(h, arm) || sim.nearestGrabbable(h, h.arms[0]);
  if (!f) { log('chaise hors de portée'); } else { sim.grab(h, f === sim.nearestGrabbable(h, arm) ? arm : h.arms[0], f);
    let falls = 0; for (let i = 0; i < 300; i++) { h.input.z = i > 60 ? 1 : 0; sim.tick(); }
    log('porter une chaise 5 s :', `tient: ${!!h.arms.find((a) => a.hold)}, chutes ${h.falls}, charge pieds ${((h.legs[0].loadS + h.legs[1].loadS) / ((h.mass + 6) * 9.81) * 100).toFixed(0)}% du poids total`); }
}
