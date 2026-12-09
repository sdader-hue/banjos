import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init(); globalThis.DBG_AVOID = (r, a, best, lane) => { if (r.s > +(process.env.A || 440) && r.s < +(process.env.B || 470)) console.log("AV s", r.s.toFixed(1), "lat", r.lat.toFixed(2), JSON.stringify(a.map((o) => [+o.ds.toFixed(1), +o.lat.toFixed(2)])), "->", best.toFixed(2), "voie", lane.toFixed(2)); };
let s = 3; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const [a, b] = (process.argv[2] || '85-105').split('-').map(Number);
const sim = new Sim(R, { arena: ARENA_OF.mine }), players = [{ id: 'ia0', bot: true, outfit: randomOutfit(rng, 'IA0') }];
const round = createRound(sim, R, { mode: 'mine', players, rng }); const r = round.players[0], C = r.cart, T = sim.track;
while (!round.over && round.t < 120) { modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  for (const e of sim.events) if (e.type === 'eject') console.log('   ÉJECTION', e.why, e.s.toFixed(1)); sim.events.length = 0;
  if (r.s > a && r.s < b) { const v = C.o.rb.linvel(), A = T.at(r.s); console.log(r.s.toFixed(1), 'lat', r.lat.toFixed(2), 'v', C.speed.toFixed(1), 'vy', v.y.toFixed(2), 'roues', [0, 1, 2, 3].map((k) => C.vc.wheelIsInContact(k) ? 1 : 0).join(''), 'err', r.h.seat?.err?.toFixed(2), 'k', A.k.toFixed(3), 'w', A.w.toFixed(1), 'pente', (T.Y[Math.floor(r.s)] - T.Y[Math.floor(r.s) + 1]).toFixed(3), 'frein', C.input.brake.toFixed(1), 'susp', [0,1,2,3].map((k) => (C.vc.wheelSuspensionLength(k) ?? -1).toFixed(2)).join('/'), 'pitch', (() => { const q = C.o.rb.rotation(); const f = { y: 2 * (q.y * q.z - q.w * q.x) }; return (Math.asin(f.y) * 57.3).toFixed(0); })()); }
  if (r.s > b + 2) break; }
