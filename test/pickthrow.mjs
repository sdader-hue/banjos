// Pioche lancée (joueur, visée manuelle) : vise la tête du cavalier / la tête du cheval à ~8 m ; un coup en pleine tête doit faire tomber
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound, ARENA_OF } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
import { THROW } from '../shared/game/lasso.js';
await R.init();
for (const [target, off] of [['tête cavalier', 0.2], ['tête cheval', 0.2], ['tête cavalier', 0.5]]) {
  let s = 5; const rng = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const players = [{ id: 'moi', bot: false, outfit: randomOutfit(rng, 'Moi') }, { id: 'cav', bot: true, outfit: randomOutfit(rng, 'Cav') }];
  const sim = new Sim(R, { arena: ARENA_OF.lasso }); const round = createRound(sim, R, { mode: 'lasso', players, rng, mi: 1 });
  const me = round.players.find((r) => r.team === 'pied'), cav = round.players.find((r) => r.team === 'cav');
  me.h.respawn({ x: 0, y: 1, z: -8 }); let ev = [];
  for (let i = 0; i < 60 * 4; i++) { const t = i / 60;
    cav.horse.input.throttle = 0; cav.horse.input.steer = 0; cav.h.input.lasso = false;
    const aimP = target === 'tête cavalier' ? cav.h.parts.head : target === 'tête cheval' ? cav.horse.parts.tete : cav.h.parts.chest;
    const q = aimP.rb.translation(), hp = sim.handPos(me.h.arms[1]), from = { x: hp.x, y: hp.y + 0.3, z: hp.z }, dx = Math.hypot(q.x - from.x, q.z - from.z), dy = q.y - from.y;
    const v2 = THROW.v ** 2, g = 9.81, pitch = Math.atan((v2 - Math.sqrt(v2 * v2 - g * (g * dx * dx + 2 * dy * v2))) / (g * dx));
    me.h.input.aimYaw = Math.atan2(q.x - from.x, q.z - from.z) + off; me.h.input.throwPitch = undefined; me.h.input.aimPitch = target === 'tête cheval' ? -0.35 : 0.1;   // (le viseur droit sur la cible, un peu à côté : la visée semi-auto doit caler — sauf si on est trop loin d'elle) me.h.input.x = me.h.input.z = 0;
    me.h.input.pickThrow = t > 1.5 && t < 1.9;
    sim.tick(1 / 60); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'teamHit') ev.push(`touché ${e.sub} J${Math.round(e.J)}${e.thrown ? ' (lancée)' : ''}`); if (['eject', 'horseDown', 'riderFall'].includes(e.type)) ev.push(e.type); }
    if (me.thrown) { const c = me.thrown.o.rb.worldCom(), hq = cav.horse.parts.tete.rb.translation(); me._md = Math.min(me._md ?? 9, Math.hypot(c.x - hq.x, c.y - hq.y, c.z - hq.z)); }
    sim.events.length = 0; }
  console.log('visée', target, 'écart', off, '→', ev.join(', ') || 'rien', '| cavalier', cav.h.seat ? 'en selle' : 'à terre', '| cheval', cav.horse.fallen ? 'à terre' : 'debout', '| plus près de la tête du cheval', me._md?.toFixed(2));
}
