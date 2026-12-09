// JOUTE À LA PIOCHE : deux cavaliers à cheval dans la grande rue, pioche en main, chacun de son côté de la lice.
// Trois manches : on part des deux bouts, on charge, on se frappe au croisement, puis on compare (critères mesurés,
// aucun hasard) : chute nette de l'adversaire, cavalier resté en selle, qualité du meilleur coup (puissance x zone),
// perte d'équilibre. Le plus de manches gagnées remporte la joute.
//
// Le cavalier tient sur son cheval par deux choses, comme demandé : le bassin (siège souple : il encaisse, mais un gros
// déséquilibre le désarçonne) et la main gauche agrippée au pommeau (ressort à force limitée : un choc violent la fait
// lâcher, le cavalier tient alors beaucoup moins bien jusqu'à ce qu'il se rattrape).
// La pioche est tenue dans la main droite (elle suit la main) : maintenir = la préparer (bras armé derrière la tête, la
// puissance monte), viser haut (cavalier) ou bas (cheval), relâcher = frapper. Le coup cherche la cible à portée ; s'il
// la touche, sa force dépend de la préparation, de la vitesse réelle du coup de bras et de la vitesse des chevaux.
import * as M from '../sim/math.js';
import { CFG, GROUP, groups } from '../sim/config.js';
import { JOUTE } from '../sim/arenas.js';
import { createHorse, stepHorse, shakeHorse, resetHorse, HORSE } from '../sim/horse.js';

export const JOUTE_MODE = { id: 'joute', name: 'Joute à la fourche', duration: 240, card: 'Tournoi de duels à cheval', len: '≈ 2 min',
  goal: 'Duels à cheval deux par deux, puis grande finale : désarçonne ton adversaire à la fourche, ou frappe plus fort et plus juste que lui.',
  brief: ['Z (↑) accélère, S (↓) freine, Q / D (← →) tourne : reste de ton côté de la lice.', 'Clic maintenu : tu tends la fourche (plus stable, plus fort). La souris règle la hauteur des dents : haut le cavalier, bas le cheval.', 'Le cheval secoue la fourche à chaque foulée : compense, et l’estoc part au croisement !'],
  keys: { pc: 'Z / S accélérer, freiner · Q / D tourner · Clic maintenu : tendre la fourche, relâché : estoc · souris : hauteur des dents · A / E : avant / côté', touch: 'Joystick : cheval · Fourche : maintenir puis relâcher · glisser : viser' },
  rules: ['Trois manches : on charge l’un vers l’autre, chacun de son côté de la lice.', 'Adversaire désarçonné (ou son cheval à terre) et toi en selle : manche gagnée.', 'Les deux en selle : le meilleur coup l’emporte (puissance, zone touchée, déséquilibre) ; trop proche ou rien de net : nul.', 'Les deux à terre : nul. Le plus de manches gagnées remporte la joute.'] };
export const PICK = { len: 0.86, prepT: 0.8, strikeT: 0.34, recoverT: 0.5, mEff: 7.2, closeK: 0.22, minQ: 18,
  autoT: 0.24, autoMin: -0.12, hitPad: 0.2 };   // aide au coup : armé tôt, le coup part tout seul quand l'adversaire arrive (ttc ≤ autoT) ; zones de touche élargies (hitPad)
const GRIP = { k: 1600, d: 60, fmax: 520, lose: 0.42, regrip: 1.4, holdGrip: 1500, holdFree: 820 };
const ZONE_K = { tête: 1.3, buste: 1.0, bassin: 0.8, cheval: 0.75 };
const HIT_RIDER = { gripLost: 34, eject: { tête: 58, buste: 68, bassin: 80 }, sever: 112 };   // sever : au-delà, le bras le plus proche du coup est arraché

// ---------- monter en selle / replacer ----------
const SEAT_UP = 0.2;
export function mount(sim, rec) {
  const H = rec.horse, h = rec.h, T = H.body.rb, q = T.rotation(), p = T.translation();
  if (h.seat) h.standUp(); h.seat = null;
  const sp = M.vadd(p, M.qrot(q, { x: 0, y: H.body.seatTop.y + SEAT_UP, z: H.body.seatTop.z }));
  h.heading = H.heading; h.ko = false; h.hp = CFG.hpMax;
  h.respawn({ x: sp.x, y: sp.y - 0.9, z: sp.z }); h.setState('debout');
  h.sitOn(H.body, sim.world, sim.R); h.seat.t0 = null; rec.outAt = null; rec.grip = true; rec.gripHP = 1; rec.gripT = 0; rec.gripGrace = 0.8; rec.gripFar = 0; rec.wasSeated = true; rec.horseDownT = 0;
}
// (avant : on recopiait la pose du moment ; un cheval resté coincé, jambe tordue contre la lice, gardait cette pose tordue
//  à chaque manche du tournoi, puisque les deux mêmes chevaux servent à tous les duels. On repart maintenant de la pose de repos.)
export function placeHorse(H, pos, yaw) {
  if (H.rest) resetHorse(H, { x: pos.x, y: pos.y || 0, z: pos.z }, yaw);
  else { const T = H.body.rb, q0 = M.qaxis(0, 1, 0, yaw), p0 = T.translation(), qInv = M.qconj(T.rotation());
    for (const o of Object.values(H.parts)) { const rb = o.rb, rel = M.qrot(qInv, M.vsub(rb.translation(), p0));
      rb.setTranslation(M.vadd({ x: pos.x, y: pos.y + HORSE.bodyH, z: pos.z }, M.qrot(q0, rel)), true); rb.setRotation(M.qmul(q0, M.qmul(qInv, rb.rotation())), true);
      rb.setLinvel({ x: 0, y: 0, z: 0 }, true); rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    Object.assign(H, { heading: yaw, yawRate: 0, vWant: 0, fallen: false, airT: 0, thrS: 0, steerS: 0, aF: 0, stagger: 0, bigHit: 0, crashed: false, _vh: null, _dvAcc: 0, _spH: 0, _vPrevDir: null }); H.body.seatYaw = yaw; }
  H.noCrashUntil = 0;
}
// remettre un cavalier en état avant une nouvelle charge : bras arrachés rendus, arme reprise en main, corps tonique,
// plus aucun verrou de déplacement ni collision coupée avec son cheval (rien ne doit persister d'une manche à l'autre)
export function restoreRider(sim, r) {
  const h = r.h;
  if (h.lostArm && (h.lostArm.L || h.lostArm.R)) {
    for (const sd of ['L', 'R']) { if (!h.lostArm[sd]) continue; h.arms[sd === 'L' ? ARM_L : ARM_R].lost = false;
      for (const pn of ['uarm' + sd, 'farm' + sd, 'hand' + sd]) for (const c of h.parts[pn]?.colliders || []) c.setCollisionGroups(h.groups); }
    sim.events.push({ type: 'armBack', who: h.index, sides: Object.keys(h.lostArm).filter((k) => h.lostArm[k]), t: sim.time });
    h.lostArm = {};
  }
  if (r.pickLost && r.pick) { sim.removeProp(r.pick); r.pick = null; }
  r.pickLost = false;
  if (!r.spectator && !r.pick) r.pick = makeFork(sim, r);   // (joute : fourche)
  for (const a of h.arms) a.override = null;
  h.limpUntil = 0; h.muscle = 1; h.lockT = 0; h.frozen && sim.thaw?.(h);
  if (r.horse) for (const c of r.horse.body.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff));
  r.apartT = 0; r.wasSeated = false;
}
// la pioche : un manche et un fer, tenus dans la main droite (corps qui suit la main, sans collision propre :
// les coups sont calculés à partir de sa vraie trajectoire)
export function makePick(sim, rec) {
  const p = rec.h.parts.chest.rb.translation();
  const o = sim.addBody({ kind: 'pioche', pos: { x: p.x, y: p.y, z: p.z }, mass: 1.5, cols: [
    { shape: 'cyl', size: [PICK.len / 2, 0.022], off: [0, -PICK.len / 2 + 0.06, 0], color: 0x9a7448 },
    { shape: 'box', size: [0.032, 0.04, 0.2], off: [0, -PICK.len + 0.03, 0.06], color: 0x5e5c58 },
    { shape: 'box', size: [0.022, 0.03, 0.12], off: [0, -PICK.len + 0.03, 0.31], color: 0x8a8884 },
    { shape: 'box', size: [0.05, 0.035, 0.07], off: [0, -PICK.len + 0.03, -0.17], color: 0x6e6c68 }] });
  o.rb.setBodyType(sim.R.RigidBodyType.KinematicPositionBased, true); o.noGrab = true; o.joutePick = true;
  for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.BALL, 0));
  return o;
}
const ARM_L = 0, ARM_R = 1;
const vnorm = (v) => M.vscale(v, 1 / (M.vlen(v) || 1));   // bras gauche (agrippé), bras droit (pioche)

