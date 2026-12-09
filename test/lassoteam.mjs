// Lasso cavaliers contre piétons : 8 IA (2 + 6), une manche complète. Événements, fin, scores.
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, modeBotThink, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const seed0 of (process.argv[2] || '3').split(',').map(Number)) {
  let s = seed0; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = Array.from({ length: +(process.argv[3] || 8) }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(rng, 'IA' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.lasso }); const round = createRound(sim, R, { mode: 'lasso', players, rng, mi: seed0 % 3 });
  const ev = {}, t0 = Date.now(), log = [];
  while (!round.over && round.t < 200) {
    for (const r of round.players) modeBotThink(r.h, sim, round, 1 / 60, rng);
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (['lassoCatch', 'lassoValid', 'lassoFree', 'charge', 'teamHit', 'eject', 'horseDown', 'riderKO', 'ropeCut', 'horseCrash', 'horseFall', 'remount', 'pickSwing', 'throw', 'pickThrow', 'riderFall', 'pickBack'].includes(e.type)) ev[e.type] = (ev[e.type] || 0) + 1;
      if (e.type === 'lassoFree') ev['free:' + e.why] = (ev['free:' + e.why] || 0) + 1;
      if (e.type === 'horseFall') log.push(`HF(${e.why})@${round.t.toFixed(1)}`); if (e.type === 'horseCrash') log.push(`CRASH v${e.v.toFixed(1)} (${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)})@${round.t.toFixed(1)}`); if (['eject', 'riderKO', 'horseDown', 'riderFall'].includes(e.type)) log.push(`${e.type}${e.type === 'riderDown' ? '(' + e.cause + ' ' + e.pos.x.toFixed(0) + ',' + e.pos.z.toFixed(0) + ' by' + e.by + ')' : e.J ? '(J' + Math.round(e.J) + ')' : ''}@${round.t.toFixed(1)}`);
      if (e.type === 'teamHit') { (ev.hitJ ||= []).push((e.thrown ? 'L' : '') + e.sub + Math.round(e.J)); } if (e.type === 'charge') (ev.chargeV ||= []).push(+e.v.toFixed(1)); }
    sim.events.length = 0;
  }
  console.log('graine', seed0, 'durée', round.t.toFixed(0), 's (calcul', ((Date.now() - t0) / 1000).toFixed(0), 's)', JSON.stringify(ev));
  console.log('  ', log.join(' '), '→', round.lasso.msg);
  console.log('  ', round.players.map((r) => `${r.name}[${r.team}] ${r.score}${r.out ? ' out' : ''}`).join(' · '));
}
