// ATTRAPE-MOI AU LASSO : CAVALIERS CONTRE PIÉTONS. Affrontement asymétrique dans la grande rue.
//  - Les cavaliers (1 pour 3 piétons : 2 contre 6 à 8 joueurs) sont à cheval, un lasso chacun. Ils attrapent les piétons,
//    les traînent derrière eux et les ramènent dans l'enclos (leur camp, au centre) : le prisonnier est validé, mis hors-jeu
//    (il va à la prison, sur le trottoir) et le cavalier récupère aussitôt son lasso (3 cordes au plus à la fois).
//  - Les piétons ont une pioche. Ils frappent les chevaux (qui titubent, puis tombent si les coups s'accumulent) et les cavaliers
//    (qui perdent l'équilibre puis vident les étriers) ; un cavalier à terre peut être mis KO à coups de pioche (définitif).
//    Un coup de pioche sur une corde la tranche : on sauve un coéquipier.
//  - Les charges : un cheval lancé qui percute un piéton l'envoie valdinguer (vitesse, angle, masse), et encaisse un peu le choc.
// Tout est physique : la boucle est un vrai objet lancé, la corde est un ressort à force limitée (rien n'est téléporté pendant
// le jeu), les capturés restent des ragdolls actifs, la pioche suit la vraie main et la force du coup vient de sa vitesse réelle.
// Fin : temps écoulé, tous les piétons prisonniers (victoire cavaliers) ou tous les cavaliers KO (victoire piétons).
// Au temps : prisonniers validés contre cavaliers KO × (piétons par cavalier).
import * as M from '../sim/math.js';
import { CFG, GROUP, groups } from '../sim/config.js';
import { CORRAL, RANCH, FENCE_BIT } from '../sim/arenas.js';
import { createHorse, stepHorse, shakeHorse, HORSE } from '../sim/horse.js';
import { mount, placeHorse, makePick, pickPoint, PICK } from './joute.js';

export const LASSO_MODE = { id: 'lasso', name: 'Attrape-moi au lasso', duration: 90, card: 'Cavaliers au lasso contre piétons à la pioche', len: '1 min 30',   // (9 déc. : 3 min → 1 min 30)
  goal: 'Cavaliers : capture le plus de piétons possible avant la fin du temps. Piétons : faites tomber les cavaliers et mettez-les KO à la pioche — quand tous sont KO, la partie s’arrête.',
  brief: ['Les rôles tournent à chaque manche : 1 cavalier pour 3 piétons.',
    'CAVALIER — clic maintenu : le lasso tourne (plus longtemps = plus loin), relâche pour lancer. Ramène tes prises dans l’enclos : un nouveau lasso à chaque prise validée (3 au plus).',
    'PIÉTON — clic maintenu : arme la pioche, relâche : frappe ; clic droit : lance-la (puis ramasse-la). Tête et jambes du cheval : il tombe plus vite. Un cavalier à terre peut remonter : mets-le KO avant ! Frappe une corde pour libérer un copain.'],
  keys: { pc: 'Cavalier : Z/Q/S/D, Espace saut, clic lasso · Piéton : Z/Q/S/D, Maj courir, clic pioche · Attrapé : clics répétés, clic droit = corde', touch: 'Joystick · Lasso / Pioche : maintenir puis relâcher · Attrapé : Se débattre, Corde' },
  rules: ['Une capture compte quand la prise arrive dans l’enclos encore attachée ; le piéton revient ensuite en jeu.', 'Un cavalier tombé peut remonter à cheval tant qu’il n’est pas KO.', 'Tous les cavaliers KO : victoire des piétons. Un cavalier encore debout à la fin : victoire des cavaliers.'] };
// l'enclos de validation, au centre de la rue ; la prison (sur le trottoir), où attendent les prisonniers validés
export const ZONE = CORRAL;
// cheval du lasso : conduite nerveuse (poursuite, demi-tours, traîne d'un capturé) : il démarre, freine et tourne vite, sans à-coup sec (entrées lissées 0.14 s, jerk limité)
export const LASSO_HORSE = { ...HORSE, gallop: 11.5, accel: 6.5, accelTop: 0.65, brake: 15, jerk: 22, throttleRate: 8, brakeRate: 22, inputTau: 0.07,
  turnWalk: 3.2, turnGallop: 1.75, turnAcc: 9, turnSmooth: 12, turnSlow: 0.8, grip: 1.25, turnGripCap: 1.25, yawK: 5200, yawD: 900,
  fallTilt: 68, uprightK: 4200, uprightD: 640, crashDv: 6.0, crashV: 6.5, crashRam: 8 };   // (plus stable : ce sont les coups de pioche qui doivent le faire tomber, pas la cohue)
export const LASSO = { maxLassos: 3, swingT: 1.3, vMin: 7, vMax: 17, flightT: 1.5, catchR: 1.0, immuneT: 2.5, Lmin: 3, Lmax: 6.5, k: 1300, c: 160, Fmax: 1700, breakF: 1380, breakT: 1.0, breakStretch: 7,
  slackK: 0.35, slackT: 6, snagT: 5, maxT: 60, dragV: 1.5, vCap: 10, struggle: 0.026, ropeHelp: 0.015, struggleDecay: 0.06 };
// la pioche des piétons (à pied : moins d'élan qu'à cheval ; footK règle la force du coup)
export const FPICK = { prepT: 0.55, strikeT: 0.3, recoverT: 0.42, reach: 3.0, footK: 0.58, cutR: 0.2, cutC: 0.6, ropeHP: 3, maxOn: 2, botK: 0.5 };   // (botK : les IA piétonnes frappent moins fort qu'un joueur — sinon la partie finit trop vite)   // (cutR, cutC : il faut viser la corde de près, pioche bien armée, pour la trancher)
// ce qu'encaissent cavaliers et chevaux (équilibrage : 3-4 bons coups pour vider un cavalier, 3 pour faire tomber un cheval,
// 2-3 pour mettre KO un cavalier au sol ; la jauge du cheval se recharge vite : l'encercler ne suffit pas, il faut frapper fort)
export const TEAM_HIT = { fallDmg: 14, ejectHead: 60, ejectChest: 58, ejectPelvis: 68, wobble: 125, balRegen: 0.18, horseFallJ: 96, horseBank: 215, horseBankDecay: 46, dmgSeated: 0.1, dmgDown: 0.32 };
// zones sensibles : la tête du cheval (il se cabre, perd l'équilibre), ses jambes (il trébuche : la chute vient vite), la tête du cavalier
export const ZONE_BONUS = { tête: 1.3, buste: 1.1, bassin: 1.0, 'cheval-tête': 1.4, 'cheval-jambe': 1.5, cheval: 1.0 };
// la pioche lancée : vitesse, force du choc (∝ vitesse relative), retour en main
// lancers de pioche des piétons IA : retenus (ils ne doivent pas désarçonner le joueur avant même qu'il ait commencé)
const hrand = (x) => { const v = Math.sin(x * 12.9898 + 4.1414) * 43758.5453; return v - Math.floor(v); };   // (hasard déterministe)
export const BOT_THROW = { melee: 6, start: 12, gap: 3.5, cd: 9, cdRand: 5, rate: 0.14, yawErr: 0.2, pitchErr: 0.07 };
export const THROW = { v: 17, loft: 0.06, lock: 0.3, k: 3.3, reach: 22, cone: 0.6, returnT: 7, pickupR: 1.4, cd: 0.5 };
// les charges de cheval sur un piéton
export const CHARGE = { vMin: 2.4, fall: 3.4, k: 0.78, kHead: 0.45, up: 0.3, cd: 0.8, horseK: 0.2 };

function makeLoop(sim, pos, vel) {
  const o = sim.addBody({ kind: 'lasso', pos, mass: 0.4, damping: 0.05, cols: [{ shape: 'cyl', size: [0.012, 0.6], color: 0xc8a060 }, { shape: 'cyl', size: [0.02, 0.36], off: [0, 0.01, 0], color: 0x8a6a40, vis: true }] });
  o.noGrab = true; o.lassoLoop = true; for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.BALL, 0));   // (aucun contact : la capture est calculée, le sol arrête la boucle)
  o.rb.setLinvel(vel, true); o.rb.setAngvel({ x: 0, y: 9, z: 0 }, true);
  return o;
}
const ARM_R = 1, vnorm = (v) => M.vscale(v, 1 / (M.vlen(v) || 1));
// point d'attache de la corde côté lanceur : la corne de la selle s'il est à cheval, sinon sa main
const SLOTS = [{ x: 0, y: 0.5, z: 0.24 }, { x: 0.18, y: 0.38, z: -0.3 }, { x: -0.18, y: 0.38, z: -0.3 }];   // (chaque corde a son anneau sur la selle : elles ne se confondent pas)
export const ropeFrom = (r, sim, slot = 0) => r.h.seat && r.horse ? M.vadd(r.horse.body.rb.translation(), M.qrot(r.horse.body.rb.rotation(), SLOTS[slot] || SLOTS[0])) : M.vadd(sim.handPos(r.h.arms[ARM_R]), { x: 0, y: -0.05 * slot, z: 0 });
export const lassosFree = (round, r) => r.team !== 'cav' ? 0 : LASSO.maxLassos - round.lasso.caps.filter((c) => c.by === r).length - (r.loop ? 1 : 0);
export const riders = (round) => round.players.filter((r) => r.team === 'cav');
export const walkers = (round) => round.players.filter((r) => r.team === 'pied');
const activeRider = (r) => r.team === 'cav' && !r.out;
const inPlay = (r) => r.team === 'pied' && !r.out;

