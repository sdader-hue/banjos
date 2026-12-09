// Quilles : une manche d'IA (le lanceur reste sur sa ligne, debout ; chutes des quilles, touches, poussées des tonneaux)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
const seed = +(process.argv[2] || 1); let s = seed; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const sim = new Sim(R, { arena: ARENA_OF.quilles }), players = Array.from({ length: 6 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
const round = createRound(sim, R, { mode: 'quilles', players, rng, turn: 0 });
const th = round.players.find((r) => r.i === round.thrower).h; let zdev = 0, thFall = 0, Js = [], hitFalls = 0, falls = 0;
const prevSt = new Map();
let fr = 0; while (!round.over && round.t < 120) { fr++; if (fr % 300 === 0) { const p = th.parts.trunk.rb.translation(), b = th.bot; console.log(round.t.toFixed(1), "x", p.x.toFixed(2), "z", p.z.toFixed(2), "cible", b.tgt ? b.tgt.rb.translation().x.toFixed(2) : "-", "push", b.push ? b.push.t.toFixed(2) : "-", "état", th.state, "lancers", round.players.find((r) => r.h === th).stats.throws, "prêts", round.barrels.filter((o) => !o.removed && !o.rolled).length, "total", round.barrels.length); } for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng); sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
  const p = th.parts.trunk.rb.translation(); zdev = Math.max(zdev, Math.abs(p.z - th.railZ)); if (th.state === 'au sol') thFall++;
  for (const e of sim.events) if (e.type === 'slap' && e.projectile) Js.push(Math.round(e.J)); sim.events.length = 0;
  for (const r of round.players) { if (r.h === th) continue; const st = r.h.state; if (st === 'au sol' && prevSt.get(r) !== 'au sol') { falls++; if (sim.time - (r.h.lastHitT ?? -9) < 1) hitFalls++; } prevSt.set(r, st); } }
const st = round.players.find((r) => r.h === th).stats;
console.log('lanceur : écart max à sa ligne', zdev.toFixed(2), 'm · images au sol', thFall, '· lancers', st.throws, '· touches', st.hits || 0);
console.log('quilles : chutes', falls, '(dont après un tonneau', hitFalls + ') · poussée des tonneaux J moy', Js.length ? Math.round(Js.reduce((a, b) => a + b, 0) / Js.length) : '-', 'max', Js.length ? Math.max(...Js) : '-', '· atteint le lanceur', round.reaches || 0);
