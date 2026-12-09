// Parcours : fenêtre de lâcher. Un « joueur » court, saute, s'agrippe, puis lâche après un délai donné (en poussant le
// balancement vers l'avant) : arrive-t-il sur le toit suivant ? (barre C→D et fil E→F)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const cases = { barre: { y: 5.4, from: 20.8, edge: 25.4, sec: 2 }, fil: { y: 5.4, from: 38.4, edge: 42.8, sec: 4 } };
for (const [name, C] of Object.entries(cases)) {
  const out = [];
  for (let delay = 0; delay <= 3.0; delay += 0.1) {
    const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'p', bot: false, outfit: randomOutfit(Math.random, 'P') }] });
    const h = round.players[0].h, A = round.pk.A; A.t0 = round.t - 1; h.lockT = 0; h.heading = Math.PI / 2; h.respawn({ x: C.from, y: C.y + 0.02, z: 0 }); A.sec = C.sec;
    let jumped = false, gT = null, res = '?';
    for (let i = 0; i < 8 * 60; i++) {
      const t = h.parts.trunk.rb.translation(), inp = h.input; inp.x = 1; inp.z = -t.z; inp.sprint = true;
      if (!jumped && t.x > C.edge - 0.5) { inp.jump = true; jumped = true; } else inp.jump = false;
      if (h.hang && gT === null) gT = sim.time;
      inp.hang = jumped && (gT === null || sim.time - gT < delay);
      if (h.hang) inp.x = h.parts.trunk.rb.linvel().x > 0 ? 1 : -1;   // pomper : pousser dans le sens du mouvement
      sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
      if (A.phase !== 'go') { res = 'X'; break; }
      if (A.sec > C.sec) { res = 'O'; break; }
    }
    out.push(gT === null ? '-' : res);
  }
  console.log(`${name} : lâcher après 0 à 3 s (pas 0,1 s) → ${out.join('')}   (O réussi, X chute, - pas de prise)`);
}