export function createJoute(sim, R, round, players, rng, D, addPlayer) {
  const J = JOUTE, n = players.length;
  // tournoi : les joueurs s'affrontent deux par deux, l'un après l'autre (nombre impair : le dernier défie le premier)
  const pairs = []; for (let i = 0; i < n; i += 2) pairs.push([i, i + 1 < n ? i + 1 : 0]);
  round.joute = { phase: 'prep', t: 0, n: 0, results: [], msg: '', pairs, duelIdx: 0, duels: [], maxCharges: pairs.length <= 2 ? 3 : 2, limit: 50 + (pairs.length + (pairs.length > 1 ? 1 : 0)) * (pairs.length <= 2 ? 70 : 52) };
  sim.unbreakable = (o) => o.kind === 'pioche' || o.kind === 'lice' || !!o.horse;
  players.forEach((p, i) => {
    const side = i % 2 ? 1 : -1, pos = { x: side * (J.half + 3), y: 0, z: (i - 2) * 1.6 - 2 }, yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    const h = addPlayer(p, i, pos, yaw);
    h.noFight = true; h.noFallDmg = true; h.drunkExtra = 0;
    const rec = round.players[round.players.length - 1];
    Object.assign(rec.stats, { won: 0, charges: 0, duels: 0, duelWon: 0, hits: 0, bestHit: 0, falls: 0, horseFalls: 0, ejects: 0, topSpeed: 0 });
    Object.assign(rec, { stand: { pos, yaw }, spectator: true, horse: null, pick: null, pk: { ph: 'repos', t: 0, c: 0 } }); h.lockT = Infinity;
    { const bi = { aimHigh: rng() < 0.7, lead: 0.24, struck: false }; round.players[round.players.length - 1].botInit = bi; if (p.bot) Object.assign(h.bot, bi); }   /* (botInit : si un joueur en ligne se déconnecte, l'IA qui le remplace part de ces réglages) */
  });
  // deux chevaux pour toute la joute : chaque duel les reprend (un de chaque côté de la lice)
  round.horses = [-1, 1].map((side, s) => { const H = createHorse(sim, { x: side * J.startX, y: 0, z: side * J.lane }, side > 0 ? -Math.PI / 2 : Math.PI / 2, s * 2 + 1); return H; });
  round.duel = []; startDuel(round, sim, 0);
  sim.substepHooks.push((dt) => jouteSubstep(round, sim, dt));
  sim.respawnAt = (h) => { const r = round.byIdx.get(h.index); const P = r?.home && !r.spectator ? r.home.pos : r?.stand?.pos; return P ? { x: P.x, y: 1, z: P.z } : { x: 0, y: 1, z: 0 }; };
}
// les deux joueurs du duel k montent à cheval ; ceux du duel précédent retournent dans les tribunes
function toStands(round, sim, r) {
  const h = r.h; if (h.seat) h.standUp(); h.seat = null;
  for (const a of h.arms) a.override = null;
  if (r.pick) { sim.removeProp(r.pick); r.pick = null; }
  h.heading = r.stand.yaw; h.respawn({ x: r.stand.pos.x, y: 0.05, z: r.stand.pos.z }); h.setState('debout'); h.lockT = Infinity; h.muscle = 1; h.limpUntil = 0; h.hp = CFG.hpMax;
  Object.assign(r, { spectator: true, horse: null, rd: {}, pk: { ph: 'repos', t: 0, c: 0 } });
}
function startDuel(round, sim, k) {
  const JT = round.joute, J = JOUTE;
  for (const r of round.duel) if (!JT.pairs[k].includes(r.h.index)) toStands(round, sim, r);
  round.duel = JT.pairs[k].map((i) => round.players[i]);
  round.duel.forEach((r, s) => { const side = s ? 1 : -1, pos = { x: side * J.startX, y: 0, z: side * J.lane };
    Object.assign(r, { spectator: false, horse: round.horses[s], home: { pos, yaw: side > 0 ? -Math.PI / 2 : Math.PI / 2 }, side, lane: side * J.lane, pk: { ph: 'repos', t: 0, c: 0 }, rd: {} });
    r.horse.owner = r.h; r.h.lockT = 0; r.stats.won = 0; r.stats.duels++;
    restoreRider(sim, r);
    placeHorse(r.horse, pos, r.home.yaw); mount(sim, r); });
  Object.assign(JT, { duelIdx: k, phase: 'prep', t: 0, n: 0, results: [] });
  if (k > 0) sim.events.push({ type: 'jouteDuel', k, a: round.duel[0].h.index, b: round.duel[1].h.index, t: sim.time });
}