export function createLasso(sim, R, round, players, rng, D, addPlayer) {
  round.lasso = { caps: [], loops: [], t: 0, valid: 0, ko: 0, msg: '' };
  sim.unbreakable = (o) => o.kind === 'lasso' || !!o.horse || o.kind === 'pioche';
  const n = players.length, nR = Math.max(1, Math.round(n / 4));
  // répartition automatique : les rôles tournent d'une manche à l'autre (chacun finit par monter à cheval)
  const rot = ((round.mi || 0) * nR) % n, isRider = (i) => { for (let k = 0; k < nR; k++) if ((rot + k) % n === i) return true; return false; };
  let iR = 0, iP = 0; const nP = n - nR;
  players.forEach((p, i) => {
    const cav = isRider(i);
    // cavaliers près de l'enclos ; piétons répartis aux deux bouts de la rue
    let pos, yaw;
    if (cav) { const a = iR++ / nR * Math.PI * 2; pos = { x: Math.cos(a) * 7, y: 0, z: Math.sin(a) * 4 }; yaw = Math.atan2(pos.x, pos.z); }
    else { const k = iP++, sd = k % 2 ? 1 : -1, row = Math.floor(k / 2); pos = { x: sd * (24 + (row % 2) * 3), y: 0, z: -6 + (row * 4.3) % 12 }; yaw = Math.atan2(-pos.x, 0); }
    const h = addPlayer(p, i, { x: pos.x, y: cav ? 2.2 : 1.0, z: pos.z }, yaw);
    h.noFight = true; h.noFallDmg = true; h.drunkExtra = 0; h.manualGetup = !p.bot; h.sprintFloor = 32;
    const rec = round.players[round.players.length - 1];
    Object.assign(rec, { team: cav ? 'cav' : 'pied', home: { pos, yaw }, ls: { ph: 'repos', t: 0, c: 0 }, pk: { ph: 'repos', t: 0, c: 0 }, struggle: 0, tugSeq: 0, remountT: 0, out: false });
    Object.assign(rec.stats, { role: cav ? 'cavalier' : 'piéton', caps: 0, valid: 0, steals: 0, escapes: 0, caught: 0, topSpeed: 0, charges: 0, trampled: 0, pickHits: 0, horseDowns: 0, unseats: 0, kos: 0, cuts: 0, prisoner: 0, koed: 0 });
    if (cav) {
      const H = createHorse(sim, pos, yaw, i * 3 + 2); H.owner = h; H.cfg = LASSO_HORSE; H.bank = 0; rec.horse = H;
      mount(sim, rec);
    } else rec.pick = makePick(sim, rec);
    { const bi = { tgt: null, swingFor: 0.6 + rng() * 0.5, tugT: 0, zig: rng() * 6, dodge: 0.45 + rng() * 0.45 * (D.aggro || 1), brave: 0.5 + rng() * 0.6, side: rng() < 0.5 ? 1 : -1, hold: 0.25 + rng() * 0.35 }; round.players[round.players.length - 1].botInit = bi; if (p.bot) Object.assign(h.bot, bi); }   /* (botInit : si un joueur en ligne se déconnecte, l'IA qui le remplace part de ces réglages) */
  });
  round.lasso.nR = nR; round.lasso.nP = nP;
  sim.substepHooks.push((dt) => lassoSubstep(round, sim, dt));
  sim.respawnAt = (h) => { const r = round.byIdx.get(h.index); return r?.home ? { x: r.home.pos.x, y: 1, z: r.home.pos.z } : { x: 0, y: 1, z: 0 }; };
}

