import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const C = { y: 5.4, from: 20.8, edge: 25.4, sec: 2 }, vxT = +(process.argv[2] || 1), vyT = +(process.argv[3] || 0);
const sim = new Sim(R, { arena: 'town' }), round = createRound(sim, R, { mode: 'parkour', players: [{ id: 'p', bot: false, outfit: randomOutfit(Math.random, 'P') }] });
const h = round.players[0].h, A = round.pk.A; A.t0 = round.t - 1; h.lockT = 0; h.heading = Math.PI / 2; h.respawn({ x: C.from, y: C.y + 0.02, z: 0 }); A.sec = C.sec;
let jumped = false, g = null, r = -9;
for (let i = 0; i < 6 * 60; i++) {
  const t = h.parts.trunk.rb.translation(), inp = h.input, vv = h.parts.trunk.rb.linvel(); inp.x = 1; inp.z = -t.z; inp.sprint = true;
  if (!jumped && t.x > C.edge - 0.4) { inp.jump = true; jumped = true; } else inp.jump = false;
  if (h.hang && g === null) g = sim.time;
  if (h.hang && sim.time - g > 0.15 && vv.x > vxT && vv.y > vyT) { r = sim.time; g = null; }
  if (!h.hang) g = null;
  inp.hang = jumped && sim.time - r > 0.12;
  if (h.hang) inp.x = vv.x > 0 ? 1 : -1;
  sim.tick(1 / 60); tickRound(round, sim, 1 / 60);
  if (jumped && i % 3 === 0) { const sh = h.jointWorld(h.arms[0].shoulder), hp = h.arms[0].hand.rb.translation(); console.log(sim.time.toFixed(2), h.state, h.hang ? 'H' + h.hang.bar : '-', 'in', inp.hang ? 1 : 0, 'tr', t.x.toFixed(2), t.y.toFixed(2), 'v', vv.x.toFixed(1), vv.y.toFixed(1), 'sh', sh.x.toFixed(2), sh.y.toFixed(2), 'hand', hp.x.toFixed(2), hp.y.toFixed(2), A.hint ? `d${A.hint.d.toFixed(2)}${A.hint.can ? '+' : ''} b${A.hint.bar}` : '', A.reachT?.toFixed(2) ?? ''); }
  if (A.phase !== 'go' || A.sec > C.sec) break;
}