// ---------- à chaque sous-pas : chevaux, prise du cavalier, pioche, coups ----------
function jouteSubstep(round, sim, dt) {
  const JT = round.joute;
  for (const r of round.duel) {
    const H = r.horse, h = r.h;
    if (JT.phase !== 'charge') { H.input.throttle = JT.phase === 'prep' ? -1 : (H.input.throttle || 0); if (JT.phase === 'prep') H.input.steer = 0; }
    stepHorse(H, sim, dt);
    // --- la main gauche agrippée au pommeau : ressort à force limitée entre la main et la selle ---
    const armL = h.arms[ARM_L], armR = h.arms[ARM_R], T = H.body.rb, tq = T.rotation();
    const pommel = M.vadd(T.translation(), M.qrot(tq, { x: 0.02, y: 0.44, z: 0.2 }));
    if (armL.lost) { armL.override = null; r.grip = false; }
    else if (h.seat && r.grip) {
      armL.override = { tw: pommel, g: 1.4 };
      const hp = sim.handPos(armL), d = M.vsub(pommel, hp), dl = M.vlen(d);
      r.gripGrace = Math.max(0, (r.gripGrace || 0) - dt); r.gripHP = Math.min(1, (r.gripHP ?? 1) + 0.1 * dt);
      r.gripFar = dl > GRIP.lose ? (r.gripFar || 0) + dt : 0;
      if (r.gripHP < 0.12 && r.gripGrace <= 0) r.gripFar = 1;   // (la main n'en peut plus : elle lâche)
      if (r.gripGrace <= 0 && r.gripFar > 0.12) { r.grip = false; r.gripT = 0; sim.events.push({ type: 'gripLost', who: h.index, t: sim.time }); }
      else { const hv = armL.hand.rb.linvel(), tv = T.linvel(), F = M.vclampLen(M.vsub(M.vscale(d, GRIP.k), M.vscale(M.vsub(hv, tv), GRIP.d)), GRIP.fmax * (0.25 + 0.75 * r.gripHP));
        armL.hand.rb.applyImpulseAtPoint(M.vscale(F, dt), hp, true); T.applyImpulseAtPoint(M.vscale(F, -dt), pommel, true); }
    } else { armL.override = h.seat ? { dir: { x: 0.5, y: 0.3, z: 0.4 }, el: 0.6, g: 0.8 } : null;   // (il a lâché : le bras cherche l'équilibre)
      if (h.seat && !armL.lost) { r.gripT += dt; if (r.gripT > GRIP.regrip && M.vlen(M.vsub(sim.handPos(armL), pommel)) < 0.5) { r.grip = true; sim.events.push({ type: 'gripBack', who: h.index, t: sim.time }); } } }
    // le bassin tient d'autant mieux que la main tient encore ; cheval à terre : plus rien ne retient vraiment
    H.body.holdForce = H.fallen ? 220 : r.grip ? GRIP.holdFree + (GRIP.holdGrip - GRIP.holdFree) * (r.gripHP ?? 1) : GRIP.holdFree;
    // cavalier et cheval qui se séparent : pas de collision pendant un court instant (ils se dégagent sans s'éjecter l'un l'autre),
    // puis les deux corps se cognent à nouveau normalement (chutes, roulades, collisions secondaires)
    if (r.wasSeated && !h.seat) { r.apartT = 0.45; for (const c of H.body.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff & ~h.bit)); }
    if (r.apartT > 0) { r.apartT -= dt; if (r.apartT <= 0 && !h.seat) for (const c of H.body.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff)); }
    r.wasSeated = !!h.seat;
    // --- la pioche ---
    if (r.pick?.fork) stepFork(round, sim, r, dt); else stepPick(round, sim, r, dt);
  }
  // chevaux qui se rentrent dedans : choc physique (les corps se cognent déjà ; au-delà d'une certaine vitesse, ils titubent ou tombent)
  const [A, B] = round.duel; if (A && B) { const pa = A.horse.body.rb.translation(), pb = B.horse.body.rb.translation(), d = M.vsub(pb, pa), dl = Math.hypot(d.x, d.z);
    if (dl < 1.3 && (round._hhT || 0) < sim.time) { const va = A.horse.body.rb.linvel(), vb = B.horse.body.rb.linvel(), n = { x: d.x / (dl || 1), y: 0, z: d.z / (dl || 1) }, cl = (va.x - vb.x) * n.x + (va.z - vb.z) * n.z;
      if (cl > 3) { const J = cl * 14; shakeHorse(A.horse, J, M.vscale(n, -1), null, 70); shakeHorse(B.horse, J, n, null, 70); round._hhT = sim.time + 0.6; sim.events.push({ type: 'horseClash', J, pos: { x: (pa.x + pb.x) / 2, y: 1.2, z: (pa.z + pb.z) / 2 }, t: sim.time }); } } }
}
function stepPick(round, sim, r, dt) {
  const h = r.h, armR = h.arms[ARM_R], o = r.pick, P = r.pk, JT = round.joute;
  if (r.pickLost || armR.lost) { armR.override = null; P.ph = 'repos'; return; }
  // la pioche suit la main (le manche prolonge l'avant-bras)
  const fq = armR.hand.rb.rotation(), grip = sim.handPos(armR);
  o.rb.setNextKinematicTranslation(grip); o.rb.setNextKinematicRotation(fq);
  if (!h.seat || h.state === 'au sol') { armR.override = null; P.ph = 'repos'; P.t = 0; return; }
  let want0 = true; const want = !!h.input.pick && JT.phase === 'charge', aimH = M.clamp((h.input.aimPitch || 0) * 2.2, -1, 1);
  P.t += dt;
  if (P.ph === 'repos' && want) { P.ph = 'prepa'; P.t = 0; P.c = 0; }
  // aide au timing : on peut relâcher trop tôt (le coup reste armé) ou garder appuyé : le coup part tout seul au bon moment, quand l'adversaire arrive
  const inWin = r.ttc <= PICK.autoT && r.ttc > PICK.autoMin, early = r.ttc > PICK.autoT && r.ttc < 6;
  if (P.ph === 'prepa' || P.ph === 'armé') P.c = Math.min(1, P.c + dt / PICK.prepT);
  if (P.ph === 'prepa' && !want && P.t > 0.12 && early) P.ph = 'armé';
  if (P.ph === 'armé' && JT.phase !== 'charge') { P.ph = 'repos'; P.t = 0; }
  if ((P.ph === 'prepa' || P.ph === 'armé') && inWin && P.t > 0.12) { P.ph = 'prepa'; want0 = false; }
  if (P.ph === 'prepa') { if (!(want && want0) && P.t > 0.12) { P.ph = 'frappe'; P.t = 0; P.hit = false; P.aimH = aimH; P.tgt = seekTarget(round, r, aimH); P.ttc0 = r.ttc < 1.5 ? r.ttc : 0.06; sim.events.push({ type: 'pickSwing', who: h.index, c: P.c, t: sim.time, ttc: r.ttc }); P.minD = null; } }
  if (P.ph === 'frappe' && P.t > PICK.strikeT) { P.ph = 'retour'; P.t = 0; { const sh = h.jointWorld(h.arms[ARM_R].shoulder), hd = headOf(r.pick), tg = P.tgt ? P.tgt.part.rb.translation() : sh, a = M.vsub(hd, sh), b = M.vsub(tg, sh);
      const oz = round.duel.find((x) => x !== r)?.horse.body.rb.translation().z ?? 0;
      sim.events.push({ type: 'pickEnd', who: h.index, minD: P.minD, hit: P.hit, reach: M.vlen(a), tdist: M.vlen(b), ang: Math.acos(M.clamp(M.vdot(a, b) / (M.vlen(a) * M.vlen(b) || 1), -1, 1)) * 57.3, lat: Math.abs(r.horse.body.rb.translation().z - oz), t: sim.time }); } }
  if (P.ph === 'retour' && P.t > PICK.recoverT) { P.ph = 'repos'; P.t = 0; }
  const s = armR.s, qC = h.parts.chest.rb.rotation();
  if (P.ph === 'prepa' || P.ph === 'armé') armR.override = { dir: vnorm({ x: s * 0.35, y: 0.85, z: -0.3 - 0.15 * P.c }), el: 1.5 + 0.3 * P.c, g: 1.6 };
  else if (P.ph === 'frappe') {
    // le coup part vers la cible visée (cavalier ou cheval) si elle est à portée, sinon droit sur le côté
    const sh = h.jointWorld(armR.shoulder), tg = P.tgt ? targetPoint(P.tgt, r, Math.max(0.03, (P.ttc0 ?? 0.06) + 0.03 - P.t)) : null;   // (on tend la pioche là où l'adversaire passera : il vient s'empaler dessus)
    let dirW = tg ? M.vsub(tg, sh) : M.qrot(qC, { x: s * 0.8, y: -0.25 + 0.45 * P.aimH, z: 0.5 });
    const dirL = vnorm(M.qrot(M.qconj(qC), dirW));
    armR.override = { dir: dirL, el: 0.08, g: 3.2 + 2 * P.c };
    if (P.tgt) { const hd = headOf(r.pick); P.minD = Math.min(P.minD ?? 9, M.vlen(M.vsub(hd, P.tgt.part.rb.translation()))); }
    if (!P.hit && P.t > 0.03) checkPickHit(round, sim, r, dt);
  } else if (P.ph === 'retour') armR.override = { dir: vnorm({ x: s * 0.6, y: -0.35, z: 0.55 }), el: 0.6, g: 1.2 };
  else armR.override = { dir: vnorm({ x: s * 0.45, y: -0.45, z: 0.55 }), el: 0.95, g: 1.1 };   // au repos : pioche tenue de côté, fer vers l'avant
  r.pickPrev = { head: headOf(o), t: sim.time };
}
export const pickPoint = (o, y, z) => M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), { x: 0, y, z }));
const headOf = (o) => pickPoint(o, o.headY ?? -PICK.len + 0.03, o.headZ ?? 0.06);   // (fer de la pioche, ou pointe des dents de la fourche)

