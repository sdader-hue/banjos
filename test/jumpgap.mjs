// Parcours : peut-on franchir les écarts de la barre et du fil d'un simple saut avec élan (sans s'agripper) ?
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const cases = { barre: { y: 5.0, from: 31.6, edge: 35.0, sec: 3 }, bascule: { y: 5.4, from: 20.3, edge: 25.4, sec: 2 }, fil: { y: 4.6, from: 40.8, edge: 45.2, sec: 4 } };
for (const [name, C] of Object.entries(cases)) { const out = [];
  for (let dx = -0.9; dx <= -0.05; dx += 0.1) {
    const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'p', bot: false, outfit: randomOutfit(Math.random, 'P') }] });
    const h = round.players[0].h, A = round.pk.A; A.t0 = round.t - 1; h.lockT = 0; h.heading = Math.PI / 2; h.respawn({ x: C.from, y: C.y + 0.02, z: 0 }); A.sec = C.sec;
    let jumped = false, res = '?', maxX = 0;
    for (let i = 0; i < 6 * 60; i++) { const t = h.parts.trunk.rb.translation(), inp = h.input; inp.x = 1; inp.z = -t.z; inp.sprint = true; inp.hang = false;
      if (!jumped && t.x > C.edge + dx) { inp.jump = true; jumped = true; } else inp.jump = false;
      sim.tick(1 / 60); tickRound(round, sim, 1 / 60); maxX = Math.max(maxX, t.x);
      if (A.phase !== 'go') { res = 'X'; break; } if (A.sec > C.sec) { res = 'O'; break; } }
    out.push(res === "?" ? res + maxX.toFixed(1) + "/" + h.parts.trunk.rb.translation().y.toFixed(1) + h.state[0] : res);
  }
  console.log(name, 'saut simple :', out.join(''));
}
