// Lasso : un cavalier « joueur » (pas d'IA) qui galope en rond dans l'enclos, face à l'IA. Quand tombe-t-il, et à cause de quoi ?
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
import { BOT_THROW } from '../shared/game/lasso.js';
if (process.env.OLD) Object.assign(BOT_THROW, { start: 0, gap: 0, cd: 0, cdRand: 0, rate: 0.35, yawErr: 0.04, pitchErr: 0, melee: 0 });
for (const seed0 of (process.argv[2] || '3,5,7').split(',').map(Number)) {
  let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.lasso }); const round = createRound(sim, R, { mode: 'lasso', players, rng, mi: seed0 % 3 });
  const me = round.players.find((r) => r.team === 'cav'); me.h.isBot = false;
  const ev = { throws: 0, thrownHits: 0, hits: 0 }, falls = [];
  while (!round.over && round.t < +(process.argv[3] || 60)) {
    for (const r of round.players) if (r !== me) modeBotThink(r.h, sim, round, 1 / 60, rng);
    me.h.input.cart = process.env.IDLE ? {} : { push: me.horse.speed < 6 ? 1 : 0, steer: 0.45, brake: 0 };
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'pickThrow' && sim.humans[e.who] !== me.h) ev.throws++;
      if (e.type === 'teamHit' && (e.victim === me.h.index || e.who === me.h.index || e.to === me.h.index)) { ev.hits++; if (e.thrown) ev.thrownHits++; }
      if ((e.type === 'eject' || e.type === 'riderFall') && e.who === me.h.index) falls.push(`${e.type}(${e.why || e.cause || ''})@${round.t.toFixed(1)}`); }
    sim.events.length = 0;
  }
  console.log('graine', seed0, 'lancers IA', ev.throws, 'coups reçus', ev.hits, '(dont lancers', ev.thrownHits + ')', 'chutes:', falls.join(' ') || 'aucune', '→', round.over ? round.lasso.msg : 'en cours');
}
