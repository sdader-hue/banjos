// Diagnostic : un personnage commandé comme le joueur (sprint vers l'adversaire, clic à 1,7 m) atteint-il les mêmes
// scores que les IA ? Score = élan × poussée, sans aucun bonus propre aux IA.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
await R.init();
for (const drunk of [0, 0.6, 1.2]) { const res = [];
  for (const dist of [4, 6, 8]) {
    const sim = new Sim(R, { arena: 'town' }), a = sim.addHuman({ position: { x: 20, y: 0, z: 12 - dist }, heading: 0, seed: 3 }), b = sim.addHuman({ position: { x: 20, y: 0, z: 12 }, heading: Math.PI, seed: 4 });
    a.role = 'player'; b.role = 'fighter'; a.drunkExtra = drunk; let J = 0, diag = null;
    for (let i = 0; i < 240 && !J; i++) { const p = a.parts.trunk.rb.translation(), q = b.parts.trunk.rb.translation(), d = Math.hypot(q.x - p.x, q.z - p.z);
      a.input.x = (q.x - p.x) / d; a.input.z = (q.z - p.z) / d; a.input.sprint = true; a.input.aimYaw = Math.atan2(q.x - p.x, q.z - p.z); a.input.attack = process.argv[2] === 'hold' ? d < 2.4 : d < 1.7 && !a._tapped; if (a.input.attack) a._tapped = 1; a.energy = 100;
      sim.tick(1 / 60); for (const e of sim.events) if (e.from === a.index && e.J) { J = e.J; diag = e.diag; } sim.events.length = 0; }
    res.push(`${dist} m d'élan : ${Math.round(J)}${diag ? ` (charge ${Math.round(diag['part de la charge'] || 0)} + élan ${Math.round(diag['part de l’élan'] || 0)}, ×${(diag['force (ivresse)'] || 1).toFixed(2)})` : ''}`); }
  console.log(`ivresse +${drunk} :`, res.join(' · '));
}
