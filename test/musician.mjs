// Musiciens : les mains tombent-elles sur le banjo (assis, puis debout au moment fort du morceau) ?
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink, populateSaloon, BANJO_POSE, banjoFrame } from '../shared/sim/bot.js';
import * as M from '../shared/sim/math.js';
await R.init();
const sim = new Sim(R); const npcs = populateSaloon(sim, R, Math.random, { spectators: 0, seated: 0, fighters: 0 });
const ms = npcs.filter((h) => h.isMusician);
const BF = banjoFrame();
// distance main gauche -> axe du manche ; main droite -> centre de la peau (repère du buste)
const err = (h) => { const c = h.parts.chest.rb; const loc = (a) => M.qrot(M.qconj(c.rotation()), M.vsub(sim.handPos(a), c.translation()));
  const l = M.vsub(loc(h.arms.find((a) => a.side === 'L')), BF.O), along = M.vdot(l, BF.X), perp = M.vlen(M.vsub(l, M.vscale(BF.X, along)));
  const r = M.vsub(loc(h.arms.find((a) => a.side === 'R')), BF.O), rd = M.vlen(M.vsub(r, M.vscale(BF.Z, M.vdot(r, BF.Z))));
  return `[G ${[l.x, l.y, l.z].map((v) => v.toFixed(2))} D ${[r.x, r.y, r.z].map((v) => v.toFixed(2))}] G: ${perp.toFixed(2)} du manche (à ${along.toFixed(2)} m) · D: ${rd.toFixed(2)} du centre, ${M.vdot(r, BF.Z).toFixed(2)} devant la peau`; };
const err0 = (h) => h.arms.map((a) => { const ap = h.input.armPose?.[a.side]; if (!ap?.at) return '-'; const c = h.parts.chest.rb; const tw = M.vadd(c.translation(), M.qrot(c.rotation(), ap.at)); const hp = sim.handPos(a); return Math.hypot(hp.x - tw.x, hp.y - tw.y, hp.z - tw.z).toFixed(2); }).join('/');
for (const [label, t0] of [['calme', 10], ['crescendo', 135]]) {
  for (let i = 0; i < 60 * 8; i++) { sim.musicT = t0 + i / 60; for (const h of npcs) npcThink(h, sim, 1 / 60, Math.random); sim.tick(); }
  console.log(label, ms.map((h) => `${h.seat ? 'assis' : h.state} écart mains (G/D) ${err(h)} m · buste incliné ${(Math.acos(M.qrot(h.parts.chest.rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0)}° · chutes ${h.falls}`).join(' | '));
}
{ const h = ms[0]; for (let i = 0; i < 120; i++) { sim.musicT = 150 + i / 60; for (const x of npcs) npcThink(x, sim, 1 / 60, Math.random); if (process.env.NOARM) h.input.armPose = null; if (process.env.ONLYR) h.input.armPose = { R: h.input.armPose?.R }; if (process.env.ONLYL) h.input.armPose = { L: h.input.armPose?.L }; sim.tick();
  if (i % 30 === 0) { const t = h.parts.trunk.rb.translation(); console.log('  t', i, 'pos', t.x.toFixed(2), t.y.toFixed(2), t.z.toFixed(2), 'bassin', (Math.acos(M.qrot(h.parts.trunk.rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0), 'buste', (Math.acos(M.qrot(h.parts.chest.rb.rotation(), { x: 0, y: 1, z: 0 }).y) * 57.3).toFixed(0), 'input', JSON.stringify({ x: h.input.x.toFixed(2), z: h.input.z.toFixed(2), f: h.input.faceYaw?.toFixed(2), e: h.input.emote }), 'muscle', (h.muscle ?? 1).toFixed(2), 'energy', h.energy.toFixed(0), 'ctrl', (h.ctrl || 0).toFixed(2), 'crouch', (h.crouchK||0).toFixed(2), 'vomit', h.vomitT||0, 'dUp', (h.dUp||0).toFixed(2)); } } }