// Clôture du ranch : un cheval arrêté contre elle alors qu'on veut passer (cavalier qui pousse vers elle, ou cheval seul qui
// rejoint son cavalier de l'autre côté) la saute de lui-même, avec un peu plus d'élan vers l'avant ; un cheval resté perché
// dessus (tronc au-dessus de la lisse) est poussé du côté où il allait. Dans les deux sens. Aucun téléport.
function fenceRecover(sim, r, H, h, ci, dt) {
  if (H.fallen || H.jumpPh) { r.fenceT = 0; r.perchT = 0; return; }
  const p = H.body.rb.translation(), { hx, hz } = RANCH;
  // bord le plus proche : normale vers l'extérieur, distance signée (> 0 : dehors)
  const ex = Math.abs(p.x) - hx, ez = Math.abs(p.z) - hz, alongX = Math.abs(ex) < Math.abs(ez) && Math.abs(p.z) < hz + 1.5;
  const n = alongX ? { x: Math.sign(p.x) || 1, z: 0 } : { x: 0, z: Math.sign(p.z) || 1 }, d = alongX ? ex : ez;
  if (Math.abs(d) > 2.6) { r.fenceT = 0; r.perchT = 0; return; }
  const fw = { x: Math.sin(H.heading), z: Math.cos(H.heading) }, across = -Math.sign(d || -1);   // (+1 : on veut sortir, −1 : on veut rentrer)
  let want = 0;
  if (h.seat) { const f = fw.x * n.x + fw.z * n.z; if ((ci.push || 0) > 0.3 && Math.abs(f) > 0.6) want = Math.sign(f); }
  else if (!r.out) { const t = h.parts.trunk.rb.translation(), dt2 = alongX ? Math.abs(t.x) - hx : Math.abs(t.z) - hz; if (Math.sign(dt2) !== Math.sign(d) && Math.abs(dt2) > 0.4) want = -Math.sign(d); }
  // perché sur la lisse (le tronc ne descend ni d'un côté ni de l'autre) : on le fait basculer du côté visé
  if (Math.abs(d) < 0.5 && p.y > 1.45) { r.perchT = (r.perchT || 0) + dt; if (r.perchT > 0.8) { const s = want || (d > 0 ? -1 : 1), m = H.mass; H.body.rb.applyImpulse({ x: n.x * s * m * 2.5, y: m * 1.5, z: n.z * s * m * 2.5 }, true); r.perchT = 0; } }
  else r.perchT = 0;
  const stuck = want && want === across && Math.abs(d) < 1.8 && Math.abs(H.speed || 0) < 1.4;
  r.fenceT = stuck ? (r.fenceT || 0) + dt : 0;
  if (r.fenceT > 0.6) { r.fenceT = -1.2;   // (puis un temps de recharge avant de réessayer)
    // on s'aligne face à la clôture (le contrôle de lacet tourne le corps), et on saute avec un supplément d'élan vers l'avant
    H.heading = Math.atan2(n.x * want, n.z * want); H.jumpBoost = 2.8; H.input.jump = true; H.jumpReq = 0.35;
    sim.events.push({ type: 'horseFenceJump', hid: H.id, t: sim.time }); }
}
function lassoSubstep(round, sim, dt) {
  const L = round.lasso;
  for (const r of round.players) {
    if (r.team === 'cav') {
      const H = r.horse, h = r.h;
      // cheval sans cavalier : il revient doucement vers lui (ou s'arrête si son cavalier est KO) ; sinon il obéit aux commandes
      if (!h.seat) { const p = H.body.rb.translation(), t = h.parts.trunk.rb.translation(), d = Math.hypot(t.x - p.x, t.z - p.z), want = Math.atan2(t.x - p.x, t.z - p.z);
        let a = want - H.heading; a = Math.atan2(Math.sin(a), Math.cos(a)); H.input.steer = M.clamp(a * 1.5, -1, 1); H.input.throttle = d > 2.5 && !r.out ? (H.speed < 1.6 ? 0.6 : -0.3) : -1; }
      H.bank = Math.max(0, (H.bank || 0) - TEAM_HIT.horseBankDecay * dt);
      // bien calé en selle (comme à la joute quand on tient le pommeau) : seuls les coups et les chutes du cheval le désarçonnent, pas la cohue
      H.body.holdForce = H.fallen ? 220 : 1500; H.body.ejectErr = 0.5;
      stepHorse(H, sim, dt);
      stepLassoArm(round, sim, r, dt);
      chargeCheck(round, sim, r, dt);
    } else stepFootPick(round, sim, r, dt);
  }
  // boucles en vol : capture si elles passent près d'un piéton encore en jeu, sinon elles retombent
  for (const lp of [...L.loops]) {
    lp.t += dt; const p = lp.o.rb.translation();
    let caught = null, cd = LASSO.catchR;
    for (const v of round.players) { if (!inPlay(v) || (v.immuneT || 0) > sim.time || v.respawnT) continue;
      for (const pn of ['chest', 'trunk', 'head']) { const q = v.h.parts[pn].rb.translation(), d = M.vlen(M.vsub(p, q)); if (d < cd) { cd = d; caught = v; } } }
    if (caught) { capture(round, sim, lp.by, caught); removeLoop(round, sim, lp); continue; }
    lp.minD = Math.min(lp.minD ?? 9, ...round.players.filter(inPlay).map((v) => M.vlen(M.vsub(p, v.h.parts.chest.rb.translation()))));
    if (lp.t > LASSO.flightT || p.y < 0.15) { removeLoop(round, sim, lp); sim.events.push({ type: 'lassoMiss', who: lp.by.h.index, minD: lp.minD, t: sim.time }); }
  }
  // cordes tendues : ressort à force limitée entre la selle du lanceur et le buste de la prise
  for (const cap of [...L.caps]) pullRope(round, sim, cap, dt);
  stepThrownPicks(round, sim, dt);
}
function removeLoop(round, sim, lp) { const L = round.lasso; L.loops.splice(L.loops.indexOf(lp), 1); sim.removeProp(lp.o); lp.by.loop = null; }
function capture(round, sim, by, v) {
  const L = round.lasso, old = L.caps.find((c) => c.v === v);
  if (old) { L.caps.splice(L.caps.indexOf(old), 1); by.stats.steals++; sim.events.push({ type: 'lassoSteal', who: by.h.index, from: old.by.h.index, on: v.h.index, t: sim.time }); }
  by.stats.caps++;
  const used = new Set(L.caps.filter((c) => c.by === by).map((c) => c.slot)), slot = [0, 1, 2].find((k) => !used.has(k)) ?? 0;
  const d = M.vlen(M.vsub(v.h.parts.chest.rb.translation(), ropeFrom(by, sim, slot)));
  // (longueurs un peu différentes : les prises ne s'empilent pas les unes sur les autres derrière le cheval)
  L.caps.push({ by, v, slot, L: M.clamp(d, LASSO.Lmin, LASSO.Lmax) + slot * 0.8, t: 0, overT: 0, slackT: 0, snagT: 0, pullT: 0, F: 0 });
  v.caught = true; v.struggle = 0; v.stats.caught++; v.pk.ph = 'repos';
  sim.events.push({ type: 'lassoCatch', who: by.h.index, on: v.h.index, pos: { ...v.h.parts.chest.rb.translation() }, t: sim.time });
}
function release(round, sim, cap, why, by = null) {
  const L = round.lasso, i = L.caps.indexOf(cap); if (i < 0) return; L.caps.splice(i, 1);
  cap.v.caught = false; cap.v.struggle = 0;
  sim.events.push({ type: 'lassoFree', who: cap.v.h.index, by: cap.by.h.index, why, cutter: by?.h.index ?? null, pos: { ...cap.v.h.parts.chest.rb.translation() }, t: sim.time });
}
function pullRope(round, sim, cap, dt) {
  const A = ropeFrom(cap.by, sim, cap.slot), v = cap.v, ch = v.h.parts.chest.rb, tr = v.h.parts.trunk.rb, V = ch.translation(), d = M.vsub(A, V), dl = M.vlen(d) || 1, n = M.vscale(d, 1 / dl);
  cap.t += dt; cap.A = A;
  // le capturé tient la corde : il tire moins fort sur lui, et ça l'aide à se dégager
  const grab = !!v.h.input.rope && v.h.state !== 'au sol' ? 1 : v.h.input.rope ? 0.6 : 0;
  let F = 0;
  const vA = cap.by.h.seat ? cap.by.horse.body.rb.linvel() : cap.by.h.parts.chest.rb.linvel();
  if (dl > cap.L) { const vrel = M.vdot(M.vsub(ch.linvel(), vA), M.vscale(n, -1)); F = Math.min(LASSO.Fmax, LASSO.k * (dl - cap.L) + LASSO.c * Math.max(0, vrel)); }
  // pas de traîne à une vitesse folle : au-delà, la corde tire moins
  const sp = M.vlen(ch.linvel()); if (sp > LASSO.vCap) F *= M.clamp(1 - (sp - LASSO.vCap) / 4, 0.2, 1);
  F *= 1 - 0.4 * grab; cap.F = F;
  if (F > 0) {
    ch.applyImpulse(M.vscale(n, F * 0.6 * dt), true); tr.applyImpulse(M.vscale(n, F * 0.4 * dt), true);
    // la traction se répercute sur le cheval (surtout au centre : il reste maniable) et sur le cavalier qui tient la corde
    const by = cap.by;
    if (by.h.seat) { const HB = by.horse.body.rb, nh = { x: n.x, y: n.y * 0.5, z: n.z }; HB.applyImpulse(M.vscale(nh, -F * 0.45 * dt), true); HB.applyImpulseAtPoint(M.vscale(nh, -F * 0.06 * dt), A, true); by.h.parts.chest.rb.applyImpulse(M.vscale(n, -F * 0.04 * dt), true); }
    else by.h.parts.chest.rb.applyImpulse(M.vscale(n, -F * 0.5 * dt), true);
    if (F > 1420 && by.h.seat && (cap._shk || 0) < sim.time) { shakeHorse(by.horse, F / 30, M.vscale(n, -1), A, 999); cap._shk = sim.time + 0.5; }
    // tiré fort : debout, on part au sol (ragdoll) et on est traîné
    cap.pullT = F > 650 ? cap.pullT + dt : 0;
    if (cap.pullT > 0.35 && v.h.state === 'debout') { v.h.setState('au sol'); v.h.fallCause = 'lasso'; }
  }
  // ruptures : trop tendue trop longtemps, détendue, coincée, ou trop longtemps
  // (traîner une prise au galop tend la corde au maximum en permanence : ça ne la casse pas ; seule une corde étirée bien au-delà de sa longueur — prise coincée, tirée dans l'autre sens — finit par lâcher)
  cap.overT = F > LASSO.breakF && dl > cap.L + LASSO.breakStretch ? cap.overT + dt : Math.max(0, cap.overT - dt);
  cap.slackT = dl < cap.L * LASSO.slackK ? cap.slackT + dt : 0;
  if ((cap._rayN = (cap._rayN || 0) + 1) % 8 === 0) { const ray = new sim.R.Ray(V, n), hit = sim.world.castRay(ray, dl - 0.3, true, undefined, groups(GROUP.STATIC, GROUP.STATIC | FENCE_BIT), undefined, undefined, (c) => { const b = c.parent(); return !!b && b.isFixed(); });
    const hp = hit ? M.vadd(V, M.vscale(n, hit.timeOfImpact ?? hit.toi ?? 0)) : null; cap.snag = !!hit && hp.y > 0.3 && F > 250; }   // (le sol ne compte pas, et une corde molle ne se « coince » pas)
  cap.snagT = cap.snag && sp < 1.2 ? cap.snagT + dt : Math.max(0, cap.snagT - dt);   // (coincée = corde prise dans un obstacle ET prise immobilisée ; si elle glisse et suit, ça continue)
  // se débattre : appuis répétés (les IA tapent aussi), la corde tenue aide
  v.struggle = Math.max(0, v.struggle - LASSO.struggleDecay * dt) + (grab ? LASSO.ropeHelp * dt : 0);
  v.pullK = 1 - Math.min(0.6, F / 2500);   // (traîné fort, on a du mal à se débattre)
  const why = cap.by.out ? 'cavalier tombé' : cap.overT > LASSO.breakT ? 'trop tendue' : cap.slackT > LASSO.slackT ? 'détendue' : cap.snagT > LASSO.snagT ? 'coincée' : cap.t > LASSO.maxT ? 'trop longue' : v.struggle >= 1 ? 'libéré' : null;
  if (why) { if (why === 'libéré') v.stats.escapes++; release(round, sim, cap, why); return; }
  // arrivée dans l'enclos encore attaché : prisonnier validé (hors-jeu, il part à la prison), le lasso redevient disponible
  const TV = tr.translation();
  if (Math.min(Math.hypot(V.x - ZONE.x, V.z - ZONE.z), Math.hypot(TV.x - ZONE.x, TV.z - ZONE.z)) < ZONE.r) {
    const by = cap.by; by.stats.valid++; round.lasso.valid++; release(round, sim, cap, 'validée');
    v.stats.prisoner++; v.respawnT = sim.time + 1.4;   // (la prise validée revient en jeu : réapparaît à un bout de la rue, libre, un instant intouchable)
    sim.events.push({ type: 'lassoValid', who: by.h.index, on: v.h.index, n: by.stats.valid, pos: { ...V }, t: sim.time });
  }
}
// ---------- charges : un cheval lancé qui percute un piéton l'envoie valdinguer ----------
// (la poussée dépend de la vitesse relative, de l'angle — de face, ça projette ; en biais, ça renverse — et des masses :
//  le cheval est bien plus lourd, il ne perd qu'un peu de vitesse ; à très grande vitesse il peut tituber)
function chargeCheck(round, sim, r, dt) {
  const H = r.horse, T = H.body.rb, vH = T.linvel(), spH = Math.hypot(vH.x, vH.z); if (spH < CHARGE.vMin || H.fallen) return;
  const pT = T.translation(), qi = M.qconj(T.rotation()), dirH = { x: vH.x / spH, y: 0, z: vH.z / spH };
  for (const g of round.players) {
    if (g.team !== 'pied' || g.out || (g._chg?.[H.id] || 0) > sim.time) continue;
    if (round.lasso.caps.some((c) => c.v === g && c.by === r)) continue;   // (sa propre prise, au bout de sa corde : on ne la piétine pas exprès)
    let hit = null;
    for (const pn of ['chest', 'trunk', 'thighL', 'thighR']) { const pp = g.h.parts[pn]?.rb.translation(); if (!pp) continue; const l = M.qrot(qi, M.vsub(pp, pT));
      if (Math.abs(l.x) < 0.62 && l.z > -1.0 && l.z < 1.75 && l.y > -1.35 && l.y < 0.95) { hit = pp; break; } }
    if (!hit) continue;
    const vP = g.h.parts.trunk.rb.linvel(), dx = hit.x - pT.x, dz = hit.z - pT.z, dl = Math.hypot(dx, dz) || 1;
    // direction de projection : un mélange de la direction du cheval et de l'écart au centre (de face : droit devant ; de côté : sur le côté)
    const off = { x: dx / dl, y: 0, z: dz / dl }, headOn = M.clamp(M.vdot(off, dirH), 0, 1), n = vnorm(M.vadd(M.vscale(dirH, 0.4 + 0.6 * headOn), M.vscale(off, 0.6)));
    const vn = (vH.x - vP.x) * n.x + (vH.z - vP.z) * n.z; if (vn < CHARGE.vMin) continue;
    const dv = vn * (CHARGE.k + CHARGE.kHead * headOn) * M.clamp(1.15 - 0.002 * ((g.h.mass || 75) - 75), 0.8, 1.2), up = dv * CHARGE.up * (0.5 + headOn);
    const rnd = ((sim.time * 9.17 + g.h.index * 0.37) % 1) - 0.5;
    for (const [pn, part] of Object.entries(g.h.parts)) { const rb = part.rb, m = rb.mass(), kk = pn === 'chest' || pn === 'trunk' || pn === 'head' ? 1 : 0.8;
      rb.applyImpulse({ x: n.x * dv * m * kk, y: up * m * kk, z: n.z * dv * m * kk }, true); }
    g.h.parts.chest.rb.applyTorqueImpulse({ x: -n.z * dv * 1.6 + rnd * 4, y: rnd * dv * 1.2, z: n.x * dv * 1.6 }, true);   // (il part en vrille)
    if (dv > CHARGE.fall && g.h.state !== 'au sol') { g.h.setState('au sol'); g.h.fallCause = 'charge'; }
    if (dv > CHARGE.fall) { g.h.limpUntil = g.h.t + 0.5 + dv * 0.09; g.h.muscle = Math.min(g.h.muscle ?? 1, 0.15); g.pk.ph = 'repos'; }
    // le cheval encaisse un peu (il garde son inertie) ; à très grande vitesse, il titube
    T.applyImpulse(M.vscale(n, -(g.h.mass || 75) * dv * CHARGE.horseK), true); H.noCrashUntil = sim.time + 0.35;   // (percuter un piéton n'est pas un crash : le cheval garde son élan)
    (g._chg ||= {})[H.id] = sim.time + CHARGE.cd;
    r.stats.charges++; g.stats.trampled++;
    sim.events.push({ type: 'charge', who: r.h.index, to: g.h.index, v: vn, dv, pos: { ...hit }, t: sim.time });
  }
}
// ---------- la pioche des piétons ----------
// maintenir : armer (le bras monte derrière la tête) ; relâcher : le coup part vers la cible la plus proche devant soi
// (cavalier si on vise haut ou s'il est à portée, sinon le cheval) ; la force vient de la vitesse réelle du fer.
function stepFootPick(round, sim, r, dt) {
  const h = r.h, arm = h.arms[ARM_R], o = r.pick, P = r.pk;
  if (!o) return;
  // pioche lancée : la main est vide (celle qu'on tient est rangée sous le sol) jusqu'à ce qu'on la ramasse
  if (r.thrown) { o.rb.setNextKinematicTranslation({ x: 0, y: -40, z: 0 }); arm.override = null; P.ph = 'repos'; P.t = 0; r.pickPrev = null; return; }
  // lancer : maintenir = viser (vue à la première personne et trajectoire en pointillés côté joueur, bras armé), relâcher = lancer ;
  // les IA lancent d'un coup (visée calculée)
  const canThrow = !arm.lost && !r.out && !r.caught && h.state === 'debout' && sim.time > (r.throwCD || 0);
  if (h.input.pickThrow && canThrow && !h.isBot) { r.pkAim = (r.pkAim || 0) + dt; P.ph = 'repos'; arm.override = { dir: vnorm({ x: arm.s * 0.25, y: 0.75, z: -0.55 }), el: 1.2, g: 2 }; o.rb.setNextKinematicTranslation(sim.handPos(arm)); o.rb.setNextKinematicRotation(arm.hand.rb.rotation()); r._thrW = true; return; }
  if (r.pkAim && !h.input.pickThrow) { const ok = r.pkAim > 0.12 && canThrow; r.pkAim = 0; r._thrW = false; if (ok) { throwPick(round, sim, r); return; } }
  if (!canThrow) r.pkAim = 0;
  if (h.isBot && h.input.pickThrow && !r._thrW && canThrow) { r._thrW = true; throwPick(round, sim, r); return; }
  r._thrW = !!h.input.pickThrow;
  o.rb.setNextKinematicTranslation(sim.handPos(arm)); o.rb.setNextKinematicRotation(arm.hand.rb.rotation());
  if (arm.lost || r.out || r.caught || h.state === 'au sol' || h.state === 'se relève') { arm.override = r.out || r.caught || h.state === 'au sol' ? null : arm.override; if (h.state === 'au sol' || r.caught || r.out) arm.override = null; P.ph = 'repos'; P.t = 0; r.pickPrev = null; return; }
  const want = !!h.input.pick; P.t += dt;
  if (P.ph === 'repos' && want) { P.ph = 'prepa'; P.t = 0; P.c = 0; }
  if (P.ph === 'prepa') { P.c = Math.min(1, P.t / FPICK.prepT);
    if (!want && P.t > 0.1) { P.ph = 'frappe'; P.t = 0; P.hit = false; P.cut = false; P.tgt = footTarget(round, r); sim.events.push({ type: 'pickSwing', who: h.index, c: P.c, t: sim.time }); } }
  if (P.ph === 'frappe' && P.t > FPICK.strikeT) { P.ph = 'retour'; P.t = 0; }
  if (P.ph === 'retour' && P.t > FPICK.recoverT) { P.ph = 'repos'; P.t = 0; }
  const s = arm.s, qC = h.parts.chest.rb.rotation();
  if (P.ph === 'prepa') arm.override = { dir: vnorm({ x: s * 0.3, y: 0.9, z: -0.35 - 0.2 * P.c }), el: 1.4 + 0.3 * P.c, g: 1.6 };
  else if (P.ph === 'frappe') {
    const sh = h.jointWorld(arm.shoulder), tg = P.tgt ? leadPoint(P.tgt.part, h, Math.max(0.02, 0.12 - P.t)) : null;
    const dirW = tg ? M.vsub(tg, sh) : M.qrot(qC, { x: s * 0.15, y: M.clamp((h.input.aimPitch || 0) * 1.4, -0.6, 1), z: 1 });
    arm.override = { dir: vnorm(M.qrot(M.qconj(qC), dirW)), el: 0.08, g: 3.4 + 2 * P.c };
    if (P.t > 0.03) footPickHit(round, sim, r, dt);
  } else if (P.ph === 'retour') arm.override = { dir: vnorm({ x: s * 0.3, y: -0.5, z: 0.6 }), el: 0.6, g: 1.2 };
  else arm.override = { dir: vnorm({ x: s * 0.45, y: -0.55, z: 0.45 }), el: 0.9, g: 1.1 };   // au repos : pioche tenue le long du corps
  r.pickPrev = { head: pickPoint(o, -PICK.len + 0.03, 0.06), t: sim.time };
}
// ---------- la pioche lancée ----------
// visée aidée : le cavalier le plus proche de la direction visée, à portée ; tir tendu calculé (cible en mouvement)
function throwPick(round, sim, r) {
  const h = r.h, hp = sim.handPos(h.arms[ARM_R]), from = { x: hp.x, y: hp.y + 0.3, z: hp.z }, yaw = h.input.aimYaw ?? h.heading;
  let best = null, bs = 1e9;
  if (!h.isBot) { const A = pickThrowAim(h, sim, round); return launchPick(round, sim, r, A.from, A.vel, !!A.lock); }
  for (const o of riders(round)) { if (o.out) continue; const part = o.h.seat || o.h.state !== 'au sol' ? o.h.parts.chest : o.h.parts.trunk, q = part.rb.translation(), d = Math.hypot(q.x - from.x, q.z - from.z);
    if (d > THROW.reach || d < 0.8) continue; let a = Math.atan2(q.x - from.x, q.z - from.z) - yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (a > THROW.cone) continue;
    const sc = d * 0.05 + a; if (sc < bs) { bs = sc; best = part; } }
  let vel;
  if (best) { const tv = best.rb.linvel(); let ap = best.rb.translation();
    for (let k = 0; k < 3; k++) { const T = Math.hypot(ap.x - from.x, ap.z - from.z) / (THROW.v * 0.92); const q = best.rb.translation(); ap = { x: q.x + tv.x * T, y: q.y + 0.05, z: q.z + tv.z * T }; }
    const dx = Math.hypot(ap.x - from.x, ap.z - from.z), dy = ap.y - from.y, g = 9.81, v2 = THROW.v ** 2, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
    const pitch = disc > 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * dx)) : 0.5, ay = Math.atan2(ap.x - from.x, ap.z - from.z) + (h.isBot ? (hrand(sim.time + h.index * 3.1) - 0.5) * 2 * BOT_THROW.yawErr : 0);
    const pe = pitch + (h.isBot ? (hrand(sim.time * 1.7 + h.index) - 0.5) * 2 * BOT_THROW.pitchErr : 0);
    vel = { x: Math.sin(ay) * Math.cos(pe) * THROW.v, y: Math.sin(pe) * THROW.v, z: Math.cos(ay) * Math.cos(pe) * THROW.v };
  } else { const pitch = M.clamp(0.2 + (h.input.aimPitch || 0) * 1.2, -0.2, 0.9); vel = { x: Math.sin(yaw) * Math.cos(pitch) * THROW.v, y: Math.sin(pitch) * THROW.v, z: Math.cos(yaw) * Math.cos(pitch) * THROW.v }; }
  launchPick(round, sim, r, from, vel, !!best);
}
// la visée du joueur : la direction de la caméra (vue à la première personne), un poil en cloche ; même calcul pour la trajectoire affichée
// visée semi-automatique : si le viseur est bien dans la direction d'une cible (tête ou buste du cavalier, tête du cheval ;
// écart < THROW.lock), le lancer se cale dessus (tir tendu calculé, cible en mouvement) ; sinon il part là où l'on vise
export function pickThrowAim(h, sim, round = null) {
  const hp = sim.handPos(h.arms[ARM_R]), from = { x: hp.x, y: hp.y + 0.3, z: hp.z }, yaw = h.input.aimYaw ?? h.heading;
  const vp = h.input.throwPitch != null ? h.input.throwPitch : 0.2 + (h.input.aimPitch || 0) * 1.2, pitch = M.clamp(vp + THROW.loft, -0.6, 1.2);
  const hv = h.parts.chest.rb.linvel();
  if (round) {
    // calage : on regarde seulement la direction (gauche/droite) de la caméra — en vue large, c'est ce qu'on maîtrise ;
    // sur un cavalier en selle on vise sa tête (caméra très plongeante : la tête du cheval), à terre son buste
    let best = null, bs = 1e9; const low = (h.input.aimPitch ?? 0) < -0.2;
    for (const o of riders(round)) { if (o.out) continue;
      const cands = o.h.seat ? [['cavalier', o.h.parts.head, low ? 0.25 : 0], ['cheval', o.horse.parts.tete, low ? 0 : 0.25]] : [['cavalier', o.h.parts.chest, 0]];
      if (!o.h.seat && !o.horse.fallen) cands.push(['cheval', o.horse.parts.tete, 0.3]);
      for (const [kind, part, pen] of cands) { const q = part.rb.translation(), dx = q.x - from.x, dz = q.z - from.z, dl = Math.hypot(dx, dz); if (dl > THROW.reach || dl < 1) continue;
        let a = Math.atan2(dx, dz) - yaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (a > THROW.lock) continue;
        const sc = a + pen + dl * 0.004; if (sc < bs) { bs = sc; best = { part, kind }; } } }
    if (best) { const tv = best.part.rb.linvel(); let ap = best.part.rb.translation();
      for (let k = 0; k < 3; k++) { const T = Math.hypot(ap.x - from.x, ap.z - from.z) / (THROW.v * 0.95), q = best.part.rb.translation(); ap = { x: q.x + (tv.x - hv.x * 0.5) * T, y: q.y, z: q.z + (tv.z - hv.z * 0.5) * T }; }
      const dx = Math.hypot(ap.x - from.x, ap.z - from.z), dy = ap.y - from.y, g = 9.81, v2 = THROW.v ** 2, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
      if (disc > 0) { const pt = Math.atan((v2 - Math.sqrt(disc)) / (g * dx)), ay = Math.atan2(ap.x - from.x, ap.z - from.z);
        return { from, vel: { x: Math.sin(ay) * Math.cos(pt) * THROW.v + hv.x * 0.5, y: Math.sin(pt) * THROW.v, z: Math.cos(ay) * Math.cos(pt) * THROW.v + hv.z * 0.5 }, lock: best.kind, part: best.part }; } }
  }
  return { from, vel: { x: Math.sin(yaw) * Math.cos(pitch) * THROW.v + hv.x * 0.5, y: Math.sin(pitch) * THROW.v, z: Math.cos(yaw) * Math.cos(pitch) * THROW.v + hv.z * 0.5 } };
}
function launchPick(round, sim, r, from, vel, aimed) {
  const h = r.h;
  const f = sim.addBody({ kind: 'pioche lancée', pos: from, mass: 1.5, damping: 0.02, cols: [
    { shape: 'cyl', size: [PICK.len / 2, 0.022], off: [0, -PICK.len / 2 + 0.06, 0], color: 0x9a7448 },
    { shape: 'box', size: [0.032, 0.04, 0.2], off: [0, -PICK.len + 0.03, 0.06], color: 0x5e5c58 },
    { shape: 'box', size: [0.022, 0.03, 0.12], off: [0, -PICK.len + 0.03, 0.31], color: 0x8a8884 },
    { shape: 'box', size: [0.05, 0.035, 0.07], off: [0, -PICK.len + 0.03, -0.17], color: 0x6e6c68 }] });
  { const c0 = f.rb.worldCom ? f.rb.worldCom() : from, p0 = f.rb.translation(); f.rb.setTranslation({ x: from.x + p0.x - c0.x, y: from.y + p0.y - c0.y, z: from.z + p0.z - c0.z }, true); }   // (son centre de gravité part exactement du point visé)
  f.noGrab = true; for (const c of f.colliders) c.setCollisionGroups(groups(GROUP.BALL, GROUP.STATIC | FENCE_BIT));   // (elle rebondit sur le sol et la clôture ; les chocs sur les cavaliers sont calculés)
  if (h.isBot) { const hv = h.parts.chest.rb.linvel(); vel = { x: vel.x + hv.x * 0.5, y: vel.y, z: vel.z + hv.z * 0.5 }; } f.rb.setLinvel(vel, true);
  const yawV = Math.atan2(vel.x, vel.z); f.rb.setAngvel({ x: Math.cos(yawV) * 14, y: 0, z: -Math.sin(yawV) * 14 }, true);   // (elle tournoie)
  r.thrown = { o: f, t: sim.time, done: false }; r.throwCD = sim.time + THROW.cd; r.stats.throwsP = (r.stats.throwsP || 0) + 1;
  sim.events.push({ type: 'pickThrow', who: h.index, aimed, t: sim.time }, { type: 'propAdd', t: sim.time });
}
function stepThrownPicks(round, sim, dt) {
  for (const r of round.players) { const T = r.thrown; if (!T) continue; const f = T.o;
    if (f.removed) { r.thrown = null; continue; }
    const v = f.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z), age = sim.time - T.t;
    if (!T.done && sp > 3) {
      // (le choc se juge sur la course de la pioche — son centre de gravité, qui suit la trajectoire visée — pas sur le fer qui tournoie autour)
      const c = f.rb.worldCom ? f.rb.worldCom() : pickPoint(f, -PICK.len * 0.5, 0), cp = T.prevC || c, pts = [c, { x: (c.x + cp.x) / 2, y: (c.y + cp.y) / 2, z: (c.z + cp.z) / 2 }]; T.prevC = { x: c.x, y: c.y, z: c.z };
      outer: for (const opp of riders(round)) { if (opp.out) continue;
        const zones = [['tête', opp.h.parts.head, 0.2], ['buste', opp.h.parts.chest, 0.28], ['bassin', opp.h.parts.trunk, 0.24]];
        if (!opp.horse.fallen || opp.h.seat) { zones.push(['cheval-tête', opp.horse.parts.tete, 0.2], ['cheval-tête', opp.horse.parts.encolure, 0.2], ['cheval', opp.horse.parts.tronc, 0.42]); for (const L of opp.horse.legs) zones.push(['cheval-jambe', L.lo, 0.17]); }
        // (la zone touchée : celle où le fer est le plus « dedans » — la tête n'est pas masquée par le buste juste en dessous)
        const pts2 = [...pts, ...[0.02, 0.04, 0.06].flatMap((tt) => pts.slice(0, 1).map((q) => ({ x: q.x + v.x * tt, y: q.y + v.y * tt, z: q.z + v.z * tt })))];   // (et un peu plus loin sur sa course)
        if (!zones.some(([, part, rad]) => pts.some((pt) => M.vlen(M.vsub(pt, part.rb.translation())) < rad + 0.2))) continue;   // (marge un peu plus large : viser au doigt n'est pas précis)
        let hit = null, bestK = 1; for (const [zone, part, rad] of zones) for (const pt of pts2) { const k = M.vlen(M.vsub(pt, part.rb.translation())) / (rad + 0.2); if (k < bestK) { bestK = k; hit = [zone, part, rad, pt]; } }
        if (hit) { const [zone, part, , pt] = hit;
          const vT = part.rb.linvel(), rel = M.vsub(v, vT), rl = M.vlen(rel) || 1, J = THROW.k * rl * (r.h.isBot ? FPICK.botK : 1);
          teamPickHit(round, sim, r, opp, zone, part, pt, dt, { J, dir: vnorm({ x: rel.x / rl, y: rel.y / rl * 0.3, z: rel.z / rl }) });
          T.done = true; f.rb.setLinvel({ x: -v.x * 0.15, y: 1.5, z: -v.z * 0.15 }, true); r.stats.throwHits = (r.stats.throwHits || 0) + 1; break outer; } }
    }
    if (sp < 3 && age > 0.4) T.done = true;
    // on la ramasse en passant dessus (ou elle revient toute seule au bout d'un moment)
    const fp = f.rb.translation(), tp = r.h.parts.trunk.rb.translation();
    if ((T.done && age > 0.5 && Math.hypot(fp.x - tp.x, fp.z - tp.z) < THROW.pickupR && r.h.state === 'debout') || age > THROW.returnT || fp.y < -5) {
      sim.removeProp(f); r.thrown = null; sim.events.push({ type: 'pickBack', who: r.h.index, t: sim.time }, { type: 'propRemove', t: sim.time }); }
  }
}
const leadPoint = (part, h, lead) => { const p = part.rb.translation(), v = part.rb.linvel(), my = h.parts.chest.rb.linvel(); return { x: p.x + (v.x - my.x) * lead, y: p.y + (v.y - my.y) * lead * 0.5, z: p.z + (v.z - my.z) * lead }; };
// cible du coup : devant soi, à portée ; on préfère le cavalier si on vise haut (ou si on ne peut viser que lui), le cheval sinon
function footTarget(round, r) {
  const h = r.h, sh = h.jointWorld(h.arms[ARM_R].shoulder), fw = { x: Math.sin(h.input.aimYaw ?? h.heading), z: Math.cos(h.input.aimYaw ?? h.heading) }, up = (h.input.aimPitch || 0) > 0.12;
  let best = null, bs = 1e9;
  for (const o of riders(round)) { if (o.out) continue;
    const parts = o.h.seat ? [['cav', o.h.parts.chest], ['cav', o.h.parts.head], ['cheval', o.horse.parts.encolure], ['cheval', o.horse.parts.tronc]] : [['cav', o.h.parts.chest], ['cav', o.h.parts.trunk], ['cav', o.h.parts.head]];
    if (!o.h.seat && !o.horse.fallen) parts.push(['cheval', o.horse.parts.tronc]);
    if (!o.horse.fallen) for (const L of o.horse.legs) parts.push(['cheval', L.lo]);
    for (const [kind, part] of parts) { const p = part.rb.translation(), d = M.vsub(p, sh), dl = M.vlen(d); if (dl > FPICK.reach) continue;
      const hd = Math.hypot(d.x, d.z) || 1, cosA = (d.x * fw.x + d.z * fw.z) / hd; if (cosA < -0.2) continue;
      const sc = dl + (1 - cosA) * 1.2 + (kind === 'cav' ? (up ? -0.8 : 0.3) : (up ? 0.6 : 0)) + (kind === 'cav' && !o.h.seat ? -1 : 0);
      if (sc < bs) { bs = sc; best = { part, kind, opp: o }; } } }
  return best;
}
function footPickHit(round, sim, r, dt) {
  const o = r.pick, P = r.pk, head = pickPoint(o, -PICK.len + 0.03, 0.06), pts = [head, pickPoint(o, -PICK.len + 0.03, 0.34), pickPoint(o, -PICK.len + 0.03, -0.17), pickPoint(o, -PICK.len * 0.7, 0)];
  const prev = r.pickPrev?.head; if (prev) for (const f of [0.25, 0.5, 0.75]) pts.push(M.vadd(prev, M.vscale(M.vsub(head, prev), f)));
  // une corde passe là ? le fer la tranche : le prisonnier est libre (le sauvetage)
  if (!P.cut && P.c >= FPICK.cutC) for (const cap of [...round.lasso.caps]) { if (!cap.A) continue; const B = cap.v.h.parts.chest.rb.translation();
    if (pts.some((pt) => segDist(pt, cap.A, B) < FPICK.cutR)) { P.cut = true; cap.hp = (cap.hp ?? FPICK.ropeHP) - 1;   // (la corde s'effiloche : il faut plusieurs bons coups pour la trancher)
      if (cap.hp > 0) { sim.events.push({ type: 'ropeHit', who: r.h.index, on: cap.v.h.index, left: cap.hp, pos: { ...head }, t: sim.time }); break; }
      r.stats.cuts++; release(round, sim, cap, 'coupée', r); sim.events.push({ type: 'ropeCut', who: r.h.index, on: cap.v.h.index, pos: { ...head }, t: sim.time }); break; } }
  if (P.hit) return;
  for (const opp of riders(round)) { if (opp.out) continue;
    const zones = [['tête', opp.h.parts.head, 0.2], ['buste', opp.h.parts.chest, 0.28], ['bassin', opp.h.parts.trunk, 0.24]];
    if (!opp.horse.fallen || opp.h.seat) { zones.push(['cheval-tête', opp.horse.parts.encolure, 0.17], ['cheval-tête', opp.horse.parts.tete, 0.17], ['cheval', opp.horse.parts.tronc, 0]); for (const L of opp.horse.legs) zones.push(['cheval-jambe', L.lo, 0.16], ['cheval-jambe', L.up, 0.17]); }
    for (const [zone, part, rad] of zones) for (const pt of pts) {
      let inside;
      if (rad > 0) inside = M.vlen(M.vsub(pt, part.rb.translation())) < rad + 0.14;
      else { const l = M.qrot(M.qconj(part.rb.rotation()), M.vsub(pt, part.rb.translation())); inside = Math.abs(l.x) < 0.48 && Math.abs(l.y) < 0.48 && Math.abs(l.z) < 0.95; }
      if (inside) { teamPickHit(round, sim, r, opp, zone, part, pt, dt); P.hit = true; return; }
    }
  }
}
const segDist = (p, a, b) => { const ab = M.vsub(b, a), t = M.clamp(M.vdot(M.vsub(p, a), ab) / (M.vdot(ab, ab) || 1), 0, 1); return M.vlen(M.vsub(p, M.vadd(a, M.vscale(ab, t)))); };
function teamPickHit(round, sim, r, opp, zone0, part, pt, dt, thrown = null) {
  let J, dir;
  if (thrown) { J = thrown.J; dir = thrown.dir; }
  else {
  const P = r.pk, head = pickPoint(r.pick, -PICK.len + 0.03, 0.06), prev = r.pickPrev?.head || head;
  const vP = M.vscale(M.vsub(head, prev), 1 / dt), vC = r.h.parts.chest.rb.linvel(), swing = Math.min(16, M.vlen(M.vsub(vP, vC)));
  const vT = part.rb.linvel(), close = Math.max(0, M.vdot(M.vsub(vT, vC), vnorm(M.vsub(r.h.parts.chest.rb.translation(), part.rb.translation()))));   // (un cheval qui fonce sur la pioche s'y empale : le choc s'ajoute)
  J = PICK.mEff * FPICK.footK * (r.h.isBot ? FPICK.botK : 1) * (swing * (0.45 + 0.75 * P.c) + 0.3 * close); const rel = M.vsub(vP, vT), rl = M.vlen(rel) || 1;
  dir = vnorm({ x: rel.x / rl, y: rel.y / rl * 0.4, z: rel.z / rl });
  }
  J *= ZONE_BONUS[zone0] ?? 1;   // (zones sensibles : tête et jambes du cheval, tête du cavalier)
  const zone = zone0.startsWith('cheval') ? 'cheval' : zone0;
  r.stats.pickHits++; r.stats.hits = (r.stats.hits || 0) + 1; r.stats.bestHit = Math.max(r.stats.bestHit || 0, Math.round(J));
  const T = TEAM_HIT, oh = opp.h; opp.lastHitBy = r.h.index; opp.lastHitT = sim.time;
  if (zone === 'cheval') {
    // le cheval accumule les coups (la jauge se vide vite) : un gros coup, ou plusieurs rapprochés, et il tombe
    const H = opp.horse; H.bank = (H.bank || 0) + J;
    // jambe : il trébuche (seuil de chute bien plus bas, il pique du nez) ; tête : il se cabre et titube
    const legHit = zone0 === 'cheval-jambe', headHit = zone0 === 'cheval-tête';
    shakeHorse(H, J, dir, pt, H.bank > T.horseBank ? 0 : T.horseFallJ * (legHit ? 0.72 : headHit ? 0.85 : 1));
    if (legHit) { const f = { x: Math.sin(H.heading), z: Math.cos(H.heading) }; H.body.rb.applyTorqueImpulse({ x: f.z * J * 2.2, y: 0, z: -f.x * J * 2.2 }, true); H.vWant *= 0.7; }
    if (headHit) { H.stagger = Math.max(H.stagger || 0, 0.9); H.staggerK = Math.min(H.staggerK ?? 1, 0.45); }
    if (headHit && thrown && !H.fallen) { H.bigHit = Math.max(H.bigHit || 0, J, 2); H.body.rb.applyTorqueImpulse({ x: dir.z * 260, y: 0, z: -dir.x * 260 }, true); }   // (pioche lancée en pleine tête : le cheval s'écroule)
    if (H.bigHit && !H.fallen) { r.stats.horseDowns++; H.bank = 0; sim.events.push({ type: 'horseDown', who: r.h.index, on: oh.index, J, t: sim.time }); }
  } else {
    // le cavalier encaisse : poussée, vrille du buste, tonus qui chute ; à cheval il perd l'équilibre (jauge), au sol il perd sa santé
    part.rb.applyImpulse(M.vscale(dir, J * 1.5), true); oh.parts.trunk.rb.applyImpulse(M.vscale(dir, J * 0.45), true);
    const spin = { x: dir.z, y: 0.4 * (zone === 'tête' ? 1 : -1), z: -dir.x }; oh.parts.chest.rb.applyTorqueImpulse(M.vscale(spin, J * 0.24), true);
    oh.muscle = Math.min(oh.muscle ?? 1, M.clamp(1 - J / 85, 0.06, 0.65)); if (J > 40) oh.limpUntil = oh.t + 0.3 + J / 110;
    if (oh.seat) {
      opp.balance = Math.max(0, (opp.balance ?? 1) - J / T.wobble * (zone === 'bassin' ? 0.7 : 1));
      const ej = (zone === 'tête' ? T.ejectHead : zone === 'buste' ? T.ejectChest : T.ejectPelvis) * (thrown ? 0.9 : 1);
      if (J > ej * (0.55 + 0.45 * opp.balance) || opp.balance <= 0 || (thrown && zone === 'tête')) {   // (pioche lancée en pleine tête : il vide les étriers)
        oh.standUp(true); oh.setState('au sol'); oh.fallCause = 'désarçonné'; opp.balance = 1; r.stats.unseats++;
        const ov = opp.horse.body.rb.linvel();
        for (const pn of ['chest', 'trunk', 'head']) oh.parts[pn].rb.applyImpulse({ x: dir.x * J * 0.8 - ov.x * 2, y: J * 0.55, z: dir.z * J * 0.8 - ov.z * 2 }, true);
        oh.parts.chest.rb.applyTorqueImpulse(M.vscale(spin, J * 0.35), true); oh.limpUntil = oh.t + 1.3; oh.muscle = 0.06;
        sim.events.push({ type: 'eject', who: oh.index, by: r.h.index, J, t: sim.time });
      }
      oh.hp = Math.max(1, oh.hp - J * T.dmgSeated);
    } else {
      oh.hp -= J * T.dmgDown;
      if (oh.hp <= 0) koRider(round, sim, opp, r);
    }
  }
  sim.events.push({ type: 'slap', joute: true, zone, sub: zone0, thrown: !!thrown, J, score: Math.round(J * 5), pos: { ...pt }, power: Math.min(1.2, J / 60), dmg: 0, head: zone === 'tête', from: r.h.index, to: zone === 'cheval' ? null : oh.index, horseOf: zone === 'cheval' ? oh.index : null, t: sim.time, dir });
  sim.events.push({ type: 'teamHit', zone, sub: zone0, thrown: !!thrown, J, from: r.h.index, to: oh.index, pos: { ...pt }, t: sim.time });
}
function riderDown(round, sim, r) {
  const h = r.h; r.out = true; r.outT = round.t; r.stats.fell = 1; round.lasso.down = (round.lasso.down || 0) + 1;
  const by = round.byIdx.get(r.lastHitBy); if (by && sim.time - (r.lastHitT || -9) < 3) by.stats.unseatsFinal = (by.stats.unseatsFinal || 0) + 1;
  for (const cap of round.lasso.caps.filter((c) => c.by === r)) release(round, sim, cap, 'cavalier tombé');
  if (r.loop) removeLoop(round, sim, r.loop);
  sim.events.push({ type: 'riderDown', who: h.index, by: by && sim.time - (r.lastHitT || -9) < 3 ? by.h.index : null, cause: h.fallCause, pos: { ...h.parts.chest.rb.translation() }, t: sim.time });
}
function koRider(round, sim, opp, by) {
  if (opp.out) return;
  const h = opp.h; opp.out = true; opp.outT = round.t; opp.stats.koed = 1; h.ko = true; h.dead = true; h.hp = 0;
  if (h.seat) h.standUp(true); if (h.state !== 'au sol') h.setState('au sol'); h.fallCause = 'ko';
  round.lasso.ko++; if (by) by.stats.kos++;
  for (const cap of round.lasso.caps.filter((c) => c.by === opp)) release(round, sim, cap, 'cavalier KO');
  if (opp.loop) removeLoop(round, sim, opp.loop);
  sim.events.push({ type: 'riderKO', who: h.index, by: by?.h.index ?? null, pos: { ...h.parts.chest.rb.translation() }, t: sim.time });
}
// le bras du lasso : il tourne au-dessus de la tête pendant qu'on maintient, puis part vers la cible au lâcher
function stepLassoArm(round, sim, r, dt) {
  const h = r.h, arm = h.arms[ARM_R], S = r.ls, s = arm.s;
  if (r.out) { arm.override = null; S.ph = 'repos'; return; }
  const busy = lassosFree(round, r) <= 0;
  const want = !!h.input.lasso && h.state !== 'au sol' && !busy;
  S.t += dt;
  if (S.ph === 'repos' && want) { S.ph = 'tourne'; S.t = 0; S.c = 0; }
  if (S.ph === 'tourne') { S.c = Math.min(1, S.t / LASSO.swingT);
    if (!h.input.lasso || h.state === 'au sol') { if (S.t > 0.15 && h.state !== 'au sol') throwLoop(round, sim, r); S.ph = 'retour'; S.t = 0; } }
  if (S.ph === 'retour' && S.t > 0.4) { S.ph = 'repos'; S.t = 0; }
  if (h.state === 'au sol') { arm.override = null; return; }
  if (S.ph === 'tourne') { const a = S.t * 11; arm.override = { dir: vnorm({ x: s * 0.25 + Math.cos(a) * 0.25, y: 1, z: Math.sin(a) * 0.25 }), el: 0.35, g: 1.6 }; }
  else if (S.ph === 'retour') arm.override = { dir: vnorm({ x: s * 0.2, y: 0.1, z: 1 }), el: 0.1, g: 2 };
  else arm.override = busy ? { dir: vnorm({ x: s * 0.3, y: -0.2, z: 0.6 }), el: 0.8, g: 1 } : null;
  if (!h.seat) arm.override = S.ph === 'repos' ? null : arm.override;
}
function throwLoop(round, sim, r) {
  const h = r.h, yaw = h.input.aimYaw ?? h.heading, pitch = M.clamp(0.15 + (h.input.aimPitch || 0) * 1.1, -0.2, 0.9), sp = LASSO.vMin + (LASSO.vMax - LASSO.vMin) * r.ls.c;
  const hv = r.h.seat ? r.horse.body.rb.linvel() : h.parts.chest.rb.linvel(), hp = sim.handPos(h.arms[ARM_R]);
  const vel = { x: Math.sin(yaw) * Math.cos(pitch) * sp + hv.x, y: Math.sin(pitch) * sp + hv.y * 0.5, z: Math.cos(yaw) * Math.cos(pitch) * sp + hv.z };
  const o = makeLoop(sim, { x: hp.x, y: hp.y + 0.25, z: hp.z }, vel), lp = { o, by: r, t: 0 };
  round.lasso.loops.push(lp); r.loop = lp;
  sim.events.push({ type: 'throw', who: h.index, power: r.ls.c, t: sim.time }, { type: 'propAdd', t: sim.time });
}

