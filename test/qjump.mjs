// Quilles : un coureur peut-il sauter par-dessus un tonneau qui roule vers lui ? (hauteur des pieds pendant le saut ; tonneau lancé à 6 m/s, saut déclenché à distance d)
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
import { bowlY, BOWL } from '../shared/sim/arenas.js';
import * as M from '../shared/sim/math.js';
await R.init();
for (const [sp, dJ] of [[0, 0], [6, 1.6], [6, 2.2], [8, 2.4], [10.5, 3.0]]) {
  let s = 3; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = [0, 1].map((i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'J' + i) }));
  const sim = new Sim(R, { arena: ARENA_OF.quilles }); const round = createRound(sim, R, { mode: 'quilles', players, rng });
  const run = round.players.find((r) => r.i !== round.thrower).h, z0 = BOWL.startZ + 6;
  run.respawn({ x: 0, y: bowlY(0, z0) + 1, z: z0 }); run.heading = 0;
  let feetMax = 0, jumped = false, fell = false, o = null, pass = false;
  for (let i = 0; i < 60 * 4; i++) { const t = i / 60;
    run.input.x = run.input.z = 0; run.input.jump = false;
    if (t > 1 && !o && sp) { const zb = z0 + 9; o = round.barrels.find((b) => !b.rolled && !b.removed); o.rb.setTranslation({ x: 0, y: bowlY(0, zb) + 0.32, z: zb }, true); o.rb.setRotation(M.qaxis(0, 0, 1, Math.PI / 2), true); o.rb.setAngularDamping(0.02); o.rb.setLinvel({ x: 0, y: 0, z: -sp }, true); o.rb.setAngvel({ x: -sp / 0.3, y: 0, z: 0 }, true); o.rolled = { by: null, t: sim.time, hits: new Set(), near: new Map() }; }
    const tp = run.parts.trunk.rb.translation();
    if (!sp && t > 1 && !jumped) { run.input.jump = true; jumped = true; }
    if (o && !jumped && o.rb.translation().z - tp.z < dJ) { run.input.jump = true; jumped = t; }
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0;
    const fy = Math.min(run.parts.footL?.rb.translation().y ?? 9, run.parts.footR?.rb.translation().y ?? 9) - bowlY(tp.x, tp.z); feetMax = Math.max(feetMax, fy);
    if (run.state === 'au sol') fell = true; if (o && o.rb.translation().z < tp.z - 1) pass = true;
  }
  console.log(sp ? `tonneau ${sp} m/s, saut à ${dJ} m` : 'saut seul', `· pieds au plus haut ${feetMax.toFixed(2)} m au-dessus du sol · ${fell ? 'RENVERSÉ' : 'debout'}${o ? (pass ? ' · tonneau passé dessous' : ' · tonneau pas passé') : ''}`);
}