// ---------- la fourche (joute seulement) : longue, tenue couchée comme une lance ----------
// Le joueur règle la TENSION (maintenir : le bras se raidit, la fourche se stabilise et le coup sera plus fort) et la DIRECTION
// (souris haut / bas : hauteur des dents ; A / E : plus en avant ou plus sur le côté). Le cheval, lui, secoue tout : chaque foulée,
// chaque écart fait ballotter la pointe (ressort amorti excité par les secousses réelles du tronc). Au joueur de compenser.
// L'aide est faible : un léger aimant seulement si la pointe passe déjà près d'une cible.
export const FORK = { len: 1.55, back: 0.35, tine: 0.32, closeK: 0.3,
  swayK: 140, swayKt: 220, swayV: 1.0, swayP: 1.0, swayL: 0.8, swayTens: 0.55, swayMax: 0.42,   // ballant : raideur sans / avec tension (proche de la cadence du galop : ça fouette), excitation (vitesse verticale, tangage, roulis + lacet), part retirée par la tension, débattement max (rad)
  assist: 0.12, assistK: 0.3, botComp: 0.7, hitPad: 0.04, rideMargin: 0.02 };   // hitPad : marge des zones de touche (la pioche avait 0.2 : la fourche, plus longue, demande d'être juste)                             // aimant (cône en rad, part de correction), compensation des IA
