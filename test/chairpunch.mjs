// Un joueur debout frappe (poing chargé, puis coups de pied) un joueur assis sur une chaise musicale : puissance des coups, éjection
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { createRound, tickRound } from '../shared/game/modes.js';
import { randomOutfit } from '../shared/game/outfit.js';
import * as M from '../shared/sim/math.js';
await R.init();
for (const mode of ['poing', 'pied']) {
  let seed = 5; const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const players = Array.from({ length: 3 }, (_, i) => ({ id: 'p' + i, bot: true, outfit: randomOutfit(rng, 'B' + i) }));
  const sim = new Sim(R); const round = createRound(sim, R, { mode: 'chairs', players, rng });
  round.phase = 'stop'; round.phaseT = 0; round.musicLen = 99;
  const [A, B] = round.players, ch = round.chairs[0], sp = M.vadd(ch.rb.translation(), M.qrot(ch.rb.rotation(), ch.seatTop)), fy = ch.seatYaw;
  A.h.respawn({ x: sp.x + Math.sin(fy) * 0.25, y: 0, z: sp.z + Math.cos(fy) * 0.25 }); A.h.heading = fy;
  const bp = { x: sp.x + Math.sin(fy) * 0.75, y: 0, z: sp.z + Math.cos(fy) * 0.75 }; B.h.respawn(bp); B.h.heading = fy + Math.PI;
  const pw = []; let ej = null, t = 0, chMove = 0; const c0 = { ...ch.rb.translation() };
  for (let i = 0; i < 60 * 12; i++) {
    t += 1 / 60; round.phase = 'stop'; round.phaseT = 0.5;
    for (const r of round.players) Object.assign(r.h.input, { x: 0, z: 0, attack: false, kick: false, sit: false });
    A.h.input.sit = !ej; let seatedAt = 0;
    const op = A.h.parts.chest.rb.translation(), me = B.h.parts.trunk.rb.translation();
    B.h.input.aimYaw = Math.atan2(op.x - me.x, op.z - me.z); B.h.input.faceYaw = B.h.input.aimYaw;
    const k = (t + 0.4) % 1.6; if (t < 1.2) { B.h.input.attack = B.h.input.kick = false; sim.tick(); tickRound(round, sim, 1 / 60, rng); sim.events.length = 0; continue; }
    if (Math.abs(t - 1.0) < 0.01 || Math.abs(t - 2.5) < 0.01) console.log('  A', A.h.state, !!A.h.seat, A.h.seat?.chair === ch, JSON.stringify(A.h.parts.trunk.rb.translation()), JSON.stringify(sp), round.alive.has(A.pid));
    if (mode === 'poing') B.h.input.attack = k > 0.3 && k < 1.2; else B.h.input.kick = k > 0.3 && k < 0.36;
    if (t > 2) round.chairs.forEach((c) => (c.final = null));
    sim.tick(); tickRound(round, sim, 1 / 60, rng);
    for (const e of sim.events) { if (e.type === 'slap' && e.from === B.h.index) pw.push([+(e.power || 0).toFixed(2), +t.toFixed(1), e.to === A.h.index, !!A.h.seat, !!A.h.seat?.locked]); if (e.type === 'chairEject' && !ej) ej = t.toFixed(1); }
    sim.events.length = 0; const q = ch.rb.translation(); chMove = Math.max(chMove, Math.hypot(q.x - c0.x, q.y - c0.y, q.z - c0.z));
  }
  console.log(mode, 'coups', JSON.stringify(pw), 'éjecté à', ej, 's · assis à la fin', !!A.h.seat, '· chaise déplacée', chMove.toFixed(3));
}
