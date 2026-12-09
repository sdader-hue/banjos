// Parcours : barres (ou fils) en série. Le « joueur » s'agrippe ; à chaque prise il attend d s, lâche un instant (0,12 s)
// et ré-appuie aussitôt : il attrape la suivante si elle passe à portée. Arrive-t-il sur le toit ?
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const which of ['barre', 'fil']) {
  const C = which === 'barre' ? { y: 5.4, from: 20.8, edge: 25.4, sec: 2 } : { y: 4.6, from: 40.8, edge: 45.2, sec: 4 };
  let row = '';
  for (const [vxT, vyT] of [[0.5, 0], [1, 0], [1.5, 0], [2, 0], [1, 0.5], [1.5, 0.5], [2, 0.5], [1, 1], [1.5, 1], [2.5, 0], [0.5, -0.5], [1.5, -0.5]]) {
    const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'p', bot: false, outfit: randomOutfit(Math.random, 'P') }] });
    const h = round.players[0].h, A = round.pk.A; A.t0 = round.t - 1; h.lockT = 0; h.heading = Math.PI / 2; h.respawn({ x: C.from, y: C.y + 0.02, z: 0 }); A.sec = C.sec;
    let jumped = false, g = null, r = -9, res = '?', grabs = 0;
    for (let i = 0; i < 10 * 60; i++) {
      const t = h.parts.trunk.rb.translation(), inp = h.input; inp.x = 1; inp.z = -t.z; inp.sprint = true;
      if (!jumped && t.x > C.edge - 0.4) { inp.jump = true; jumped = true; } else inp.jump = false;
      if (h.hang && g === null) { g = sim.time; grabs++; }
      const vv = h.parts.trunk.rb.linvel(); if (h.hang && sim.time - g > 0.15 && vv.x > vxT && vv.y > vyT) { r = sim.time; g = null; }
      if (!h.hang) g = null;
      inp.hang = jumped && sim.time - r > 0.12;
      if (h.hang) inp.x = h.parts.trunk.rb.linvel().x > 0 ? 1 : -1;
      sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
      if (A.phase !== 'go') { res = String(grabs); break; }
      if (A.sec > C.sec) { res = 'O'; break; }
    }
    row += res;
  }
  console.log(which, ': lâcher quand vx>…, vy>… (12 réglages) →', row, '(O réussi ; sinon nombre de prises avant la chute)');
}
