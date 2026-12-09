// Parcours : taux de réussite de l'agrippement. Un « joueur » court sur le toit C, saute à différents endroits du bord
// (avec ou sans sprint) en maintenant S'agripper dès le saut : a-t-il attrapé la barre ? Idem pour le fil depuis E.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const cases = { barre: { y: 5.0, from: 31.6, edge: 35.0 }, fil: { y: 4.6, from: 40.8, edge: 45.2 } };
for (const [name, C] of Object.entries(cases)) {
  let ok = 0, n = 0; const fails = [];
  for (const sprint of [true, false]) for (let dx = -1.6; dx <= -0.15; dx += 0.15) {
    const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'p', bot: false, outfit: randomOutfit(Math.random, 'P') }] });
    const h = round.players[0].h; round.pk.A.t0 = round.t - 1; h.lockT = 0; h.heading = Math.PI / 2; h.respawn({ x: C.from, y: C.y + 0.02, z: 0 }); round.pk.A.sec = name === 'barre' ? 3 : 4; round.pk.A.relT = -9;
    let jumped = false, got = false, jt = 0;
    for (let i = 0; i < 6 * 60; i++) {
      const t = h.parts.trunk.rb.translation(), inp = h.input; inp.x = 1; inp.z = -t.z; inp.sprint = sprint;
      if (!jumped && t.x > C.edge + dx) { inp.jump = true; jumped = true; jt = sim.time; } else if (jumped) inp.jump = false;
      inp.hang = jumped;
      sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
      if (h.hang) { got = true; break; } if (jumped && sim.time - jt > 1.5) break; if (round.pk.A.phase !== 'go') break;
    }
    n++; if (got) ok++; else fails.push(`${sprint ? 'S' : 'm'}${dx.toFixed(2)}`);
  }
  console.log(`${name} : ${ok}/${n} prises réussies ; ratés : ${fails.join(' ')}`);
}