export function tickLasso(round, sim, dt, rng) {
  const L = round.lasso; L.t += dt;
  for (const r of round.players) {
    const h = r.h, ci = h.input.cart || {};
    if (r.team === 'pied') {
      h.hp = CFG.hpMax; h.ko = false;
      if (r.respawnT && sim.time > r.respawnT) {
        // capture validée : le piéton revient en jeu, à un bout de la rue (le plus loin des cavaliers), intouchable un instant
        // emplacement libre (personne à moins de 3 m, ni réapparu récemment au même endroit), loin des cavaliers ; petit décalage au hasard
        const spots = [-30, -22, 22, 30].flatMap((x) => [-15, -8, 0, 8, 15].map((z) => ({ x, z }))), rs = riders(round).filter((o) => !o.out).map((o) => o.horse.body.rb.translation());
        const others = round.players.filter((o) => o !== r).map((o) => o.h.parts.trunk.rb.translation()), used = round.lasso.usedSpots ||= [];
        const score = (a) => Math.min(30, ...rs.map((q) => Math.hypot(q.x - a.x, q.z - a.z))) + Math.min(6, ...others.map((q) => Math.hypot(q.x - a.x, q.z - a.z))) * 3 - (used.some((u) => u.x === a.x && u.z === a.z && sim.time - u.t < 6) ? 50 : 0) + rng() * 4;
        const sp0 = spots.sort((a, b) => score(b) - score(a))[0], sp = { x: sp0.x + (rng() - 0.5) * 2, z: sp0.z + (rng() - 0.5) * 2 }; used.push({ ...sp0, t: sim.time }); if (used.length > 12) used.shift();
        h.respawn({ x: sp.x, y: 1, z: sp.z }); h.setState('debout'); h.heading = sp.x > 0 ? -Math.PI / 2 : Math.PI / 2; r.respawnT = null; r.immuneT = sim.time + LASSO.immuneT; r.pk.ph = 'repos';
        sim.events.push({ type: 'backInGame', who: h.index, t: sim.time });
      }
      if (r.respawnT) { h.input.x = h.input.z = 0; h.input.pick = false; }
      continue;
    }
    const H = r.horse;
    if (r.out) { h.input.lasso = false; continue; }
    r.balance = Math.min(1, (r.balance ?? 1) + TEAM_HIT.balRegen * dt);   // (l'équilibre revient : il faut enchaîner les coups pour le faire tomber)
    h.hp = Math.min(h.hp, CFG.hpMax); r.stats.topSpeed = Math.max(r.stats.topSpeed, H.speed || 0);
    if (h.seat) { H.input.throttle = (ci.push || 0) - (ci.brake || 0); H.input.steer = ci.steer || 0; H.input.jump = !!ci.jump; h.input.seatLean = M.clamp(ci.lean || 0, -1, 1); } else H.input.jump = false;
    // le cheval tombe : le cavalier part avec lui (ragdoll), il n'est pas posé à côté
    if (H.fallen && h.seat) { h.standUp(true); h.setState('au sol'); h.fallCause = 'chute de cheval'; h.limpUntil = h.t + 0.9; }
    // tombé de cheval : ça fait mal (santé), mais il peut remonter tant qu'il n'est pas KO (debout, près de son cheval debout)
    if (r.wasSeat && !h.seat) { h.hp -= TEAM_HIT.fallDmg; r.stats.falls = (r.stats.falls || 0) + 1; sim.events.push({ type: 'riderFall', who: h.index, by: sim.time - (r.lastHitT || -9) < 3 ? r.lastHitBy : null, cause: h.fallCause, pos: { ...h.parts.chest.rb.translation() }, t: sim.time });
      if (h.hp <= 0) { koRider(round, sim, r, round.byIdx.get(r.lastHitBy)); continue; } }
    r.wasSeat = !!h.seat;
    if (!h.seat && h.state === 'debout' && !H.fallen) { const p = H.body.rb.translation(), t = h.parts.trunk.rb.translation();
      r.remountT = Math.hypot(p.x - t.x, p.z - t.z) < 1.9 ? r.remountT + dt : 0; if (r.remountT > 0.7) { const hp0 = h.hp; mount(sim, r); h.hp = hp0; r.remountT = 0; r.balance = 1; r.wasSeat = true; sim.events.push({ type: 'remount', who: h.index, t: sim.time }); } }
    fenceRecover(sim, r, H, h, ci, dt);
    // vraiment perdu dans le désert : on revient (avant : dès 10 m hors du parc, donc à chaque saut de clôture au galop, le cheval
    //  était téléporté au départ et le cavalier tombait). Le cavalier en selle revient avec lui.
    const p = H.body.rb.translation(); if (Math.abs(p.x) > RANCH.hx + 50 || Math.abs(p.z) > RANCH.hz + 50) { const seated = !!h.seat; placeHorse(H, r.home.pos, r.home.yaw); if (seated) mount(sim, r); }
  }
  // se débattre : chaque nouvel appui compte
  for (const r of round.players) { const seq = r.h.input.tugSeq | 0; if (r.caught && seq !== r.tugSeq) r.struggle += LASSO.struggle * (r.pullK ?? 1); r.tugSeq = seq; }
  const nP = walkers(round).length, nR = riders(round).length, left = walkers(round).filter((r) => !r.out).length, ridersLeft = riders(round).filter((r) => !r.out).length;
  const timeUp = round.t > LASSO_MODE.duration;
  if (!round.over && (timeUp || ridersLeft === 0)) endLasso(round, sim, nP, nR, left, ridersLeft);
}
function endLasso(round, sim, nP, nR, left, ridersLeft) {
  const L = round.lasso, win = ridersLeft === 0 ? 'pied' : 'cav';
  L.winner = win;
  L.msg = win === 'pied' ? `Tous les cavaliers sont KO ! Victoire des piétons (${L.valid} capture${L.valid > 1 ? 's' : ''})` : `Temps écoulé : victoire des cavaliers, ${L.valid} capture${L.valid > 1 ? 's' : ''} !`;
  // score individuel : l'équipe gagnante devant, puis ce que chacun a fait (cavaliers : captures ; piétons : avoir fait tomber un cavalier)
  for (const r of round.players) {
    const st = r.stats, mine = r.team === 'cav' ? st.valid * 15 + st.caps * 3 + st.charges + (r.out ? 0 : 10) : st.kos * 30 + st.unseats * 10 + st.horseDowns * 10 + st.cuts * 6 + Math.min(10, st.pickHits) + st.escapes * 5 - st.prisoner * 3;
    r.score = (win === r.team ? 100 : 0) + mine; st.won = win === r.team ? 1 : 0;
  }
  const best = [...round.players].sort((a, b) => b.score - a.score)[0]; round.winnerPid = best?.pid ?? null;
  round.over = true; round.endT = round.t; sim.events.push({ type: 'roundOver', mode: round.mode, msg: L.msg, t: sim.time });
}
// ---------- IA ----------
export function lassoBot(h, sim, round, dt, rng, D) {
  const r = round.byIdx.get(h.index); if (!r) return;
  return r.team === 'cav' ? riderBot(h, sim, round, dt, rng, D, r) : walkerBot(h, sim, round, dt, rng, D, r);
}
function struggleBot(h, B, inp, dt, rng, D) { B.tugT -= dt; if (B.tugT <= 0) { inp.tugSeq = (inp.tugSeq | 0) + 1; B.tugT = 0.22 + rng() * 0.3 / (D.aggro || 1); } inp.rope = rng() < 0.9; }
function riderBot(h, sim, round, dt, rng, D, r) {
  const B = h.bot, inp = h.input, H = r.horse;
  inp.x = inp.z = 0; inp.attack = inp.kick = inp.jump = false; inp.rope = false; inp.pick = false;
  if (r.out) { inp.lasso = false; return; }
  const me = h.parts.trunk.rb.translation();
  // à pied : on se relève et on rejoint son cheval
  if (!h.seat) { inp.getup = true; const p = H.body.rb.translation(), d = Math.hypot(p.x - me.x, p.z - me.z); if (d > 1.2) { inp.x = (p.x - me.x) / d; inp.z = (p.z - me.z) / d; inp.sprint = true; } inp.lasso = false; return; }
  const p = H.body.rb.translation(), mine = round.lasso.caps.filter((c) => c.by === r);
  const freeT = round.players.filter((x) => inPlay(x) && !x.caught && x.h.state !== 'au sol'), nearT = freeT.some((x) => M.vlen(M.vsub(x.h.parts.chest.rb.translation(), me)) < 26);   // (on enchaîne les prises tant qu'il reste un lasso et une cible à portée de galop)
  let goal, thr = 1; inp.cart = inp.cart || {};
  if (mine.length && (mine.length >= (B.greed ??= 2 + (rng() < 0.4 ? 1 : 0)) || !nearT || B.homing || mine.some((c) => c.t > 14))) {   // (l'IA en ramène 2, parfois 3, d'un coup)
    // on ramène ses prises : cap sur l'enclos, on le traverse (les prises suivent derrière), puis on fait demi-tour
    B.homing = true; const dz = Math.hypot(ZONE.x - p.x, ZONE.z - p.z);
    if (dz < 2.5) B.throughT = 1.6; B.throughT = Math.max(0, (B.throughT || 0) - dt);
    goal = B.throughT > 0 ? { x: p.x + Math.sin(H.heading) * 10, z: p.z + Math.cos(H.heading) * 10 } : { x: ZONE.x, z: ZONE.z };
    thr = 1; inp.lasso = false;
    if (rng() < dt * 0.15) B.hop = true;
  } else if ((B.fleeT = Math.max(0, (B.fleeT || 0) - dt)) > 0 || (H.speed < 6 && round.players.filter((x) => inPlay(x) && !x.caught && M.vlen(M.vsub(x.h.parts.trunk.rb.translation(), me)) < 3.5).length >= 2)) {
    // encerclé et lent : on s'arrache au galop, droit devant le plus loin de la mêlée, puis on revient à la charge
    if (!B.fleeT) { const near = round.players.filter((x) => inPlay(x) && M.vlen(M.vsub(x.h.parts.trunk.rb.translation(), me)) < 6), c = near.reduce((a, x) => M.vadd(a, x.h.parts.trunk.rb.translation()), { x: 0, y: 0, z: 0 });
      const cx = c.x / (near.length || 1), cz = c.z / (near.length || 1); B.fleeDir = Math.atan2(me.x - cx, me.z - cz) + (rng() - 0.5) * 0.8; B.fleeT = 2.2 + rng(); }
    goal = { x: p.x + Math.sin(B.fleeDir) * 12, z: p.z + Math.cos(B.fleeDir) * 12 }; thr = 1; inp.lasso = false;
    if (Math.abs(goal.z) > RANCH.hz - 3 || Math.abs(goal.x) > RANCH.hx - 3) B.fleeDir += Math.PI * dt;
  } else {
    B.homing = false;
    // on choisit un piéton libre, on le poursuit (une charge au passage, s'il est seul), on fait tourner le lasso et on lance
    if (!B.tgt || !inPlay(B.tgt) || B.tgt.caught || rng() < dt * 0.12) { const c0 = freeT.length ? freeT : round.players.filter(inPlay), c1 = c0.filter((x) => { const q = x.h.parts.trunk.rb.translation(); return Math.abs(q.z) < RANCH.hz - 1.6 && Math.abs(q.x) < RANCH.hx - 1.6; }), c = c1.length ? c1 : c0;   // (pas ceux plaqués contre la clôture : la corde s'y coince)
      const crowd = (x) => round.players.filter((y) => y !== x && inPlay(y) && M.vlen(M.vsub(y.h.parts.trunk.rb.translation(), x.h.parts.trunk.rb.translation())) < 4).length, sc = (x) => M.vlen(M.vsub(x.h.parts.chest.rb.translation(), me)) + 5 * crowd(x);   // (on préfère les isolés)
      B.tgt = c.sort((a, b) => sc(a) - sc(b))[Math.floor(rng() * Math.min(2, c.length))] || null; }
    if (!B.tgt) { inp.cart = { steer: 0, push: 0, brake: 1, lean: 0 }; inp.lasso = false; return; }
    const tp = B.tgt.h.parts.chest.rb.translation(), tv = B.tgt.h.parts.chest.rb.linvel(), d = Math.hypot(tp.x - me.x, tp.z - me.z);
    goal = { x: tp.x + tv.x * 0.6, z: tp.z + tv.z * 0.6 }; thr = 1;
    const ang = Math.abs(Math.atan2(Math.sin(Math.atan2(tp.x - me.x, tp.z - me.z) - H.heading), Math.cos(Math.atan2(tp.x - me.x, tp.z - me.z) - H.heading)));
    if (r.ls.ph === 'tourne') {
      // visée balistique : vitesse du lancer au moment du lâcher, cible prédite en mouvement relatif (les deux bougent)
      const c = Math.min(1, B.swingFor / LASSO.swingT), sp = LASSO.vMin + (LASSO.vMax - LASSO.vMin) * c, hv = H.body.rb.linvel(), hp = sim.handPos(h.arms[ARM_R]);
      const from = { x: hp.x, y: hp.y + 0.25, z: hp.z }; let ap = tp;
      for (let k = 0; k < 3; k++) { const T = Math.hypot(ap.x - from.x, ap.z - from.z) / (sp * 0.9); ap = { x: tp.x + (tv.x - hv.x) * T, y: tp.y + 0.1, z: tp.z + (tv.z - hv.z) * T }; }
      const dx = Math.hypot(ap.x - from.x, ap.z - from.z), dy = ap.y - from.y, g = 9.81, v2 = sp * sp, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
      const lo = disc > 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * dx)) : 0.6, err = (rng() - 0.5) * 0.14 * (D.aim || 0.5);
      inp.aimYaw = Math.atan2(ap.x - from.x, ap.z - from.z) + err; inp.aimPitch = (lo - 0.15) / 1.1;
      inp.lasso = r.ls.t < B.swingFor; }
    else inp.lasso = d < 11 && d > 2.5 && ang < 1.1 && !r.loop && lassosFree(round, r) > 0;
  }
  if (Math.abs(goal.z) > RANCH.hz - 3) goal.z = Math.sign(goal.z) * (RANCH.hz - 3);
  if (Math.abs(goal.x) > RANCH.hx - 3) goal.x = Math.sign(goal.x) * (RANCH.hx - 3);
  // la clôture : si on va la percuter (point d'arrivée dans ~1.3 s dehors), on vire vers l'intérieur et on freine
  const v = H.body.rb.linvel(), ahead = { x: p.x + v.x * 1.3, z: p.z + v.z * 1.3 };
  if (Math.abs(ahead.x) > RANCH.hx - 2.5 || Math.abs(ahead.z) > RANCH.hz - 2.5) { goal = { x: p.x * 0.3, z: p.z * 0.3 }; if (H.speed > 6) thr = -1; }
  let a = Math.atan2(goal.x - p.x, goal.z - p.z) - H.heading; a = Math.atan2(Math.sin(a), Math.cos(a));
  inp.cart = { steer: M.clamp(a * 2, -1, 1), push: thr > 0.5 ? 1 : thr > 0 ? (H.speed < 4 ? 1 : 0) : 0, brake: thr < 0 ? 1 : 0, lean: 0, jump: !!B.hop };
  B.hop = false;
}
// piéton : esquiver les charges, sauver les copains au bout d'une corde, harceler les cavaliers (le cheval, puis le cavalier à terre)
function walkerBot(h, sim, round, dt, rng, D, r) {
  const B = h.bot, inp = h.input;
  inp.attack = inp.kick = inp.grab = false; inp.lasso = false; inp.cart = null; inp.sprint = false; inp.jump = false;
  if (r.out) { inp.x = inp.z = 0; inp.pick = false; return; }
  if (r.caught) { inp.x = inp.z = 0; inp.pick = false; struggleBot(h, B, inp, dt, rng, D); return; }
  inp.rope = false;
  const me = h.parts.trunk.rb.translation();
  if (h.state === 'au sol') { inp.getup = true; inp.x = inp.z = 0; inp.pick = false; return; }
  inp.getup = false;
  const go = (gx, gz, sprint = false) => { const dx = gx - me.x, dz = gz - me.z, d = Math.hypot(dx, dz); if (d > 0.25) { inp.x = dx / d; inp.z = dz / d; } else inp.x = inp.z = 0; inp.sprint = sprint; return d; };
  // 1. une charge arrive : on se jette de côté (pas toujours à temps : B.dodge)
  for (const o of riders(round)) { if (o.out || !o.h.seat) continue; const T = o.horse.body.rb, v = T.linvel(), sp = Math.hypot(v.x, v.z); if (sp < 5) continue;
    const p = T.translation(), rx = me.x - p.x, rz = me.z - p.z, along = (rx * v.x + rz * v.z) / sp, lat = (rx * v.z - rz * v.x) / sp;
    if (along > 0 && along / sp < 1.1 && Math.abs(lat) < 2.2) {
      if (B.dodgeFor !== o) { B.dodgeFor = o; B.dodgeOk = rng() < B.dodge; }
      if (B.dodgeOk) { const sg = lat >= 0 ? 1 : -1; inp.x = (v.z / sp) * sg; inp.z = (-v.x / sp) * sg; inp.sprint = true; inp.jump = along / sp < 0.35 && rng() < 0.5; inp.pick = false; r.pk.ph = r.pk.ph === 'prepa' ? 'repos' : r.pk.ph; return; }
    } else if (B.dodgeFor === o) B.dodgeFor = null; }
  // 2. un copain au bout d'une corde, pas loin : on court trancher la corde (au milieu, là où elle passe)
  const resc = round.lasso.caps.filter((c) => c.A && c.v !== r).map((c) => { const V = c.v.h.parts.chest.rb.translation(), mid = M.vadd(c.A, M.vscale(M.vsub(V, c.A), 0.7)); return { c, mid, d: Math.hypot(mid.x - me.x, mid.z - me.z) }; }).sort((a, b) => a.d - b.d)[0];
  if (resc && resc.d < 9 * B.brave) {
    const d = go(resc.mid.x, resc.mid.z, true);
    inp.aimYaw = Math.atan2(resc.mid.x - me.x, resc.mid.z - me.z); inp.aimPitch = 0;
    inp.pick = r.pk.ph === 'prepa' ? !(r.pk.t > 0.42 && d < 2.2) : d < 4;   // (on arme en approchant, on frappe la corde pioche bien armée)
    return;
  }
  // 2b. pioche par terre (lancée) : on va la ramasser
  inp.pickThrow = false;
  if (r.thrown) { const fp = r.thrown.o.rb.translation(); go(fp.x, fp.z, true); inp.pick = false; return; }
  // 3. harceler un cavalier : à terre, on le finit ; à cheval, on frappe le cheval de côté (ou le cavalier quand il ralentit)
  const targets = riders(round).filter((o) => !o.out);
  if (!B.tgt || B.tgt.out || rng() < dt * 0.08) B.tgt = targets.sort((a, b) => M.vlen(M.vsub(a.h.parts.trunk.rb.translation(), me)) - M.vlen(M.vsub(b.h.parts.trunk.rb.translation(), me)))[0] || null;
  const o = B.tgt; if (!o) { go(0, 0); inp.pick = false; return; }
  // pas plus de FPICK.maxOn piétons collés au même cavalier (à cheval) : les autres restent à distance, prêts à intervenir
  if (o.h.seat) { const op = o.horse.body.rb.translation(), dMe = Math.hypot(op.x - me.x, op.z - me.z);
    const closer = walkers(round).filter((w) => w !== r && inPlay(w) && !w.caught && Math.hypot(op.x - w.h.parts.trunk.rb.translation().x, op.z - w.h.parts.trunk.rb.translation().z) < dMe).length;
    if (closer >= FPICK.maxOn) { const a = Math.atan2(me.x - op.x, me.z - op.z), R0 = 7; go(op.x + Math.sin(a) * R0, op.z + Math.cos(a) * R0); inp.pick = false; return; } }
  let aim;
  if (!o.h.seat) aim = o.h.parts.chest.rb.translation();
  else { const T = o.horse.body.rb, p = T.translation(), v = T.linvel(), sp = Math.hypot(v.x, v.z), q = T.rotation(), side = M.qrot(q, { x: B.side, y: 0, z: 0 });
    // on se place sur le flanc (là où passe le cheval), pas devant lui ; s'il fonce, on attend qu'il passe à portée
    aim = sp > 6 ? { x: p.x + side.x * 1.8 + v.x * 0.3, y: p.y, z: p.z + side.z * 1.8 + v.z * 0.3 } : { x: p.x + side.x * 1.3, y: p.y, z: p.z + side.z * 1.3 };
    if (sp > 6 && Math.hypot(p.x - me.x, p.z - me.z) > 6) aim = { x: me.x, y: me.y, z: me.z }; }
  const tp = (o.h.seat ? o.horse.body.rb : o.h.parts.chest.rb).translation(), dT = Math.hypot(tp.x - me.x, tp.z - me.z);
  // de loin, un cavalier en selle : parfois on lui lance sa pioche
  // (IA retenue : pas de lancer dans les premières secondes, un lancer à la fois dans tout le groupe, et chaque piéton attend avant de relancer)
  if (o.h.seat && dT > 5 && dT < 15 && round.t > BOT_THROW.start && sim.time > (r.botThrowAt || 0) && sim.time > (round.lastBotThrow || -99) + BOT_THROW.gap && rng() < dt * BOT_THROW.rate * (B.brave || 1)) {
    r.botThrowAt = sim.time + BOT_THROW.cd + rng() * BOT_THROW.cdRand; round.lastBotThrow = sim.time;
    inp.aimYaw = Math.atan2(tp.x - me.x, tp.z - me.z); inp.pickThrow = true; inp.pick = false; inp.x = inp.z = 0; return; }
  const d = go(aim.x, aim.z, dT > 6);
  if (dT < 3.2) { inp.x *= 0.3; inp.z *= 0.3; }
  inp.aimYaw = Math.atan2(tp.x - me.x, tp.z - me.z); inp.aimPitch = o.h.seat && rng() < 0.002 ? 0.3 : (o.h.seat ? (B.side > 0 ? 0.25 : -0.2) : -0.3);
  // armer à l'approche, relâcher quand la cible est à portée de pioche
  if (r.pk.ph === 'repos') inp.pick = round.t > BOT_THROW.melee && dT < 4.5 && rng() < dt * 2.5;   /* (laisser au cavalier le temps de démarrer ; une cadence humaine, pas une mitraillette) */
  else if (r.pk.ph === 'prepa') inp.pick = !(r.pk.t > B.hold && dT < 2.5);
  else inp.pick = false;
}
