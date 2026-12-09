// Quilles : une manche d'IA (le lanceur reste sur sa ligne, debout ; chutes des quilles, touches, poussées des tonneaux)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, roundRanking, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const seed = +(process.argv[2] || 1); let s = seed; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: ARENA_OF.quilles }), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'quilles', players, rng, turn: 0 });
const th = round.players.find((r) => r.i === round.thrower).h; let zdev = 0, thFall = 0, Js = [], hitFalls = 0, falls = 0;
const prevSt = new Map();
while (!round.over) { for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  const p = th.parts.trunk.rb.translation(); zdev = Math.max(zdev, Math.abs(p.z - th.railZ)); if (th.state === 'au sol') thFall++;
  for (const e of sim.events) if (e.type === 'slap' && e.projectile) Js.push(Math.round(e.J)); sim.events.length = 0;
  for (const r of round.players) { if (r.h === th) continue; const st = r.h.state; if (st === 'au sol' && prevSt.get(r) !== 'au sol') { falls++; if (sim.time - (r.h.lastHitT ?? -9) < 1) hitFalls++; } prevSt.set(r, st); } }
const st = round.players.find((r) => r.h === th).stats;
console.log('fin à', round.t.toFixed(1), 's · gagnant', round.winner, round.reachedBy || '', '· classement', JSON.stringify(roundRanking(round).slice(0,3).map((r) => [r.name, Math.round(r.score)]))); console.log('lanceur : écart max à sa ligne', zdev.toFixed(2), 'm · images au sol', thFall, '· lancers', st.throws, '· touches', st.hits || 0);
console.log('quilles : chutes', falls, '(dont après un tonneau', hitFalls + ') · poussée des tonneaux J moy', Js.length ? Math.round(Js.reduce((a, b) => a + b, 0) / Js.length) : '-', 'max', Js.length ? Math.max(...Js) : '-', '· atteint le lanceur', round.reaches || 0);