export function makeFork(sim, rec) {
  const p = rec.h.parts.chest.rb.translation(), L = FORK.len, hl = (L + FORK.back) / 2;
  const cols = [{ shape: 'cyl', size: [hl, 0.02], off: [0, FORK.back - hl, 0], color: 0x9a7448 },   // manche (dépasse un peu derrière la main)
    { shape: 'box', size: [0.13, 0.022, 0.022], off: [0, -L + FORK.tine, 0], color: 0x4e4c48 },   // traverse
    { shape: 'cyl', size: [0.06, 0.03], off: [0, -L + FORK.tine + 0.07, 0], color: 0x4e4c48 }];   // douille
  for (const x of [-1, -1 / 3, 1 / 3, 1]) cols.push({ shape: 'cyl', size: [FORK.tine / 2, 0.009], off: [x * 0.12, -L + FORK.tine / 2, 0], color: 0x9a9894 });   // 4 dents
  const o = sim.addBody({ kind: 'pioche', pos: { x: p.x, y: p.y, z: p.z }, mass: 2.2, cols });
  o.rb.setBodyType(sim.R.RigidBodyType.KinematicPositionBased, true); o.noGrab = true; o.joutePick = true; o.fork = true; o.headY = -L; o.headZ = 0;
  for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.BALL, 0));
  return o;
}
function stepFork(round, sim, r, dt) {
  const h = r.h, armR = h.arms[ARM_R], o = r.pick, P = r.pk, JT = round.joute;
  if (r.pickLost || armR.lost) { armR.override = null; P.ph = 'repos'; return; }
  o.rb.setNextKinematicTranslation(sim.handPos(armR)); o.rb.setNextKinematicRotation(armR.hand.rb.rotation());
  if (!h.seat || h.state === 'au sol') { armR.override = null; P.ph = 'repos'; P.t = 0; P.sw = null; return; }
  const want0 = !!h.input.pick && JT.phase === 'charge', ci = h.input.cart || {}, s = armR.s, qC = h.parts.chest.rb.rotation();
  P.t += dt;
  // --- tension : monte tant qu'on maintient, retombe doucement sinon ---
  if (P.ph === 'repos' && want0) { P.ph = 'prepa'; P.t = 0; }
  if (P.ph === 'prepa' || P.ph === 'armé') P.c = Math.min(1, (P.c || 0) + dt / PICK.prepT); else if (P.ph === 'repos') P.c = Math.max(0, (P.c || 0) - dt * 0.8);
  // --- ballant : les secousses du cheval (vertical, lacet) font battre la pointe ; la tension raidit le bras ---
  // (la pointe est tirée vers une position « secouée » qui dépend des mouvements réels du tronc ; un ressort peu amorti, réglé près de
  //  la cadence du galop, la fait fouetter. La tension raidit le ressort, l'amortit, et retire une part des secousses.)
  const T = r.horse.body.rb, tv = T.linvel(), tw = T.angvel(), tq = T.rotation(), sw = P.sw || (P.sw = { x: 0, vx: 0, y: 0, vy: 0 });
  const fwd = M.qrot(tq, { x: 0, y: 0, z: 1 }), rgt = M.qrot(tq, { x: 1, y: 0, z: 0 }), pitchR = M.vdot(tw, rgt), rollR = M.vdot(tw, fwd), c = P.c || 0, keep = 1 - FORK.swayTens * c;
  const yT = -(FORK.swayV * tv.y + FORK.swayP * pitchR) * keep, xT = (FORK.swayL * (rollR + tw.y)) * keep;
  const k = FORK.swayK + FORK.swayKt * c, cd = 2 * (0.18 + 0.3 * c) * Math.sqrt(k);
  sw.vy += (k * (yT - sw.y) - cd * sw.vy) * dt; sw.y = M.clamp(sw.y + sw.vy * dt, -FORK.swayMax, FORK.swayMax);
  sw.vx += (k * (xT - sw.x) - cd * sw.vx) * dt; sw.x = M.clamp(sw.x + sw.vx * dt, -FORK.swayMax, FORK.swayMax);
  // --- direction voulue (repère du buste) ---
  let dirL;
  const tgt = seekTarget(round, r, M.clamp((h.input.aimPitch || 0) * 2.2, -1, 1));
  if (h.bot && tgt) {   // IA : vise là où passera la cible et compense une partie du ballant (selon son adresse)
    const tp = targetPoint(tgt, r, M.clamp(r.ttc, 0, 0.6)), sh = h.jointWorld(armR.shoulder);
    dirL = vnorm(M.qrot(M.qconj(qC), M.vsub(tp, sh))); const comp = h.bot.forkComp ?? FORK.botComp;
    dirL = vnorm({ x: dirL.x - sw.x * comp * s, y: dirL.y - sw.y * comp, z: dirL.z });
  } else {
    const aimH = M.clamp((h.input.aimPitch || 0) * 2.2, -1, 1), side = M.clamp(ci.lean || 0, -1, 1);
    // (souris au repos, caméra recentrée : visée ≈ buste adverse au croisement ; plus haut = tête, plus bas = encolure du cheval)
    // (≈ 45° vers le couloir d'en face : avec ~2.2 m d'allonge, les dents balaient le couloir adverse au croisement ; A / E : plus en avant / plus de côté)
    dirL = vnorm({ x: s * (0.7 + 0.2 * side), y: 0.08 + 0.38 * aimH, z: 0.72 - 0.2 * side });
  }
  let dirS = vnorm({ x: dirL.x + sw.x * s, y: dirL.y + sw.y, z: dirL.z });
  // léger aimant : seulement si la pointe passe déjà près de la cible (joueur ; les IA visent déjà)
  if (!h.bot && tgt && (P.ph === 'frappe' || P.ph === 'prepa' || P.ph === 'armé')) {
    const sh = h.jointWorld(armR.shoulder), tl = vnorm(M.qrot(M.qconj(qC), M.vsub(targetPoint(tgt, r, M.clamp(r.ttc, 0, 0.4)), sh)));
    const ang = Math.acos(M.clamp(M.vdot(tl, dirS), -1, 1));
    if (ang < FORK.assist) { const a = FORK.assistK * (1 - ang / FORK.assist); dirS = vnorm(M.vadd(M.vscale(dirS, 1 - a), M.vscale(tl, a))); }
  }
  P.swing = { x: sw.x, y: sw.y };   // (pour l'affichage)
  // --- phases : couchée (tension), coup d'estoc au relâcher (le coup part seul au croisement si on a armé tôt) ---
  const inWin = r.ttc <= PICK.autoT && r.ttc > PICK.autoMin, early = r.ttc > PICK.autoT && r.ttc < 6;
  if (P.ph === 'prepa' && !want0 && P.t > 0.12 && early) P.ph = 'armé';
  if (P.ph === 'armé' && JT.phase !== 'charge') { P.ph = 'repos'; P.t = 0; }
  const go = (P.ph === 'prepa' && !want0 && P.t > 0.12) || ((P.ph === 'prepa' || P.ph === 'armé') && inWin && P.t > 0.12);
  if (go) { P.ph = 'frappe'; P.t = 0; P.hit = false; P.tgt = tgt; P.minD = null; sim.events.push({ type: 'pickSwing', who: h.index, c: P.c, t: sim.time, ttc: r.ttc }); }
  if (P.ph === 'frappe' && P.t > PICK.strikeT) { P.ph = 'retour'; P.t = 0; sim.events.push({ type: 'pickEnd', who: h.index, minD: P.minD, hit: P.hit, t: sim.time }); }
  if (P.ph === 'retour' && P.t > PICK.recoverT) { P.ph = 'repos'; P.t = 0; P.c = 0; }
  if (P.ph === 'prepa' || P.ph === 'armé') armR.override = { dir: dirS, el: 0.6 - 0.15 * P.c, g: 1.5 + 1.3 * P.c };   // couchée, bras replié : prête
  else if (P.ph === 'frappe') {   // estoc : le bras se détend d'un coup dans la direction tenue (on peut encore corriger)
    armR.override = { dir: dirS, el: 0.04, g: 3.4 + 2 * P.c };
    if (P.tgt) P.minD = Math.min(P.minD ?? 9, M.vlen(M.vsub(headOf(o), P.tgt.part.rb.translation())));
    if (!P.hit && P.t > 0.03) checkPickHit(round, sim, r, dt);
  } else if (P.ph === 'retour') armR.override = { dir: vnorm({ x: s * 0.4, y: -0.1, z: 0.8 }), el: 0.7, g: 1.2 };
  else armR.override = { dir: vnorm({ x: dirS.x * 0.5 + s * 0.15, y: -0.25 + sw.y * 0.6, z: 0.8 }), el: 0.85, g: 1.0 };   // au repos : tenue basse, pointe en avant (elle ballotte aussi)
  r.pickPrev = { head: headOf(o), t: sim.time };
}
// cible du coup : le cavalier adverse (haut : tête / buste) ou son cheval (bas : encolure / tronc)
function seekTarget(round, r, aimH) {
  const opp = round.duel.find((x) => x !== r); if (!opp) return null;
  const sh = r.h.jointWorld(r.h.arms[ARM_R].shoulder);
  const cands = aimH > 0.25 && opp.h.seat ? [opp.h.parts.head, opp.h.parts.chest] : aimH < -0.25 ? [opp.horse.parts.encolure, opp.horse.parts.tronc] : [opp.h.parts.chest, opp.horse.parts.encolure];
  for (const part of cands) { const p = part.rb.translation(); if (M.vlen(M.vsub(p, sh)) < 3.4) return { part, opp }; }
  return { part: cands[0], opp };
}
const targetPoint = (T, r, lead = 0.06) => { const p = T.part.rb.translation(), v = T.part.rb.linvel(), my = r ? r.h.parts.chest.rb.linvel() : { x: 0, y: 0, z: 0 }; return { x: p.x + (v.x - my.x) * lead, y: p.y + (v.y - my.y) * lead * 0.5, z: p.z + (v.z - my.z) * lead }; };   // (visée en mouvement relatif : là où sera la cible au contact)
// le fer touche-t-il quelque chose ? (distance aux parties du cavalier et du cheval adverses)
function checkPickHit(round, sim, r, dt) {
  const o = r.pick, P = r.pk, pad = o.fork ? FORK.hitPad : PICK.hitPad, pts = o.fork ? [headOf(o), pickPoint(o, -FORK.len + FORK.tine * 0.5, 0), pickPoint(o, -FORK.len + FORK.tine, 0)]   // (fourche : seules les dents piquent, pas le manche)
    : [pickPoint(o, -PICK.len + 0.03, 0.06), pickPoint(o, -PICK.len + 0.03, 0.34), pickPoint(o, -PICK.len + 0.03, -0.17), pickPoint(o, -PICK.len * 0.7, 0), pickPoint(o, -PICK.len * 0.45, 0)];
  // (balayage : le fer va très vite, on teste aussi les positions intermédiaires depuis l'image précédente, pour ne pas « traverser » la cible)
  const prev = r.pickPrev?.head; if (prev) for (const f of [0.25, 0.5, 0.75]) pts.push(M.vadd(prev, M.vscale(M.vsub(pts[0], prev), f)));
  for (const opp of round.duel) { if (opp === r) continue;
    const zones = [];
    if (opp.h.state !== 'au sol') zones.push(['tête', opp.h.parts.head, 0.22], ['buste', opp.h.parts.chest, 0.3], ['bassin', opp.h.parts.trunk, 0.25]);
    zones.push(['cheval', opp.horse.parts.encolure, 0.17], ['cheval', opp.horse.parts.tete, 0.15], ['cheval', opp.horse.parts.tronc, 0]);
    for (const [zone, part, rad] of zones) {
      for (const pt of pts) {
        let inside;
        if (rad > 0) inside = M.vlen(M.vsub(pt, part.rb.translation())) < rad + (o.fork ? FORK.rideMargin : 0.12) + pad;
        else { const l = M.qrot(M.qconj(part.rb.rotation()), M.vsub(pt, part.rb.translation())); inside = Math.abs(l.x) < 0.36 + pad && Math.abs(l.y) < 0.36 + pad && Math.abs(l.z) < 0.95; }
        if (!inside) continue;
        applyPickHit(round, sim, r, opp, zone, part, pt, dt); P.hit = true; return;
      }
    }
  }
}
function applyPickHit(round, sim, r, opp, zone, part, pt, dt) {
  const P = r.pk, head = headOf(r.pick), prev = r.pickPrev?.head || head;
  const vP = M.vscale(M.vsub(head, prev), 1 / dt), vC = r.h.parts.chest.rb.linvel(), swing = Math.min(18, M.vlen(M.vsub(vP, vC)));
  const vh = r.horse.body.rb.linvel(), vo = opp.horse.body.rb.linvel(), close = Math.hypot(vh.x - vo.x, vh.z - vo.z);
  const J = PICK.mEff * (swing * (0.45 + 0.75 * P.c) + (r.pick.fork ? FORK.closeK : PICK.closeK) * close), rel = M.vsub(vP, part.rb.linvel()), rl = M.vlen(rel) || 1;
  const dir = vnorm({ x: rel.x / rl, y: rel.y / rl * 0.4, z: rel.z / rl });
  const q = J * ZONE_K[zone];
  const rd = r.rd || (r.rd = {}), od = opp.rd || (opp.rd = {});
  rd.best = Math.max(rd.best || 0, q); rd.bestZone = q >= (rd.best || 0) ? zone : rd.bestZone; r.stats.hits++; r.stats.bestHit = Math.max(r.stats.bestHit, Math.round(J));
  if (zone === 'cheval') {
    shakeHorse(opp.horse, J, dir, pt, 95);   // (au-delà de 120, il tombe à coup sûr ; en dessous, il titube et peut basculer de lui-même)
    if (opp.horse.bigHit) od.horseHit = true;
  } else {
    // cavalier touché : il encaisse (impulsion réelle sur la partie touchée), lâche le pommeau si c'est fort, et part au sol si c'est très fort
    // réaction marquée : poussée sur la partie touchée et le bassin, et une rotation du buste (il vrille sous le choc)
    part.rb.applyImpulse(M.vscale(dir, J * 1.6), true); opp.h.parts.trunk.rb.applyImpulse(M.vscale(dir, J * 0.5), true);
    const spin = { x: dir.z, y: 0.45 * (zone === 'tête' ? 1 : -1), z: -dir.x }; opp.h.parts.chest.rb.applyTorqueImpulse(M.vscale(spin, J * 0.26), true); opp.h.parts.trunk.rb.applyTorqueImpulse(M.vscale(spin, J * 0.12), true);
    if (zone === 'tête') opp.h.parts.head.rb.applyTorqueImpulse(M.vscale(spin, J * 0.03), true);
    // l'équilibre compte : déjà sans prise, ou cheval qui penche, on tombe plus facilement (rien n'est tiré au hasard)
    const hq = opp.horse.body.rb.rotation(), hu = M.qrot(hq, { x: 0, y: 1, z: 0 }), tilt = Math.acos(M.clamp(hu.y, -1, 1));
    const ejK = (opp.grip ? 1 : 0.82) * (1 - Math.min(0.25, tilt * 0.8));
    if (J > HIT_RIDER.sever) sever(sim, opp, pt, dir, J);
    // le corps se relâche sous le choc (moins de tonus un instant : il vrille, bascule, se désarticule), et la main s'use
    opp.h.muscle = Math.min(opp.h.muscle ?? 1, M.clamp(1 - J / 80, 0.05, 0.6)); if (J > 45) opp.h.limpUntil = opp.h.t + 0.4 + J / 90;
    opp.gripHP = Math.max(0, (opp.gripHP ?? 1) - J / 110 * (zone === 'bassin' ? 0.6 : 1));
    if (J > HIT_RIDER.gripLost && opp.grip && opp.gripHP < 0.35) { opp.grip = false; opp.gripT = 0; od.unbalanced = true; sim.events.push({ type: 'gripLost', who: opp.h.index, t: sim.time }); }
    if (J > HIT_RIDER.eject[zone] * ejK && opp.h.seat) { opp.h.standUp(true); opp.h.setState('au sol'); opp.h.fallCause = 'désarçonné';
      // éjection spectaculaire : projeté en l'air, vrille, membres qui battent ; son cheval continue sous lui (l'inertie l'emporte vers l'arrière de la selle)
      const ov = opp.horse.body.rb.linvel(), kk = 0.8 + 0.6 * ((sim.time * 7.31) % 1);
      for (const pn of ['chest', 'trunk', 'head']) opp.h.parts[pn].rb.applyImpulse({ x: dir.x * J * 0.85 * kk - ov.x * 3, y: J * 0.6 * kk, z: dir.z * J * 0.85 * kk - ov.z * 3 }, true);
      opp.h.parts.chest.rb.applyTorqueImpulse({ x: spin.x * J * 0.4, y: (kk - 1.1) * J * 0.5, z: spin.z * J * 0.4 }, true);
      for (const [pn, sg] of [['uarmL', 1], ['uarmR', -1], ['thighL', 1], ['thighR', -1]]) opp.h.parts[pn]?.rb.applyImpulse({ x: dir.z * J * 0.12 * sg, y: J * 0.1, z: -dir.x * J * 0.12 * sg }, true);
      opp.h.limpUntil = opp.h.t + 1.6; opp.h.muscle = 0.05; }
  }
  const head0 = zone === 'tête';
  sim.events.push({ type: 'slap', joute: true, zone, J, score: Math.round(J * 5), pos: { ...pt }, power: Math.min(1.2, J / 60), dmg: 0, head: head0, from: r.h.index, to: zone === 'cheval' ? null : opp.h.index, horseOf: zone === 'cheval' ? opp.h.index : null, t: sim.time, dir });
  sim.events.push({ type: 'jouteHit', zone, J, q, from: r.h.index, to: opp.h.index, pos: { ...pt }, t: sim.time });
}

