// Quilles : un coureur qui sprinte droit vers le haut de la piste (sans tonneaux) tombe-t-il ? (marche puis sprint, 12 s chacun)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
await R.init();
for (const sprint of [false, true]) for (const lat of [0, 0.5]) {
  let s = 3; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = [0, 1].map((i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'J' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.quilles }); const round = createRound(sim, R, { mode: 'quilles', players, rng });
  round.barrels.length = 0; round.refillT = 1e9;
  const run = round.players.find((r) => r.i !== round.thrower).h; let falls = 0, prev = run.state, causes = [];
  for (let i = 0; i < 60 * 12; i++) { run.input.x = lat * Math.sin(i / 60 * 1.5); run.input.z = 1; run.input.sprint = sprint; run.input.jump = false; run.input.getup = run.state === 'au sol';
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0;
    if (run.state === 'au sol' && prev !== 'au sol') { falls++; causes.push(run.fallCause + '@' + (i / 60).toFixed(1)); } prev = run.state; }
  console.log(sprint ? 'sprint' : 'course ', lat ? 'zigzag' : 'droit ', '· chutes', falls, causes.join(' '), '· z atteint', run.parts.trunk.rb.translation().z.toFixed(1), '· énergie', Math.round(run.energy));
}
