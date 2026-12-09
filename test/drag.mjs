// Objets lourds : traîner une table / le piano, puis la pousser d'un geste vers un adversaire
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
for (const [kind, gest] of [['table', { amp: 1, speed: 1 }], ['table', { amp: 0.3, speed: 0.3 }], ['piano', { amp: 1, speed: 1 }], ['fût', { amp: 0.8, speed: 0.8 }], ['mange-debout', { amp: 1, speed: 1 }]]) {
  const sim = new Sim(R); const o = sim.props.find((p) => p.kind === kind);
  const op = o.rb.translation();
  // le joueur se place devant l'objet, côté salle (vers le centre)
  const dx = -op.x, dz = -op.z, dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
  const a = sim.addHuman({ position: { x: op.x + ux * 1.05, y: 0, z: op.z + uz * 1.05 }, heading: Math.atan2(-ux, -uz), seed: 2 });
  for (let i = 0; i < 40; i++) sim.tick();
  for (let i = 0; i < 25; i++) { a.input.grab = true; sim.tick(); } a.input.grab = false; sim.tick();
  const got = !!a.drag;
  // reculer en traînant 2 s
  const p0 = { ...o.rb.translation() };
  for (let i = 0; i < 120; i++) { a.input.x = ux; a.input.z = uz; a.input.aimYaw = Math.atan2(-ux, -uz); sim.tick(); }
  a.input.x = a.input.z = 0; for (let i = 0; i < 20; i++) sim.tick();
  const p1 = { ...o.rb.translation() }, moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  // une cible de l'autre côté ? on pousse l'objet vers le centre de la salle
  const tp = { x: p1.x + ux * 0 - ux * 0, z: 0 };
  const b = sim.addHuman({ position: { x: p1.x - ux * 2.2, y: 0, z: p1.z - uz * 2.2 }, heading: 0, seed: 9 });
  for (let i = 0; i < 30; i++) sim.tick();
  const stillDrag = !!a.drag;
  // geste : on pousse dans la direction opposée à nous (vers la cible)
  a.input.shove = { x: -ux, z: -uz, ...gest }; const ev = [];
  for (let i = 0; i < 150; i++) { sim.tick(); for (const e of sim.events.splice(0)) if (e.type === 'shoveObj' || (e.type === 'slap' && e.projectile)) ev.push(e.type === 'shoveObj' ? `poussée ${e.J.toFixed(0)} N·s` : `touche (puissance ${e.power.toFixed(2)})`); }
  const p2 = o.rb.translation();
  console.log(`${kind.padEnd(13)} geste ${gest.amp}/${gest.speed} | agrippé ${got} | traîné de ${moved.toFixed(2)} m en reculant 2 s | ${ev.join(', ')} | l'objet part à ${Math.hypot(p2.x - p1.x, p2.z - p1.z).toFixed(2)} m | cible tombe ${b.falls > 0} | pousseur tombe ${a.falls > 0}`);
}