// ---------- démembrement : impact extrême, le bras le plus proche du coup est arraché et part en l'air (vrai objet) ----------
function sever(sim, opp, pt, dir, J) {
  const h = opp.h; h.lostArm ||= {};
  let side = null, bd = 1e9; for (const sd of ['L', 'R']) { if (h.lostArm[sd]) continue; const t = h.parts['uarm' + sd].rb.translation(), d = M.vlen(M.vsub(t, pt)); if (d < bd) { bd = d; side = sd; } }
  if (!side) return;
  h.lostArm[side] = true; const arm = h.arms[side === 'L' ? ARM_L : ARM_R]; arm.lost = true;
  const ua = h.parts['uarm' + side].rb, o = h.outfit || {}, sleeve = o.topColor ?? 0x8a3a2a, skin = o.skin ?? 0xd8a080;
  const limb = sim.addBody({ kind: 'membre', pos: ua.translation(), q: ua.rotation(), mass: 4, damping: 0.1, friction: 0.8, cols: [
    { shape: 'cyl', size: [0.14, 0.06], color: sleeve }, { shape: 'cyl', size: [0.13, 0.05], off: [0, -0.28, 0], color: sleeve }, { shape: 'ball', size: [0.075], off: [0, -0.46, 0], color: skin }, { shape: 'ball', size: [0.065], off: [0, 0.14, 0], color: 0x8a1010 }] });
  limb.noGrab = true; const v = ua.linvel();
  limb.rb.setLinvel({ x: v.x + dir.x * J * 0.06, y: v.y + 2.5 + J * 0.015, z: v.z + dir.z * J * 0.06 }, true); limb.rb.setAngvel({ x: dir.z * 14, y: 6, z: -dir.x * 14 }, true);
  // les parties du bras restent (invisibles) attachées au corps, sans plus gêner personne
  for (const pn of ['uarm' + side, 'farm' + side]) for (const c of h.parts[pn].colliders || []) c.setCollisionGroups(groups(GROUP.BALL, 0));
  if (side === 'R' && opp.pick && !opp.pickLost) { opp.pickLost = true; const pk = opp.pick; pk.rb.setBodyType(sim.R.RigidBodyType.Dynamic, true); for (const c of pk.colliders) c.setCollisionGroups(groups(GROUP.BALL, GROUP.STATIC)); pk.rb.setLinvel({ x: v.x + dir.x * 3, y: v.y + 2, z: v.z + dir.z * 3 }, true); }
  if (side === 'L') opp.grip = false;
  sim.events.push({ type: 'dismember', who: h.index, side, pos: { ...ua.translation() }, dir, J, limb: limb.nid, t: sim.time });
}
// ---------- conduite : direction moins sensible, tendance à aller droit, maintien doux dans son couloir ----------
// (sans pilote automatique : la commande du joueur passe toujours ; l'aide ne fait que redresser quand on ne corrige pas,
//  amortir les oscillations, et éloigner de la lice quand on la frôle)
export const STEER = { userK: 0.62, userKFast: 0.38, straightK: 1.3, laneK: 0.6, liceGap: 0.62, liceK: 6, assistMax: 0.6 };   // (userKFast : à pleine vitesse, la direction est encore plus douce)
function jouteSteer(r, user) {
  const H = r.horse, p = H.body.rb.translation(), fx = Math.sin(H.heading), dir = fx >= 0 ? 1 : -1;
  const want = dir > 0 ? Math.PI / 2 : -Math.PI / 2; let he = H.heading - want; he = Math.atan2(Math.sin(he), Math.cos(he));
  const lat = p.z - r.lane, vz = H.body.rb.linvel().z;
  let assist = M.clamp(-he * STEER.straightK + (lat * STEER.laneK + vz * 0.12) * dir, -STEER.assistMax, STEER.assistMax);
  const vk = M.clamp((H.speed || 0) / HORSE.gallop, 0, 1), u = Math.abs(user) > 0.06 ? user * (STEER.userK + (STEER.userKFast - STEER.userK) * vk) : 0;
  let st = u ? u + assist * 0.3 : assist;
  // trop près de la lice : on s'en écarte (plus on la frôle, plus fort)
  // (sur toute la longueur : la lice est prolongée jusqu'aux départs ; on pousse toujours vers SON couloir, jamais vers celui d'en face)
  const gap = Math.abs(p.z); if (gap < STEER.liceGap && Math.abs(p.x) < JOUTE.half + 2) st += (STEER.liceGap - gap) * STEER.liceK * Math.sign(r.lane || p.z) * dir;
  return M.clamp(st, -1, 1);
}
// ---------- règles : manches, résultats ----------
export function tickJoute(round, sim, dt, rng) {
  const JT = round.joute, J = JOUTE; JT.t += dt;
  for (const r of round.players) { r.h.hp = CFG.hpMax; r.h.ko = false; }
  const [A, B] = round.duel;
  for (const r of round.duel) {
    const h = r.h, H = r.horse, ci = h.input.cart || {}, st = r.stats;
    if (JT.phase === 'charge') { H.input.throttle = (ci.push || 0) - (ci.brake || 0); H.input.steer = jouteSteer(r, ci.steer || 0); }
    h.input.seatLean = h.seat ? M.clamp(ci.lean || 0, -1, 1) : 0;
    st.topSpeed = Math.max(st.topSpeed, H.speed || 0);
    const rd = r.rd || (r.rd = {});
    if (H.fallen && !rd.horseFell && JT.phase === 'charge') { rd.horseFell = true; st.horseFalls++; }
    r.horseDownT = H.fallen ? (r.horseDownT || 0) + dt : 0;
    if (H.fallen && h.seat && r.horseDownT > 0.7) h.standUp(true);   // (pas de séparation d'office : la chute l'emporte d'abord, il se décroche ensuite)
    if (H.fallen && h.seat) h.muscle = Math.min(h.muscle ?? 1, 0.3);
    if (!h.seat && !rd.down && JT.phase === 'charge') { rd.down = true; rd.downT = JT.t; st.falls++; const o = round.duel.find((x) => x !== r); if (o) o.stats.ejects++; sim.events.push({ type: 'eject', who: h.index, t: sim.time }); }
    // temps avant le croisement (pour l'IA, et l'aide « Frappe ! » à l'écran)
    const o = round.duel.find((x) => x !== r); if (o) { const pa = H.body.rb.translation(), pb = o.horse.body.rb.translation(), va = H.body.rb.linvel(), vb = o.horse.body.rb.linvel();
      const gap = (pb.x - pa.x) * Math.sign(-r.side), close = (va.x - vb.x) * Math.sign(-r.side); r.ttc = gap > -0.5 && close > 0.5 ? gap / close : 99; }
  }
  if (JT.phase === 'prep') {
    if (JT.t < 0.05) for (const r of round.duel) { if (r.h.seat) r.h.standUp(); restoreRider(sim, r); placeHorse(r.horse, r.home.pos, r.home.yaw); mount(sim, r); r.rd = {}; r.pk = { ph: 'repos', t: 0, c: 0 }; if (r.h.bot) Object.assign(r.h.bot, { struck: false, aimHigh: rng() < 0.7, lead: 0.24 + (rng() - 0.5) * 0.14, prepAt: 0.5 + rng() * 1.0 }); }
    JT.msg = `${JT.final ? 'GRANDE FINALE · ' : JT.pairs.length > 1 ? `Duel ${JT.duelIdx + 1} / ${JT.pairs.length} · ` : ''}Charge ${JT.n + 1} / ${JT.maxCharges} · ${JT.t < 1.2 ? 'En place…' : JT.t < 2.2 ? 'Prêts…' : 'Chargez !'}`;
    if (JT.t > 2.6) { JT.phase = 'charge'; JT.t = 0; JT.sign0 = Math.sign(A.horse.body.rb.translation().x - B.horse.body.rb.translation().x); JT.crossT = null; JT.msg = 'Chargez !'; sim.events.push({ type: 'jouteGo', t: sim.time });
      // les deux chevaux se cabrent au signal, puis s'élancent (cabrage physique : horse.js, Hs.rear)
      for (const r of round.duel) if (r.horse && !r.horse.fallen) r.horse.rearReq = true; }
  } else if (JT.phase === 'charge') {
    const dx = A.horse.body.rb.translation().x - B.horse.body.rb.translation().x;
    if (JT.crossT == null && Math.sign(dx) !== JT.sign0) JT.crossT = JT.t;
    const anyDown = round.duel.some((r) => r.rd.down || r.rd.horseFell);
    const done = (JT.crossT != null && JT.t - JT.crossT > 1.8) || (anyDown && JT.t - Math.min(...round.duel.map((r) => r.rd.downT ?? 99)) > 2.2) || JT.t > 22;
    if (done) { const res = judge(round); JT.results.push(res); JT.n++; JT.phase = 'result'; JT.t = 0; JT.msg = res.text;
      if (res.winner) { res.winner.stats.won++; res.winner.stats.charges++; }
      sim.events.push({ type: 'jouteRound', n: JT.n, winner: res.winner?.h.index ?? null, t: sim.time }); }
  } else if (JT.phase === 'result') {
    if (JT.t > 3.6) {
      const wins = round.duel.map((r) => r.stats.won);
      if (JT.n >= JT.maxCharges || Math.max(...wins) >= 2) {
        const [A, B] = round.duel, w = A.stats.won !== B.stats.won ? (A.stats.won > B.stats.won ? A : B) : (A.stats.bestHit !== B.stats.bestHit ? (A.stats.bestHit > B.stats.bestHit ? A : B) : null);
        if (w) w.stats.duelWon++; JT.duels.push({ a: A.h.index, b: B.h.index, w: w ? w.h.index : null });
        sim.events.push({ type: 'jouteDuelEnd', winner: w ? w.h.index : null, t: sim.time });
        if (JT.final && w) w.stats.finalWon = 1;
        if (JT.duelIdx + 1 < JT.pairs.length) return startDuel(round, sim, JT.duelIdx + 1);
        /* plusieurs duels : grande finale entre les deux meilleurs (victoires, charges gagnées, plus beau coup) */
        if (JT.pairs.length > 1 && !JT.final) { const sc = (r) => r.stats.duelWon * 1000 + r.stats.charges * 30 + (r.stats.bestHit || 0), top = [...round.players].sort((x, y) => sc(y) - sc(x));
          JT.final = true; JT.pairs.push([top[0].h.index, top[1].h.index]); return startDuel(round, sim, JT.pairs.length - 1); }
        return endJoute(round, sim);
      }
      JT.phase = 'prep'; JT.t = 0;
    }
  }
  if (round.t > JT.limit) endJoute(round, sim);
}
// verdict d'une manche : uniquement des critères mesurés
function judge(round) {
  const [A, B] = round.duel, nm = (r) => r.name || r.h.name || 'Joueur';
  const outA = !!(A.rd.down || A.rd.horseFell), outB = !!(B.rd.down || B.rd.horseFell);
  const qA = (A.rd.best || 0) + (B.rd.unbalanced ? 12 : 0), qB = (B.rd.best || 0) + (A.rd.unbalanced ? 12 : 0);
  let winner = null, text;
  if (outA && outB) text = 'Les deux à terre : manche nulle';
  else if (outB) { winner = A; text = `${nm(A)} désarçonne ${nm(B)} !`; }
  else if (outA) { winner = B; text = `${nm(B)} désarçonne ${nm(A)} !`; }
  else if (Math.max(qA, qB) < PICK.minQ) text = 'Aucun coup net : manche nulle';
  else if (qA > qB * 1.15) { winner = A; text = `${nm(A)} frappe le mieux (${Math.round(qA)} contre ${Math.round(qB)})`; }
  else if (qB > qA * 1.15) { winner = B; text = `${nm(B)} frappe le mieux (${Math.round(qB)} contre ${Math.round(qA)})`; }
  else text = `Coups trop proches (${Math.round(qA)} / ${Math.round(qB)}) : manche nulle`;
  return { winner, text, qA: Math.round(qA), qB: Math.round(qB), outA, outB };
}
function endJoute(round, sim) {
  if (round.over) return;
  const JT = round.joute, nm = (r) => r.name || r.h.name || 'Joueur';
  for (const r of round.players) r.score = r.stats.duelWon * 12 + r.stats.charges * 4 + (r.stats.finalWon ? 15 : 0) + Math.min(6, Math.round((r.stats.bestHit || 0) / 15));
  const top = [...round.players].sort((a, b) => b.score - a.score), best = top[0];
  round.winnerPid = best && best.score > 0 && best.score > (top[1]?.score ?? -1) ? best.pid : null;
  if (JT.pairs.length === 1) { const [A, B] = round.duel, wa = A.stats.won, wb = B.stats.won; JT.msg = round.winnerPid ? `${nm(best)} remporte la joute (${Math.max(wa, wb)} – ${Math.min(wa, wb)}) !` : `Égalité (${wa} – ${wb}) !`; }
  else JT.msg = round.winnerPid ? `${nm(best)} remporte le tournoi de joute !` : 'Tournoi de joute : égalité en tête !';
  if (JT.final) { const f = round.players.find((r) => r.stats.finalWon); if (f) JT.msg = `${nm(f)} remporte la grande finale de la joute !`; }
  round.over = true; round.endT = round.t; sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time });
}

// ---------- IA : rester dans son couloir, charger, préparer la pioche et frapper au bon moment ----------
export function jouteBot(h, sim, round, dt, rng, D) {
  const r = round.byIdx.get(h.index), H = r?.horse, B = h.bot, inp = h.input; if (!H || !B) return;
  inp.x = inp.z = 0; inp.attack = false;
  const JT = round.joute, p = H.body.rb.translation(), dirX = -r.side;
  if (JT.phase !== 'charge' || !h.seat) { inp.cart = { steer: 0, push: 0, brake: 1, lean: 0 }; inp.pick = false; return; }
  const crossed = r.ttc === 99 && JT.crossT != null;
  // vise un point devant soi, dans son couloir
  const goal = { x: p.x + dirX * 9, z: r.lane }, want = Math.atan2(goal.x - p.x, goal.z - p.z); let d = want - H.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
  const end = Math.abs(p.x) > JOUTE.startX - 2 && Math.sign(p.x) === dirX;
  inp.cart = { steer: M.clamp(d * 2.2, -1, 1), push: crossed || end ? 0 : 1, brake: crossed || end ? 1 : 0, lean: 0 };
  // pioche : on prépare à l'approche, on relâche juste avant le croisement (la précision dépend de la difficulté)
  inp.aimPitch = B.aimHigh ? 0.35 : -0.35;
  if (!B.struck && r.ttc < (B.prepAt ?? 1.2) && r.ttc > B.lead) inp.pick = true;
  else if (inp.pick && r.ttc <= B.lead) { inp.pick = false; B.struck = true; }
  else if (!inp.pick) inp.pick = false;
}
