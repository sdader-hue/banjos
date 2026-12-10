// Trois mini-jeux de plus : Chaise musicale (au saloon), Quilles humaines (canyon), Parcours sur les toits (ville).
// Même découpage que modes.js : création de la manche, règles à chaque image, IA, statistiques. Tout ne dépend que de la
// simulation (pas d'affichage) : le code tourne en solo dans la page.
import { CFG, GROUP, groups } from '../sim/config.js';
import { JOUTE_MODE } from './joute.js';
import { LASSO_MODE } from './lasso.js';
import { DILIGENCE_MODE } from './diligence.js';
import { TRAIN_MODE, rankTrain } from './train.js';
import * as M from '../sim/math.js';
import { populateSaloon } from '../sim/bot.js';
import { BOWL, bowlY, laneX, TOWN } from '../sim/arenas.js';
import { createCart, stepCart, repairCart, CART, MINE } from '../sim/minecart.js';
import { cleanOutfit } from './outfit.js';

const flat = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const C_ = (x, y, z, hh, r, color) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color }), B_ = (x, y, z, hx, hy, hz, color) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color });

export const MODES2 = {
  chairs: { id: 'chairs', name: 'Chaise musicale', card: 'Une chaise de moins que de joueurs', len: '~2 min', duration: 300,
    goal: 'Tourne autour des chaises ; quand la musique s’arrête, assieds-toi !',
    brief: ['Tourne autour des chaises tant que les banjos jouent.', 'Musique coupée : assieds-toi et tiens 2 s pour valider ta place.', 'Tant qu’elle n’est pas validée, on peut te déloger (et toi aussi) !'],
    keys: { pc: 'ZQSD bouger · Maj courir · Clic ou E : s’asseoir (près d’une chaise prise : pousser l’occupant ; maintenir : s’accrocher)', touch: 'Joystick : bouger · S’asseoir (prise : pousser · maintenir : s’accrocher)' },
    rules: ['Pas de coups : on se bouscule pour prendre la place.', 'Une chaise de moins que de joueurs ; le dernier en lice gagne.'] },
  quilles: { id: 'quilles', name: 'Quilles humaines', turn: 120, card: 'Esquive les tonneaux, franchis la ligne d’arrivée', len: '2 × 2 min',
    goal: 'Les quilles remontent la piste jusqu’à la ligne d’arrivée ; le lanceur les renverse à coups de tonneaux.',
    brief: ['Quilles : remonte la pente et franchis la ligne d’arrivée (damier) : la première arrivée gagne la manche, tout de suite.', 'Renversé jusqu’en bas ? Retour au départ, et on repart.', 'Entre quilles, tous les coups de poing sont permis : envoie tes rivaux au tapis pour passer devant !', 'Lanceur : vise, charge, relâche ; tiens 2 min sans qu’une quille passe la ligne. Au 2e tour, un autre lanceur.'],
    keys: { pc: 'Quille : ZQSD, Maj courir, Espace sauter, clic gauche coup de poing · Lanceur : Q / D se décaler, clic gauche maintenu puis relâché pour pousser, clic droit soulever', touch: 'Quille : joystick, Courir, Saut, Baffe · Lanceur : Prendre, puis maintenir Lancer et glisser pour viser' },
    rules: ['La première quille qui franchit la ligne d’arrivée gagne : la manche s’arrête aussitôt. Personne en 2 min : le lanceur gagne.', 'Les tonneaux ne sont jamais dirigés automatiquement.'] },
  parkour: { id: 'parkour', name: 'Parcours sur les toits', duration: 3000, card: 'Chacun son tour, 3 essais', len: '~1 min / essai',
    goal: 'Traverse les toits de la ville le plus vite possible, sans tomber.',
    brief: ['Trois essais chacun, au chrono (75 s max) : une chute met fin à l’essai, le suivant repart du début.', 'Planches en balancier, saut entre toits, passerelle à bascule, puis barres et fils, et le saut dans la paille.', 'Barre ou fil : saute et MAINTIENS S’agripper, balance-toi, relâche vers l’avant.'],
    keys: { pc: 'ZQSD avancer · Maj courir · Espace sauter · E ou clic droit maintenu : s’agripper (lâcher = s’élancer)', touch: 'Joystick : avancer · Courir · Saut · S’agripper (maintenir, relâcher pour s’élancer)' },
    rules: ['Trois commandes : se déplacer (doucement ou vite), sauter, s’agripper.', 'On garde ton meilleur essai. Classement : ceux qui finissent d’abord (au temps), puis au meilleur pourcentage.'] },
  mine: { id: 'mine', name: 'Train de la mine', duration: 200, card: 'Descente en wagonnet, 8 au départ', len: '~1 min 30',
    goal: 'Dévale la route de la mine en wagonnet : le premier en bas gagne.',
    brief: ['Pousse au départ, puis la pente fait le reste : dirige, freine avant les virages.', 'Les chocs et les réceptions brutales tordent les roues : le wagonnet tire d’un côté.', 'Baffe tes voisins pour les déséquilibrer… et tiens-toi bien : on peut être éjecté.'],
    keys: { pc: 'Q / D (ou ← →) diriger · Z (↑) pousser · S, Espace (↓) freiner · A / E se pencher · Clic : baffe', touch: 'Joystick : diriger (haut = pousser, bas = freiner) · Baffe' },
    rules: ['Huit wagonnets, une descente : le premier à passer la ligne d’arrivée gagne.', 'Éjecté ou retourné : on repart un peu plus haut, avec les roues dans le même état.', 'Classement : à l’arrivée, puis à la distance parcourue.'] },
};
export const ARENA_OF = { quilles: 'bowling', parkour: 'town', mine: 'mine', joute: 'joute', lasso: 'rodeo', diligence: 'desert', train: 'train' };
MODES2.joute = JOUTE_MODE; MODES2.lasso = LASSO_MODE; MODES2.diligence = DILIGENCE_MODE; MODES2.train = TRAIN_MODE;

// ========================================================================================================
// CHAISE MUSICALE
// ========================================================================================================
export const CHAIRS = { c: { x: 0, z: -0.6 }, ring: 2.05, walk: 3.05 };
const CHAIR_COLS = () => [B_(0, 0.45, 0, 0.2, 0.025, 0.2, 0x8a5a30), B_(0, 0.75, -0.18, 0.2, 0.28, 0.02, 0x8a5a30), B_(0.17, 0.22, 0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(-0.17, 0.22, 0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(0.17, 0.22, -0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(-0.17, 0.22, -0.17, 0.02, 0.22, 0.02, 0x4a2c16)];
function seatPoint(ch) { const p = ch.rb.translation(), q = ch.rb.rotation(); return M.vadd(p, M.qrot(q, ch.seatTop)); }
// une chaise libre à portée (pour savoir si un clic veut dire « s'asseoir » ou « frapper »)
export function nearFreeChair(round, h) { const t = h.parts.trunk.rb.translation(); return (round.chairs || []).some((c) => !c.removed && !c.occupant && chairUp(c) && flat(t, seatPoint(c)) < 0.85); }
// Déloger un joueur assis : un coup de poing ou de pied assez puissant sur un joueur dont la place n'est pas encore validée
// le fait tomber de sa chaise (ragdoll) ; la chaise, fixe, ne bouge pas et se libère aussitôt.
export const CHAIR_EJECT = { power: 0.42, push: 0.9 };   // puissance minimale du coup (0 à 1,2), part de l'impulsion rendue en éjection
function chairHits(round, sim) {
  const seen = round._evDone || (round._evDone = new WeakSet());
  for (const e of sim.events) {
    if (seen.has(e)) continue; seen.add(e);
    if (e.type !== 'slap' || e.to == null || e.from == null) continue;
    const vr = round.byIdx.get(e.to), ar = round.byIdx.get(e.from); if (!vr || !ar) continue;
    // (le coup a pu le faire glisser de sa chaise pendant ce pas de simulation : on regarde où il était assis juste avant)
    const v = vr.h, prev = round._seatPrev?.get(v.index), ch = v.seat?.chair || prev?.chair; if (!ch || !ch.musical) continue;
    if (ch.final === vr || v.seat?.locked || prev?.locked) { sim.events.push({ type: 'seatHeld', who: v.index, by: ar.h.index, pos: { ...e.pos }, t: sim.time }); continue; }   // place validée : on ne la perd plus
    if ((e.power || 0) < CHAIR_EJECT.power) {   // simple contact : il encaisse sans tomber (s'il a glissé, il se rassoit aussitôt)
      if (!v.seat && !ch.occupant && v.state !== 'au sol') v.sitOn(ch, sim.world, sim.R);
      continue; }
    if (v.seat) v.standUp(); v.setState('au sol'); v.fallCause = 'délogé'; vr.hold = 0;
    const d = e.dir || { x: 0, y: 0, z: 0 }, J = Math.min(260, (e.J || 100) * CHAIR_EJECT.push);
    for (const [pn, k] of [['trunk', 0.45], ['chest', 0.55]]) v.parts[pn].rb.applyImpulse({ x: d.x * J * k, y: Math.max(0.25, d.y) * J * k * 0.6, z: d.z * J * k }, true);
    ar.stats.ejects = (ar.stats.ejects || 0) + 1; vr.stats.ejected = (vr.stats.ejected || 0) + 1;
    sim.events.push({ type: 'chairEject', who: v.index, by: ar.h.index, pos: { ...ch.rb.translation() }, kick: !!e.kick, t: sim.time });
  }
}
function chairUp(ch) { const q = ch.rb.rotation(); return 1 - 2 * (q.x * q.x + q.z * q.z) > 0.62; }
export function createChairs(sim, R, round, players, rng, D, addPlayer) {
  const C = CHAIRS.c;
  // dans ce mini-jeu, aucune chaise ni aucun tabouret ne casse (les autres modes ne changent pas)
  sim.unbreakable = (o) => o.kind === 'chaise' || o.kind === 'tabouret' || o.musical;
  // on fait de la place au milieu de la salle (tables, chaises, tabourets)
  for (const o of [...sim.props]) if (!o.fixed && !o.removed && Math.hypot(o.rb.translation().x - C.x, o.rb.translation().z - C.z) < 4.4 && o.rb.translation().y < 1.6) sim.removeProp(o);
  // petite scène ronde au centre, deux tabourets pour les banjos
  sim.addBody({ fixed: true, kind: 'scène ronde', pos: { x: C.x, y: 0, z: C.z }, friction: 0.9, cols: [C_(0, 0.08, 0, 0.08, 0.95, 0x4a2a18), C_(0, 0.165, 0, 0.005, 0.9, 0x7a1a1a)] });
  sim.bandStools = [];
  for (const [dx, yaw] of [[-0.42, Math.PI * 0.62], [0.42, -Math.PI * 0.62]]) {
    const st = sim.addBody({ kind: 'tabouret', pos: { x: C.x + dx, y: 0.17, z: C.z }, mass: 7, cols: [C_(0, 0.6, 0, 0.04, 0.19, 0x6a3a1a), C_(0, 0.3, 0, 0.28, 0.035, 0x3e2614), C_(0, 0.02, 0, 0.02, 0.17, 0x3e2614)] });
    st.seatTop = { x: 0, y: 0.63, z: 0 }; st.seatYaw = yaw; st.stage = true; st.noGrab = true; sim.bandStools.push(st);
  }
  const n = players.length;
  round.chairs = [];
  for (let i = 0; i < n - 1; i++) addRingChair(sim, round, i, n - 1);
  // les joueurs autour du cercle, tournés dans le sens de la marche (sens inverse des aiguilles d'une montre)
  players.forEach((p, i) => { const a = (i / n) * Math.PI * 2 + 0.3, x = C.x + Math.cos(a) * CHAIRS.walk, z = C.z + Math.sin(a) * CHAIRS.walk;
    const h = addPlayer(p, i, { x, y: 0, z }, Math.atan2(-Math.sin(a), Math.cos(a))); h.noFight = true; h.drunkExtra = 0; });
  round.crowd = populateSaloon(sim, R, rng, { spectators: 2, seated: 4, fighters: 0, upstairs: false });
  for (const h of round.crowd) if (h.role === 'spectator' && Math.hypot(h.parts.trunk.rb.translation().x - C.x, h.parts.trunk.rb.translation().z - C.z) < 4.6) h.respawn({ x: 5.8, y: 0, z: 4.4 });
  Object.assign(round, { phase: 'ready', phaseT: 0, cycle: 0, musicLen: 9 + rng() * 6, alive: new Set(round.players.map((r) => r.pid)) });
  sim.musicPaused = true;
}
function addRingChair(sim, round, i, k) {
  const C = CHAIRS.c, a = (i / k) * Math.PI * 2, x = C.x + Math.cos(a) * CHAIRS.ring, z = C.z + Math.sin(a) * CHAIRS.ring, yaw = Math.atan2(Math.cos(a), Math.sin(a));
  const ch = sim.addBody({ kind: 'chaise', pos: { x, y: 0, z }, rotY: yaw, mass: 20, friction: 0.55, damping: 0.6, cols: [...CHAIR_COLS(), { shape: 'box', size: [0.17, 0.07, 0.17], off: [0, 0.08, 0], color: 0x4a2c16, hidden: true }] });
  // chaise FIXE : rien ne la déplace, ne la fait pivoter ni basculer (corps cinématique immobile) ; c'est l'occupant qui
  // reste vulnérable aux autres joueurs
  ch.rb.setBodyType(sim.R.RigidBodyType.KinematicPositionBased, true); ch.fixedChair = true; sim.lightBodies.add(ch.rb.handle);   // (les pieds ne s'y prennent pas)
  ch.home = { x, y: 0, z }; ch.seatTop = { x: 0, y: 0.5, z: -0.02 }; ch.seatYaw = yaw; ch.musical = true; ch.noGrab = true; ch.sitRate = 6; ch.softSeat = true; round.chairs.push(ch);
  return ch;
}
// s'asseoir : debout, près d'une chaise libre et droite ; le bassin descend doucement jusqu'à l'assise (rien n'est téléporté)
// Chaise déjà prise mais pas encore validée : on tente de prendre la place — une vraie poussée de hanche sur l'occupant
// (son bassin n'est tenu sur la chaise que par une force limitée : s'il est délogé, la chaise se libère)
function trySit(sim, round, h) {
  if (h.seat || h.ko || !(h.state === 'debout' || (h.state === 'se relève' && h.stateTime > 0.35))) return false;
  const t = h.parts.trunk.rb.translation(); let best = null, bd = 0.85, taken = null, td = 1.0;
  for (const ch of round.chairs) { if (ch.removed || !chairUp(ch)) continue; const sp = seatPoint(ch), d = flat(t, sp);
    if (!ch.occupant && d < bd) { bd = d; best = ch; } else if (ch.occupant && ch.occupant !== h && !ch.final && d < td) { td = d; taken = ch; } }
  if (best) { h.sitOn(best, sim.world, sim.R); h.sitOk = 0; sim.events.push({ type: 'sitTry', who: h.index, t: sim.time }); return true; }
  if (taken && sim.time - (h.claimT ?? -9) > 0.7) {
    h.claimT = sim.time;
    const o = taken.occupant, op = o.parts.trunk.rb.translation(), v = h.parts.trunk.rb.linvel(), dx = op.x - t.x, dz = op.z - t.z, l = Math.hypot(dx, dz) || 1;
    const along = Math.max(0, (v.x * dx + v.z * dz) / l), J = CFG.claimImpulse * (1 + 0.45 * along) * (h.claimK || 1);
    for (const part of [o.parts.trunk, o.parts.chest]) part.rb.applyImpulse({ x: dx / l * J * 0.5, y: J * 0.18, z: dz / l * J * 0.5 }, true);
    h.parts.trunk.rb.applyImpulse({ x: -dx / l * J * 0.25, y: 0, z: -dz / l * J * 0.25 }, true);   // (on recule un peu soi-même)
    const rec = round.byIdx.get(h.index); if (rec) rec.stats.claims = (rec.stats.claims || 0) + 1;
    sim.events.push({ type: 'claim', who: h.index, on: o.index, pos: { ...op }, J, t: sim.time });
  }
  return false;
}
// vraiment assis : bassin au-dessus de l'assise, buste droit, cuisses vers l'avant, assez stable
function seatedOK(h) {
  const S = h.seat; if (!S || !S.chair.musical) return false;
  const t = h.parts.trunk.rb.translation(), sp = seatPoint(S.chair), up = M.qrot(h.parts.trunk.rb.rotation(), { x: 0, y: 1, z: 0 });
  const thighs = h.legs.every((l) => { const k = h.jointWorld(l.knee), hp = h.jointWorld(l.hip); return k.y > hp.y - 0.3; });
  const rv = M.vlen(M.vsub(h.parts.trunk.rb.linvel(), S.chair.rb.linvel()));
  return flat(t, sp) < 0.2 && Math.abs(t.y - sp.y - 0.1) < 0.17 && M.vlen(S.anchor) < 0.1 && up.y > 0.8 && thighs && rv < 1.2;
}
export function tickChairs(round, sim, dt, rng) {
  round.phaseT += dt;
  const live = round.players.filter((r) => round.alive.has(r.pid));
  for (const r of round.players) { r.h.hp = CFG.hpMax; r.h.ko = false; }   // (les coups ne servent qu'à déloger : personne n'est assommé)
  // on ne se bat qu'à l'arrêt de la musique, autour des chaises (ceux qui sont éliminés ne frappent plus)
  for (const r of round.players) r.h.noFight = round.phase !== 'stop' || !round.alive.has(r.pid);
  chairHits(round, sim);
  round._seatPrev = new Map(round.players.filter((r) => r.h.seat).map((r) => [r.h.index, { chair: r.h.seat.chair, locked: !!r.h.seat.locked }]));
  for (const r of live) { if (r.h.input.sit && round.phase === 'stop') { if (!r.h.seat) trySit(sim, round, r.h); } r.h.input.holdSeat = !!r.h.input.sit; r.h.input.sit = false; }
  if (round.phase === 'ready' && round.phaseT > 2.5) { round.phase = 'music'; round.phaseT = 0; sim.musicPaused = false; round.music = true; sim.events.push({ type: 'musicStart', t: sim.time }); }
  else if (round.phase === 'music') {
    for (const r of live) { r.stats.walk = (r.stats.walk || 0) + dt; if (r.h.seat) r.h.standUp(); }   // (pas question de s'asseoir pendant la musique)
    if (round.phaseT > round.musicLen) { round.phase = 'stop'; round.phaseT = 0; sim.musicPaused = true; round.music = false; sim.events.push({ type: 'musicStop', t: sim.time });
      for (const c of round.chairs) { c.final = null; c.cand = null; } for (const r of round.players) { r.hold = 0; r.validT = null; } }
  } else if (round.phase === 'stop') {
    // réservation provisoire : il faut rester correctement assis 2 s d'affilée ; délogé = tout est à refaire (pour lui ou un autre)
    for (const c of round.chairs) {
      if (c.removed || c.final) continue;
      const o = c.occupant, r = o && round.byIdx.get(o.index);
      if (!r || !round.alive.has(r.pid)) { if (c.cand) { sim.events.push({ type: 'seatLost', who: c.cand.h.index, pos: { ...c.rb.translation() }, t: sim.time }); c.cand.hold = 0; c.cand = null; } continue; }
      if (c.cand !== r) { if (c.cand) sim.events.push({ type: 'seatLost', who: c.cand.h.index, t: sim.time }); c.cand = r; r.hold = 0; }
      if (seatedOK(o)) r.hold = (r.hold || 0) + dt; else r.hold = Math.max(0, (r.hold || 0) - dt * 2);
      if (r.hold >= CFG.seatReserve) { c.final = r; r.validT = round.phaseT; o.seat.locked = true; r.stats.reacts = (r.stats.reacts || []).concat(round.phaseT);
        sim.events.push({ type: 'seatOk', who: o.index, t: sim.time }); }
    }
    for (const r of live) if (!r.h.seat || r.h.seat.chair.cand !== r) { if (!r.h.seat) r.hold = 0; }
    const chairs = round.chairs.filter((c) => !c.removed), valid = chairs.filter((c) => c.final).length;
    round.reserve = Object.fromEntries(live.map((r) => [r.pid, r.validT != null ? 1 : Math.min(1, (r.hold || 0) / CFG.seatReserve)]));
    if ((valid >= Math.min(chairs.length, live.length - 1) && round.phaseT > 0.8) || round.phaseT > CFG.seatPhaseMax) {
      // jugement : seuls ceux dont la chaise est définitivement validée restent
      const out = live.filter((r) => r.validT == null);
      const keep = out.length >= live.length ? out.slice(0, out.length - 1) : out;   // (au moins un survivant)
      for (const r of keep) { round.alive.delete(r.pid); r.outCycle = round.cycle; r.outT = round.t; r.h.eliminated = true; r.stats.out = true; if (r.h.seat) r.h.standUp();
        round.log.push({ t: round.t, type: 'chairOut', who: r.name }); sim.events.push({ type: 'chairOut', who: r.h.index, t: sim.time }); }
      for (const r of live) if (round.alive.has(r.pid)) { r.stats.survived = (r.stats.survived || 0) + 1; r.stats.outlived = round.players.filter((x) => !round.alive.has(x.pid)).length; }
      round.lastOut = keep.map((r) => r.name); round.phase = 'judge'; round.phaseT = 0; round.cycle++;
    }
  } else if (round.phase === 'judge' && round.phaseT > 2.4) {
    for (const r of round.players) if (r.h.seat) r.h.standUp();
    const alive = round.players.filter((r) => round.alive.has(r.pid));
    if (alive.length <= 1) { round.winnerPid = alive[0]?.pid; endChairs(round, sim); return; }
    // une chaise de moins (on garde : vivants - 1), les chaises renversées sont remises sur pied à leur place
    let chairs = round.chairs.filter((c) => !c.removed);
    while (chairs.length > alive.length - 1) { const c = chairs.splice(Math.floor(rng() * chairs.length), 1)[0]; sim.removeProp(c); sim.events.push({ type: 'propRemove', t: sim.time }); }
    for (const c of chairs) if (!chairUp(c)) { const p = c.rb.translation(); c.rb.setTranslation({ x: p.x, y: 0.02, z: p.z }, true); c.rb.setRotation(M.qaxis(0, 1, 0, c.seatYaw), true); c.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); c.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
    round.phase = 'pause'; round.phaseT = 0;
  } else if (round.phase === 'pause' && round.phaseT > 2.6) {
    round.phase = 'music'; round.phaseT = 0; round.musicLen = 6 + rng() * 11; sim.musicPaused = false; round.music = true; sim.events.push({ type: 'musicStart', t: sim.time });
    for (const r of round.players) r.validT = null;
  }
  if (round.t > MODES2.chairs.duration) endChairs(round, sim);
}
function endChairs(round, sim) { round.over = true; round.endT = round.t; sim.musicPaused = false; round.music = true; sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time }); }

export function chairsBot(h, sim, round, dt, rng, D) {
  const b = h.bot, inp = h.input, me = h.parts.trunk.rb.translation(), C = CHAIRS.c, rec = round.byIdx.get(h.index);
  inp.x = inp.z = 0; inp.attack = inp.grab = inp.kick = inp.jump = false; inp.sprint = false; inp.aimYaw = null; inp.faceYaw = null;
  if (h.seat) { inp.sit = !h.seat.locked && round.phase === 'stop'; return; }
  if (h.state !== 'debout') return;
  if (!round.alive.has(rec.pid)) { const g = { x: 5.2, z: 3.6 + (h.index % 3) * 0.6 }; const d = flat(me, g); if (d > 0.5) { inp.x = (g.x - me.x) / d * 0.6; inp.z = (g.z - me.z) / d * 0.6; } return; }
  const a = Math.atan2(me.z - C.z, me.x - C.x), r = flat(me, C);
  if (round.phase === 'music' || round.phase === 'pause' || round.phase === 'ready') {
    b.chair = null; b.react = null;
    // on tourne autour, à bonne distance des chaises (sens inverse des aiguilles d'une montre), sans coller le voisin
    const ahead = a + 0.55, tgt = { x: C.x + Math.cos(ahead) * CHAIRS.walk, z: C.z + Math.sin(ahead) * CHAIRS.walk };
    const dx = tgt.x - me.x, dz = tgt.z - me.z, l = Math.hypot(dx, dz) || 1;
    let sp = round.phase === 'ready' ? 0 : 0.55 + 0.15 * Math.sin(sim.time * 0.7 + h.index);
    for (const o of round.players) if (o.h !== h && round.alive.has(o.pid)) { const op = o.h.parts.trunk.rb.translation(), ao = Math.atan2(op.z - C.z, op.x - C.x); let da = ao - a; da = Math.atan2(Math.sin(da), Math.cos(da)); if (da > 0 && da < 0.5) sp *= 0.6; }
    inp.x = dx / l * sp; inp.z = dz / l * sp; return;
  }
  if (round.phase === 'stop') {
    b.react ??= sim.time + (0.18 + rng() * 0.45) * Math.sqrt(D.wait);
    if (sim.time < b.react) { inp.x = -Math.sin(a) * 0.4; inp.z = Math.cos(a) * 0.4; return; }
    // la chaise libre la plus proche (en évitant celle qu'un plus proche vise déjà)
    const free = round.chairs.filter((c) => !c.removed && !c.occupant && chairUp(c));
    // plus de chaise libre : on va déloger quelqu'un qui n'est pas encore validé (bagarre pour la dernière chaise)
    // la chaise visée vient d'être prise sous notre nez (place pas encore validée) : souvent, on se bat pour elle
    const stolen = b.chair && !b.chair.removed && b.chair.occupant && b.chair.occupant !== h && !b.chair.final && flat(me, seatPoint(b.chair)) < 1.8;
    if (stolen && b.fightFor !== b.chair) { b.fightFor = rng() < 0.55 * (b.aggro || 1) ? b.chair : null; b.fightNo = b.fightFor ? null : b.chair; }
    if (!free.length || (stolen && b.fightFor === b.chair)) { const tk = round.chairs.filter((c) => !c.removed && c.occupant && !c.final && c.occupant !== h);
      let best = stolen && b.fightFor === b.chair ? b.chair : null, bd = 1e9; if (!best) for (const c of tk) { const d = flat(me, seatPoint(c)); if (d < bd) { bd = d; best = c; } }
      if (best) { const o = best.occupant, op = o.parts.chest.rb.translation(), sp = seatPoint(best), d = flat(me, sp);
        if (d > 0.95) { inp.x = (sp.x - me.x) / d; inp.z = (sp.z - me.z) / d; inp.sprint = d > 1.6; b.chg = 0; return; }
        // à portée : coup de pied, ou coup de poing chargé (on arme puis on relâche), et de temps en temps un coup d'épaule
        inp.aimYaw = Math.atan2(op.x - me.x, op.z - me.z); inp.faceYaw = inp.aimYaw;
        if (d > 0.55) { inp.x = (sp.x - me.x) / d * 0.45; inp.z = (sp.z - me.z) / d * 0.45; }
        b.kickCD = (b.kickCD || 0) - dt;
        if (b.kickCD <= 0 && rng() < dt * 2.2 * (b.aggro || 1)) { inp.kick = true; b.kickCD = 0.9 + rng() * 0.8; return; }
        b.chg = (b.chg || 0) + dt; b.chgT ??= 0.7 + rng() * 0.4;
        if (b.chg < b.chgT) inp.attack = true; else if (b.chg > b.chgT + 0.45) { b.chg = 0; b.chgT = 0.7 + rng() * 0.4; }
        if (rng() < dt * 0.4) inp.sit = true; }
      return; }
    if (!b.chair || b.chair.removed || b.chair.occupant || !free.includes(b.chair) || rng() < dt * 0.4) {
      let best = null, bs = 1e9;
      for (const c of free) { const sp = seatPoint(c), front = { x: sp.x + Math.sin(c.seatYaw) * 0.55, z: sp.z + Math.cos(c.seatYaw) * 0.55 }, d = flat(me, front);
        const rival = round.players.some((o) => o.h !== h && round.alive.has(o.pid) && o.h.bot?.chair === c && flat(o.h.parts.trunk.rb.translation(), front) < d - 0.2);
        const sc = d + (rival ? 2 : 0); if (sc < bs) { bs = sc; best = c; } }
      b.chair = best;
    }
    if (!b.chair) return;
    const sp = seatPoint(b.chair), front = { x: sp.x + Math.sin(b.chair.seatYaw) * 0.5, z: sp.z + Math.cos(b.chair.seatYaw) * 0.5 }, d = flat(me, front);
    if (flat(me, sp) < 0.75) { inp.sit = true; return; }
    const g = d > 0.35 ? front : sp, gx = g.x - me.x, gz = g.z - me.z, gl = Math.hypot(gx, gz) || 1;
    inp.x = gx / gl * Math.min(1, 0.45 + d * 0.5); inp.z = gz / gl * Math.min(1, 0.45 + d * 0.5);
  }
}

// ========================================================================================================
// QUILLES HUMAINES
// ========================================================================================================
// (tonneau plus léger qu'avant : 30 kg au lieu de 45, il renverse sans écraser)
const BARREL = (k) => ({ kind: 'tonneau', mass: 30, drag: true, friction: 0.55, restitution: 0.25, damping: 0.03, cols: [C_(0, 0.42, 0, 0.42, 0.3, k % 2 ? 0x7a5030 : 0x8a5a34), C_(0, 0.72, 0, 0.03, 0.31, 0x555555), C_(0, 0.12, 0, 0.03, 0.31, 0x555555), C_(0, 0.42, 0, 0.03, 0.315, 0x555555)] });
// puissance des tonneaux (Quilles) : vitesses de lancer et poussée des chocs
export const QB = { minSpeed: 2.5, maxSpeed: 10.5, push: 0.8 };
export function quillesThrower(round, n) { return round.turn % 2 === 0 ? n - 1 : 0; }
export function createQuilles(sim, R, round, players, rng, D, addPlayer) {
  const n = players.length, ti = quillesThrower(round, n), top = bowlY(0, BOWL.throwerZ);
  round.thrower = ti; round.barrels = []; round.shooters = new Set([ti]);
  const runners = players.map((p, i) => i).filter((i) => i !== ti);
  players.forEach((p, i) => {
    let h;
    if (i === ti) { h = addPlayer(p, i, { x: 0, y: top, z: BOWL.throwerZ }, Math.PI); h.onlyThrow = true; }
    else { const k = runners.indexOf(i), x = (k - (runners.length - 1) / 2) * Math.min(1.3, 5.6 / Math.max(1, runners.length - 1)); h = addPlayer(p, i, { x, y: bowlY(x, BOWL.startZ) + 0.02, z: BOWL.startZ }, 0); h.punchOnly = true; h.noKO = true; h.noFallDmg = true; h.sprintCost = 18; h.sprintFloor = 32; }   // (9 déc. : les coureurs peuvent se donner des coups de poing en montant ; jamais assommés, on peut seulement tomber)
    h.drunkExtra = 0;
  });
  const th = round.players.find((r) => r.i === ti).h;
  // barrière invisible : le lanceur reste sur son estrade (elle n'arrête que lui)
  const body = sim.world.createRigidBody(R.RigidBodyDesc.fixed()), H = 1.6;
  for (const [x, y, z, hx, hz] of [[0, top + H / 2, BOWL.platZ0 - 0.1, BOWL.half + 0.8, 0.1]]) sim.world.createCollider(R.ColliderDesc.cuboid(hx, H, hz).setTranslation(x, y, z).setFriction(0.1).setCollisionGroups(groups(GROUP.BALL, th.bit)), body);
  sim.grabFilter = (h, o) => h === th && !!o.bowl;
  sim.projDamageK = 0.0001;   // (un tonneau renverse, il n'assomme pas)
  sim.projPushK = QB.push;     // (et la poussée d'un tonneau lancé est bien plus douce qu'avant)
  // Lanceur : pas de ragdoll. Il reste debout sur une ligne derrière les tonneaux et ne se déplace que de côté ; il pousse
  // (clic gauche) le tonneau devant lui, ou en soulève un (clic droit) pour le lancer.
  th.noRagdoll = true; th.noFallDmg = true; th.railZ = BOWL.rackZ + 0.85; th.latRail = true;
  sim.substepHooks.push((dt) => {
    const t = th.parts.trunk.rb, p = t.translation(), v = t.linvel(), m = th.mass;
    // sur sa ligne (z fixe) et entre les bords de l'estrade
    const ex = M.clamp(p.x, -BOWL.half + 0.4, BOWL.half - 0.4) - p.x;
    // déplacement latéral direct (pas de marche à gérer) : la vitesse suit la commande ; relâché, on se cale doucement
    // face au tonneau le plus proche (choisir sa rangée devient facile)
    const lat = th._lat || 0; let vxT = lat * 3.2;
    if (Math.abs(lat) < 0.1 && !th.carry) { let best = null, bd = 0.7; for (const o of round.barrels) { if (o.removed || o.rolled || o.heldBy) continue; const q = o.rb.translation(); if (Math.abs(q.z - th.railZ) > 1.6) continue; const d = Math.abs(q.x - p.x); if (d < bd) { bd = d; best = q; } }
      if (best) vxT = M.clamp((best.x - p.x) * 4, -1.5, 1.5); else vxT = 0; }
    t.applyImpulse({ x: m * (ex * 60 + (vxT - v.x) * 14) * dt, y: 0, z: m * ((th.railZ - p.z) * 90 - v.z * 14) * dt }, true);
    // buste et bassin tenus droits, face à la piste (on ne bascule pas : contrôlable comme un personnage classique)
    for (const [pn, k] of [['trunk', 1400], ['chest', 700]]) { const b = th.parts[pn].rb, q = b.rotation(), w = b.angvel(), yaw = th.heading;
      const e = M.qlog(M.qmul(M.qaxis(0, 1, 0, yaw), M.qconj(q)));
      b.applyTorqueImpulse(M.vscale({ x: k * e.x - k * 0.12 * w.x, y: 0, z: k * e.z - k * 0.12 * w.z }, dt), true); }
  });
  sim.onCarryThrow = (h, o, vel, c) => {
    if (!o.bowl) return;
    // le tonneau part couché, il roule : vitesse et direction du lancer (charge + élan du corps), rotation de roulement
    const v = h.parts.trunk.rb.linvel(), dir = { x: vel.x, z: vel.z }, dl = Math.hypot(dir.x, dir.z) || 1, ux = dir.x / dl, uz = dir.z / dl;
    const sp = Math.min(QB.maxSpeed, dl * 1.0 + Math.max(0, v.x * ux + v.z * uz) * 0.6), yaw = Math.atan2(ux, uz), r = 0.3;
    const p = o.rb.translation(), gy = bowlY(p.x, p.z);
    o.rb.setTranslation({ x: p.x + ux * 0.15, y: gy + r + 0.03, z: p.z + uz * 0.15 }, true);
    o.rb.setRotation(M.qmul(M.qaxis(0, 1, 0, yaw), M.qaxis(0, 0, 1, Math.PI / 2)), true);
    o.rb.setAngularDamping(0.02);
    o.rb.setLinvel({ x: ux * sp, y: -0.5, z: uz * sp }, true);
    o.rb.setAngvel({ x: uz * sp / r, y: 0, z: -ux * sp / r }, true);
    o.longThrow = 9; o.rolled = { by: h, t: sim.time, hits: new Set(), near: new Map() };
    const rec = round.byIdx.get(h.index); if (rec) rec.stats.throws = (rec.stats.throws || 0) + 1;
  };
  refillBarrels(sim, round, rng);
  Object.assign(round, { refillT: 0 });
}
function refillBarrels(sim, round, rng) {
  const top = bowlY(0, BOWL.throwerZ);
  round.barrels = round.barrels.filter((o) => !o.removed);
  // les tonneaux arrivés en bas (arrêtés ou sortis de la piste) disparaissent
  for (const o of round.barrels) { const p = o.rb.translation(), v = o.rb.linvel(), sl = Math.hypot(v.x, v.z) < 0.6; o.slowT = o.rolled && sl ? (o.slowT || 0) + 1.2 : 0; if (!o.heldBy && ((p.z < 0.5 && sl) || o.slowT > 3 || p.y < -2 || p.z < -7)) { sim.removeProp(o); sim.events.push({ type: 'propRemove', t: sim.time }); } }
  round.barrels = round.barrels.filter((o) => !o.removed);
  const ready = round.barrels.filter((o) => { const p = o.rb.translation(); return p.z > BOWL.platZ0 && !o.rolled; });
  const slots = [-2.6, -1.3, 0, 1.3, 2.6];
  for (const x of slots) {
    if (ready.length >= 5 || round.barrels.length > 14) break;
    if (round.barrels.some((o) => !o.rolled && Math.abs(o.rb.translation().x - x) < 0.6 && Math.abs(o.rb.translation().z - BOWL.rackZ) < 1.2)) continue;
    // couché en travers, au bord de l'estrade : prêt à être poussé (ou soulevé et lancé)
    const o = sim.addBody({ ...BARREL(round.barrels.length), cols: BARREL(round.barrels.length).cols.map((c) => ({ ...c, off: [c.off[0], c.off[1] - 0.42, c.off[2]] })), pos: { x, y: top + 0.32, z: BOWL.rackZ }, q: M.qaxis(0, 0, 1, Math.PI / 2) });
    o.rb.setAngularDamping(3);   // (au repos sur l'estrade ; une fois lancé, il roule librement)
    o.bowl = true; round.barrels.push(o); ready.push(o); sim.events.push({ type: 'propAdd', t: sim.time });
  }
}
// pousser un tonneau couché : on charge (bouton maintenu, les bras se replient), on relâche (les bras se détendent) ;
// la vitesse vient de la charge et de l'élan du corps, la direction de la visée
function bowlPush(sim, round, th, dt) {
  const T = th.h, inp = T.input, P = round.push ||= { on: false, t: 0, c: 0, rel: -9 };
  const want = !!inp.bowl && !T.carry && T.state === 'debout';
  if (want) { if (!P.on) { P.on = true; P.t = 0; } P.t += dt; P.c = Math.min(1, P.t / 0.8); }
  else if (P.on) {
    P.on = false; P.rel = sim.time;
    const tp = T.parts.trunk.rb.translation(), fw = { x: Math.sin(T.heading), z: Math.cos(T.heading) };
    let best = null, bd = 1.35;
    for (const o of round.barrels) { if (o.removed || o.rolled || o.heldBy) continue; const p = o.rb.translation(), d = flat(tp, p), f = ((p.x - tp.x) * fw.x + (p.z - tp.z) * fw.z) / (d || 1); if (d < bd && f > 0.25) { bd = d; best = o; } }
    if (best) {
      const yaw = inp.aimYaw ?? T.heading, ux = Math.sin(yaw), uz = Math.cos(yaw), v = T.parts.trunk.rb.linvel();
      const sp = Math.min(QB.maxSpeed, QB.minSpeed + (QB.maxSpeed - QB.minSpeed) * P.c), r = 0.3, p = best.rb.translation();
      best.rb.setRotation(M.qmul(M.qaxis(0, 1, 0, yaw), M.qaxis(0, 0, 1, Math.PI / 2)), true);
      best.rb.setAngularDamping(0.02); best.rb.setLinvel({ x: ux * sp, y: 0, z: uz * sp }, true); best.rb.setAngvel({ x: uz * sp / r, y: 0, z: -ux * sp / r }, true);
      best.thrown = { by: T, t: sim.time }; best.owner = T; best.longThrow = 9; best.rolled = { by: T, t: sim.time, hits: new Set(), near: new Map() };
      T.parts.trunk.rb.applyImpulse({ x: -ux * 22 * P.c, y: 0, z: -uz * 22 * P.c }, true);
      th.stats.throws = (th.stats.throws || 0) + 1;
      sim.events.push({ type: 'throw', who: T.index, kind: 'tonneau', power: P.c, t: sim.time }, { type: 'bowl', pos: { ...p }, power: P.c, t: sim.time });
    }
    P.c = 0;
  }
  // les bras : repliés pendant la charge, tendus juste après la poussée
  const rel = sim.time - P.rel < 0.3;
  inp.armPose = P.on ? { L: { dir: { x: 0.25, y: -0.35, z: 0.55 }, el: 1.7, g: 3 }, R: { dir: { x: -0.25, y: -0.35, z: 0.55 }, el: 1.7, g: 3 } }
    : rel ? { L: { dir: { x: 0.15, y: -0.5, z: 0.85 }, el: 0.15, g: 4 }, R: { dir: { x: -0.15, y: -0.5, z: 0.85 }, el: 0.15, g: 4 } } : null;
}
export function tickQuilles(round, sim, dt, rng) {
  const th = round.players.find((r) => r.i === round.thrower), runners = round.players.filter((r) => r !== th);
  for (const r of round.players) { r.h.hp = CFG.hpMax; r.h.ko = false; }
  round.refillT -= dt; if (round.refillT <= 0) { round.refillT = 1.2; refillBarrels(sim, round, rng); }
  // lanceur : seulement de côté, toujours face à la piste (visée de ±30°)
  { const T = th.h, i = T.input; i.z = 0; i.sprint = false; i.jump = false; if (i.aimYaw != null) i.aimYaw = M.clamp(Math.atan2(Math.sin(i.aimYaw - Math.PI), Math.cos(i.aimYaw - Math.PI)), -0.5, 0.5) + Math.PI; i.faceYaw = Math.PI; if (T.state === 'au sol') T.setState?.('debout'); }
  bowlPush(sim, round, th, dt);
  const tp = th.h.parts.chest.rb.translation();
  for (const r of runners) {
    const h = r.h, c = h.parts.chest.rb.translation(), prog = M.clamp((c.z - BOWL.startZ) / (BOWL.throwerZ - BOWL.startZ), 0, 1);
    r.stats.prog = Math.max(r.stats.prog || 0, prog); r.stats.dist = Math.max(r.stats.dist || 0, c.z - BOWL.startZ);
    if (h.state === 'au sol' && !r._down) { r._down = true; r.stats.falls = (r.stats.falls || 0) + 1; } else if (h.state !== 'au sol') r._down = false;
    // redescendu dans la cuvette du bas : retour au départ (jamais pendant un choc en cours)
    if (c.z < BOWL.returnZ && sim.time - (h.lastHitT || -9) > 0.8 && Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z) < 2.5 && !round.barrels.some((o) => o.rolled && flat(o.rb.translation(), c) < 1.4)) {
      const x = laneX(BOWL.startZ) + (rng() - 0.5) * 3; h.heading = 0; h.respawn({ x, y: bowlY(x, BOWL.startZ) + 0.02, z: BOWL.startZ }); h.lockT = sim.time + 0.7; r.stats.returns = (r.stats.returns || 0) + 1;
      sim.events.push({ type: 'pkReturn', who: h.index, t: sim.time }); }
    // ligne d'arrivée franchie (buste ou bassin au-delà de BOWL.finishZ, au pied de l'estrade) : la première quille qui
    // la passe gagne la manche, tout de suite (plus besoin de toucher le lanceur) ; on arrête le jeu et on passe aux scores
    const pz = Math.max(c.z, h.parts.trunk.rb.translation().z);
    if (!round.over && !r.backAt && pz >= BOWL.finishZ) { r.stats.reached = (r.stats.reached || 0) + 1; round.reaches = (round.reaches || 0) + 1; round.reachedBy = r.name; round.firstReachT ??= round.t;
      round.log.push({ t: round.t, type: 'reach', who: r.name }); sim.events.push({ type: 'reach', who: h.index, t: sim.time });
      r.stats.won = 1; round.winnerPid = r.pid; round.instantEnd = true; endQuilles(round, sim, 'quilles'); return; }
    if (r.backAt && round.t > r.backAt) { r.backAt = null; const x = laneX(BOWL.startZ) + (rng() - 0.5) * 3; h.heading = 0; h.respawn({ x, y: bowlY(x, BOWL.startZ) + 0.02, z: BOWL.startZ }); h.lockT = sim.time + 0.7; }
  }
  // tonneaux lancés : touches (renversés), esquives (passé à moins d'1,2 m sans toucher)
  for (const o of round.barrels) {
    const R0 = o.rolled; if (!R0) continue; if (R0.hits.size && !R0.counted) { R0.counted = true; th.stats.hitThrows = (th.stats.hitThrows || 0) + 1; } const p = o.rb.translation(), v = o.rb.linvel(), sp = Math.hypot(v.x, v.z);
    for (const r of runners) { const c = r.h.parts.trunk.rb.translation(), d = Math.hypot(p.x - c.x, p.z - c.z);
      if (r.h.lastHitT === sim.time || (r.h.lastHitBy === th.h && sim.time - (r.h.lastHitT || -9) < 0.05)) { if (!R0.hits.has(r.pid)) { R0.hits.add(r.pid); th.stats.hits = (th.stats.hits || 0) + 1; r.stats.hit = (r.stats.hit || 0) + 1; if (sp > 2.5) th.stats.downs = (th.stats.downs || 0) + 1; } }
      if (sp > 1.5) R0.near.set(r.pid, Math.min(R0.near.get(r.pid) ?? 9, d)); }
    if ((sp < 0.8 || p.z < 1) && !R0.done && sim.time - R0.t > 0.6) { R0.done = true; for (const [pid, d] of R0.near) if (!R0.hits.has(pid)) { const r = runners.find((x) => x.pid === pid); if (!r) continue; if (d < 1.2) r.stats.dodges = (r.stats.dodges || 0) + 1; else if (d < 2.6) r.stats.avoided = (r.stats.avoided || 0) + 1; } }
  }
  if (round.t >= MODES2.quilles.turn) endQuilles(round, sim, round.reaches ? 'quilles' : 'lanceur');
}
export function endQuilles(round, sim, winner) {
  const th = round.players.find((r) => r.i === round.thrower), runners = round.players.filter((r) => r !== th);
  th.stats.role = 'lanceur'; th.stats.holdT = Math.min(round.firstReachT ?? round.t, MODES2.quilles.turn); th.stats.accuracy = th.stats.throws ? Math.round(100 * (th.stats.hitThrows || 0) / th.stats.throws) : 0;
  th.score += Math.min(40, (th.stats.downs || 0) * 0.5) + (winner === 'lanceur' ? 15 : 0) + Math.min(12, th.stats.holdT / 10);
  // (la quille qui a touché gagne : elle passe devant tout le monde)
  for (const r of runners) { r.stats.role = 'quille'; r.score += (r.stats.prog || 0) * 8 + Math.min(10, r.stats.dodges || 0) + (r.pid === round.winnerPid ? 40 : 0); }
  round.over = true; round.endT = round.t; round.winner = winner; sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time });
}
export function quillesBot(h, sim, round, dt, rng, D) {
  const b = h.bot, inp = h.input, me = h.parts.trunk.rb.translation(), rec = round.byIdx.get(h.index);
  inp.x = inp.z = 0; inp.attack = inp.grab = inp.kick = inp.jump = false; inp.bowl = false; inp.sprint = false; inp.aimYaw = null; inp.faceYaw = null;
  if (h.state !== 'debout') return;
  if (rec.i === round.thrower) {
    if (h.carry) { inp.attack = false; return; }
    // un tonneau prêt : on se place derrière lui, on vise une quille (avec de l'avance sur sa course), on charge, on pousse
    // (lanceur sur sa ligne : seuls les tonneaux juste devant elle sont à sa portée)
    const ready = round.barrels.filter((o) => { if (o.removed || o.rolled || o.heldBy) return false; const z = o.rb.translation().z; return z > BOWL.platZ0 - 0.5 && (h.railZ == null || (z < h.railZ - 0.35 && z > h.railZ - 1.25)); });
    if (!b.tgt || b.tgt.removed || b.tgt.rolled || !ready.includes(b.tgt)) { let best = null, bd = 1e9; for (const o of ready) { const d = flat(me, o.rb.translation()); if (d < bd) { bd = d; best = o; } } b.tgt = best; b.push = null; }
    if (!b.tgt) { const g = { x: 0, z: BOWL.throwerZ }, d = flat(me, g); if (d > 0.4) { inp.x = (g.x - me.x) / d * 0.6; inp.z = (g.z - me.z) / d * 0.6; } return; }
    const p = b.tgt.rb.translation(), spot = { x: p.x, z: h.railZ ?? p.z + 0.85 }, d = h.railZ != null ? Math.abs(me.x - p.x) : flat(me, spot);
    const tg = round.players.filter((r) => r.i !== round.thrower && r.h.state !== 'au sol').map((r) => r.h).sort((a, c) => c.parts.trunk.rb.translation().z - a.parts.trunk.rb.translation().z)[Math.floor(rng() * 1.6) % 2] || null;
    let yaw = Math.PI;
    if (tg) { const t = tg.parts.trunk.rb.translation(), v = tg.parts.trunk.rb.linvel(), lead = flat(p, t) / 8; yaw = Math.atan2(t.x + v.x * lead - p.x, t.z + v.z * lead - p.z); }
    b.push ??= { t: 0, charge: 0.35 + rng() * 0.55, err: (rng() - 0.5) * D.aim * 1.4 };
    if (d > 0.3 && !b.push.t) { const l = d || 1; inp.x = (spot.x - me.x) / l * Math.min(1, d + 0.3); inp.z = (spot.z - me.z) / l * Math.min(1, d + 0.3); inp.faceYaw = Math.PI; return; }
    inp.aimYaw = M.clamp(yaw + b.push.err, Math.PI - 0.5, Math.PI + 0.5); inp.faceYaw = inp.aimYaw;
    b.push.t += dt; inp.bowl = b.push.t > 0.25 && b.push.t < 0.25 + b.push.charge;
    if (b.push.t > 0.6 + b.push.charge) { b.push = null; b.tgt = null; }
    return;
  }
  // quille : on monte la piste en zigzag, on esquive les tonneaux qui arrivent (pas de côté, ou saut au dernier moment)
  const th = round.players.find((r) => r.i === round.thrower).h, tp = th.parts.trunk.rb.translation();
  b.lane ??= (rng() - 0.5) * 4.6;
  if (sim.time > (b.laneT || 0)) { b.lane = M.clamp(b.lane + (rng() - 0.5) * 3, -2.6, 2.6); b.laneT = sim.time + 1.5 + rng() * 2; }
  let gx = me.z > BOWL.platZ0 - 3 ? tp.x : laneX(me.z + 3) + b.lane, gz = me.z > BOWL.platZ0 - 3 ? tp.z : me.z + 4;
  let dodge = 0, jump = false;
  for (const o of round.barrels) { if (!o.rolled) continue; const p = o.rb.translation(), v = o.rb.linvel(); if (v.z > -1 || p.z < me.z - 0.3) continue;
    const tt = (p.z - me.z) / -v.z; if (tt > 1.6) continue; const xa = p.x + v.x * tt, dx = xa - me.x;
    if (Math.abs(dx) < 1.0) { if (rng() < dt * 6 / Math.max(0.6, D.wait)) b.dodge = dx > 0 ? -1 : 1; if (tt < 0.35 && rng() < 0.35 * (1.2 - D.aim)) jump = true; dodge = b.dodge || (dx > 0 ? -1 : 1); } }
  if (dodge) { gx = M.clamp(me.x + dodge * 2, laneX(me.z) - 2.9, laneX(me.z) + 2.9); gz = me.z + 0.6; }
  const dx = gx - me.x, dz = gz - me.z, l = Math.hypot(dx, dz) || 1;
  inp.x = dx / l; inp.z = dz / l; inp.sprint = !dodge && h.energy > 45 && rng() < 0.97; inp.jump = jump;
  // coups de poing entre coureurs (9 déc.) : un rival à portée, devant ou à côté, et pas de tonneau à esquiver → une baffe de temps en temps
  if (!dodge && !jump) {
    let foe = null, fd = 1.15;
    for (const r of round.players) { if (r.i === round.thrower || r.h === h || r.h.state === 'au sol') continue; const q = r.h.parts.trunk.rb.translation(), d = flat(me, q); if (d < fd && q.z > me.z - 0.4) { fd = d; foe = q; } }
    if (foe) { b.punchT = (b.punchT || 0) - dt;
      if (b.punchT <= 0 && rng() < dt * 2.2 * (D.aggro ?? 1)) { b.punchT = 0.9 + rng() * 0.8; b.punchHold = 0.12 + rng() * 0.35; b.punchSeq = (b.punchSeq || 0) + 1; }
      if ((b.punchHold || 0) > 0) { b.punchHold -= dt; inp.aimYaw = Math.atan2(foe.x - me.x, foe.z - me.z); inp.attack = true; inp.attackSeq = b.punchSeq; } }
  }
}

// ========================================================================================================
// PARCOURS SUR LES TOITS : chacun son tour, un seul enchaînement d'obstacles, au chrono. Une chute = fin de l'essai.
// ========================================================================================================
const T_ = TOWN, BARS = T_.bars, HAY = T_.hay, SEE = T_.seesaw;
export const PK_OBST = [
  { name: 'Poutres en balancier', x0: -9, x1: 12.4, hint: 'avance doucement, reste au milieu des planches' },
  { name: 'Saut entre les toits', x0: 12.4, x1: 20, hint: 'prends de l’élan, saute au bord' },
  { name: 'Passerelle à bascule', x0: 20, x1: 31.0, hint: 'elle bascule quand tu passes le milieu' },
  { name: 'Barres suspendues', x0: 31.0, x1: 41.0, hint: 'saute vers la barre en maintenant S’agripper, balance-toi, lâche vers la suivante' },
  { name: 'Fils suspendus', x0: 41.0, x1: 51.2, hint: 'de fil en fil, puis lâche vers le toit' },
  { name: 'Saut dans la paille', x0: 51.2, x1: 63, hint: 'saute dans la charrette de foin' },
  { name: 'Arrivée', x0: 63, x1: 99, hint: 'passe la ligne' },
];
export const PK_LIMIT = 75, PK_TRIES = 3;
const pkStreet = (k) => ({ x: -1 + k * 1.9, y: 0.02, z: 6.6 + (k % 2) * 1.1 });
const nearSeg = (p, a, b) => { const ab = M.vsub(b, a), t = M.clamp(M.vdot(M.vsub(p, a), ab) / M.vdot(ab, ab), 0, 1); return M.vadd(a, M.vscale(ab, t)); };
export function pkObstacle(x) { return PK_OBST.findIndex((o) => x >= o.x0 && x < o.x1); }
const inHayZone = (t) => t.x > HAY.x0 - 0.4 && t.x < HAY.x1 + 0.4 && Math.abs(t.z) < HAY.z1 + 0.4;
export function createParkour(sim, R, round, players, rng, D, addPlayer) {
  const n = players.length;
  round.order = players.map((p, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [round.order[i], round.order[j]] = [round.order[j], round.order[i]]; }
  // (les joueurs humains passent en premier : après leur essai, ils peuvent aller directement aux résultats, les IA courent en arrière-plan)
  round.order.sort((a, b) => (players[a].bot ? 1 : 0) - (players[b].bot ? 1 : 0));
  players.forEach((p, i) => {
    const h = addPlayer(p, i, pkStreet(i), Math.PI); h.noFight = true; h.noFallDmg = true; h.drunkExtra = 0; h.jumpCost = 6; h.sprintCost = 5; h.lockT = Infinity;
    Object.assign(round.players[round.players.length - 1].stats, { prog: 0, falls: 0, obstacles: 0, landings: 0, swings: 0, finished: 0, time: null, tried: 0, tries: 0 });
  });
  round.pk = { k: -1, A: null };
  sim.unbreakable = (o) => ['planche', 'bascule', 'charrette', 'ridelle'].includes(o.kind);
  sim.respawnAt = (h) => pkStreet(round.byIdx.get(h.index)?.i || 0);
  // la paille amortit : tout ce qui tombe dedans est freiné (fort vers le bas, un peu à l'horizontale)
  sim.substepHooks.push((dt) => {
    const kv = Math.exp(-dt * 13), kh = Math.exp(-dt * 3);
    for (const h of sim.humans) for (const p of h.list) { const t = p.rb.translation(); if (t.x < HAY.x0 || t.x > HAY.x1 || Math.abs(t.z) > HAY.z1 || t.y > HAY.top + 0.15 || t.y < HAY.bed) continue;
      const v = p.rb.linvel(); p.rb.setLinvel({ x: v.x * kh, y: v.y < 0 ? v.y * kv : v.y, z: v.z * kh }, true); }
  });
  nextAttempt(sim, round);
}
// les éléments mobiles reprennent leur position de départ avant chaque essai
function resetCourse(sim) {
  for (const P of sim.rollers || []) { P.o.rb.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true); P.o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); P.o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); }
  if (sim.seesaw) { const o = sim.seesaw.o; o.rb.setRotation(M.qaxis(0, 0, 1, sim.seesaw.tilt), true); o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); }
}
function nextAttempt(sim, round) {
  const P = round.pk;
  if (P.A) { const h = P.A.rec.h, i = P.A.rec.i; if (h.hang) h.releaseBars(); h.narrowLine = null; h.heading = Math.PI; h.respawn(pkStreet(i)); h.lockT = Infinity; }
  // jusqu'à 3 essais par joueur (chacun repart du début) ; arrivé au bout, on passe au suivant
  const cur = P.A?.rec; if (!(cur && cur.stats.tries < PK_TRIES && !cur.stats.finished)) P.k++;
  if (P.k >= round.order.length) { P.A = null; round.over = true; round.endT = round.t; sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time }); return; }
  const rec = round.players.find((r) => r.i === round.order[P.k]), h = rec.h;
  resetCourse(sim);
  if (h.hang) h.releaseBars(); h.narrowLine = null; h.heading = Math.PI / 2; h.ko = false; h.hp = CFG.hpMax; h.respawn({ x: T_.startX, y: 6.02, z: 0 }); h.lockT = sim.time + 2.4; h.energy = CFG.energyMax;
  P.A = { rec, t0: round.t + 2.4, phase: 'go', doneT: 0, used: new Set(), relT: -9, best: T_.startX, sec: 0, hayLanded: false, offT: 0 };
  rec.stats.tried = 1; rec.stats.tries = (rec.stats.tries || 0) + 1; P.A.try = rec.stats.tries; round.activeH = h;
  sim.events.push({ type: 'pkStart', who: h.index, t: sim.time });
}
function finishAttempt(sim, round, A, finished, why) {
  const r = A.rec, el = Math.min(PK_LIMIT, round.t - A.t0);
  A.phase = 'done'; A.doneT = round.t; A.why = why; r.h.lockT = Infinity; if (r.h.hang) r.h.releaseBars();
  // on garde le meilleur essai : une arrivée (au meilleur temps), sinon le meilleur pourcentage (st.prog ne fait que monter)
  const t = Math.round(el * 10) / 10;
  if (finished) { r.stats.time = r.stats.finished ? Math.min(r.stats.time, t) : t; r.stats.finished = 1; }
  if (why === 'chute') r.stats.falls = (r.stats.falls || 0) + 1;
  r.stats.nofall = r.stats.finished && !r.stats.falls ? 1 : 0; r.stats.attemptT = el;
  A.last = A.try >= PK_TRIES || finished;
  round.log.push({ t: round.t, type: finished ? 'pkFinish' : why === 'chute' ? 'pkFall' : 'pkTimeout', who: r.name, time: el });
  sim.events.push({ type: finished ? 'finish' : why === 'chute' ? 'pkFall' : 'pkTimeout', who: r.h.index, t: sim.time });
}
// sections franchies (dans l'ordre) : on doit être posé sur le toit suivant
const SECTIONS = [{ x: 12.9, y: 6 }, { x: 20.4, y: 5.4 }, { x: 31.3, y: 5.0 }, { x: 41.3, y: 4.6 }, { x: 51.5, y: 4.0 }, { hay: true }];
export function tickParkour(round, sim, dt, rng) {
  const P = round.pk, A = P.A;
  for (const r of round.players) { r.h.hp = CFG.hpMax; r.h.ko = false; }
  // ceux qui attendent leur tour, immobiles dans la rue, sont mis en sommeil (ni contrôle ni physique) : la manche
  // (et l'accéléré quand le joueur passe aux résultats) va bien plus vite ; le coureur est réveillé
  if ((round._fz = (round._fz || 0) + 1) % 10 === 0) for (const r of round.players) { const h = r.h, act = P.A?.rec === r;
    if (act && h.frozen) sim.thaw(h);
    else if (!act && !h.frozen && h.state === 'debout' && h.stateTime > 2 && Math.hypot(h.parts.trunk.rb.linvel().x, h.parts.trunk.rb.linvel().z) < 0.3) { h.frozen = true; for (const q of h.list) q.rb.sleep(); } }
  if (P.A && P.A.rec.h.frozen) sim.thaw(P.A.rec.h);
  // planches en balancier : un léger rappel vers l'horizontale (elles oscillent et continuent de bouger après le passage)
  for (const R0 of sim.rollers || []) { const q = R0.o.rb.rotation(), a = 2 * Math.atan2(q.x, q.w), w = R0.o.rb.angvel().x; R0.o.rb.applyTorqueImpulse({ x: (-150 * a - 1.5 * w) * dt, y: 0, z: 0 }, true); R0.ang = a; }
  if (!A) return;
  const h = A.rec.h, inp = h.input, tr = h.parts.trunk.rb.translation(), st = A.rec.stats;
  A.el = round.t - A.t0;
  // (le joueur est passé aux résultats : ses essais restants ne se jouent pas)
  if (round.skipped && !A.rec.bot && A.phase === 'go') { A.rec.stats.tries = PK_TRIES; finishAttempt(sim, round, A, false, 'temps'); A.doneT -= 2.4; return; }
  if (round.skipped && !A.rec.bot && A.phase === 'done') A.rec.stats.tries = PK_TRIES;
  if (A.phase === 'done') { if (round.t - A.doneT > 2.4) nextAttempt(sim, round); return; }
  if (A.el > PK_LIMIT) { finishAttempt(sim, round, A, false, 'temps'); return; }
  const onFeet = h.legs.some((l) => l.contact);
  // sections franchies, réceptions, balancements réussis
  const nx = SECTIONS[A.sec];
  if (nx && (nx.hay ? inHayZone(tr) && tr.y < HAY.top + 1.3 : tr.x > nx.x && tr.y > nx.y + 0.45 && tr.y < nx.y + 2.2 && onFeet)) {
    A.sec++; st.obstacles = Math.max(st.obstacles || 0, A.sec); if (A.sec === 2 || A.sec === 6) st.landings++; if (A.sec === 4 || A.sec === 5) st.swings += [...A.used].filter((bi) => BARS[bi].set === (A.sec === 4 ? 0 : 1)).length;
    if (nx.hay) A.hayLanded = true;
    sim.events.push({ type: 'checkpoint', who: h.index, cp: A.sec, t: sim.time }); round.log.push({ t: round.t, type: 'cp', who: A.rec.name, cp: A.sec });
  }
  // arrivée : la ligne dans la rue, après la charrette
  if (A.hayLanded && tr.x > T_.finishX) { st.obstacles = 7; st.prog = 1; finishAttempt(sim, round, A, true); return; }
  if (!A.hayLanded) A.best = Math.max(A.best, Math.min(tr.x, SECTIONS[A.sec]?.x ?? HAY.x0) + (A.sec >= 5 ? 0 : 0));
  else A.best = Math.max(A.best, tr.x);
  st.prog = Math.max(st.prog || 0, M.clamp((A.best - T_.startX) / (T_.finishX - T_.startX), 0, 1));
  // chute : le corps arrive dans la rue (hors de la charrette) avant d'avoir atterri dans la paille. Un déséquilibre
  // rattrapé, ou une chute sur un toit, ne compte pas.
  const off = !A.hayLanded && !h.hang && tr.y < T_.fallY && !inHayZone(tr);
  A.offT = off ? A.offT + dt : 0;
  if (A.offT > 0.15) { finishAttempt(sim, round, A, false, 'chute'); return; }
  // poutres, planches, passerelle : on pose les pieds sur la ligne, bras écartés
  let nl = null;
  for (const L of sim.narrows || []) { let y = L.y; if (L.plank) { const q = L.plank.rb.rotation(), a = 2 * Math.atan2(q.z, q.w); y = sim.seesaw.py + (tr.x - SEE.x) * Math.tan(a) + 0.06; }
    if (tr.x > L.x0 - 0.15 && tr.x < L.x1 + 0.1 && Math.abs(tr.z) < 0.6 && tr.y > y + 0.5 && tr.y < y + 1.6) nl = L; }
  h.narrowLine = nl;
  // s'agripper (bouton maintenu) : on cherche une barre accessible (bras compris), le bras se tend vers elle, la main s'y ferme
  A.hint = null;
  inp.armPose = nl ? { L: { dir: { x: 0.95, y: 0.08, z: 0.1 }, el: 0.1, g: 2.2 }, R: { dir: { x: -0.95, y: 0.08, z: 0.1 }, el: 0.1, g: 2.2 } } : null;
  if (!h.hang && (h.state !== 'au sol' || !h.legs.some((l) => l.contact))) {
    let best = null;
    BARS.forEach((b, bi) => { if (bi === A.lastBar && sim.time - A.relT < 0.6) return; const p0 = { x: b.x, y: b.y, z: b.z0 }, p1 = { x: b.x, y: b.y, z: b.z1 };
      for (const arm of h.arms) { const sh = h.jointWorld(arm.shoulder), q = nearSeg(sh, p0, p1), d = M.vlen(M.vsub(q, sh)); if (!best || d < best.d) best = { b, bi, p0, p1, q, d, arm, sh }; } });
    if (best && best.d < 2.2) {
      // accessible : à portée de bras (avec une petite marge), au-dessus des épaules ou presque, et rien entre les deux
      // (tolérant : une main près du support, ou l'épaule à une bonne longueur de bras ; même un peu sous l'épaule)
      const handD = Math.min(...h.arms.map((arm) => { const hp = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 })); return M.vlen(M.vsub(nearSeg(hp, best.p0, best.p1), hp)); }));
      let clear = (best.d < 1.3 || handD < 0.65) && best.q.y > best.sh.y - 0.6;
      if (clear) { const dv = M.vsub(best.q, best.sh), L = M.vlen(dv); const hit = sim.world.castRay(new sim.R.Ray(best.sh, M.vscale(dv, 1 / (L || 1))), L, true, undefined, groups(0xffff, GROUP.STATIC)); if (hit && hit.timeOfImpact < L - 0.06) clear = false; }
      A.hint = { d: best.d, can: clear, bar: best.bi, kind: best.b.kind };
      if (inp.hang && best.d < 1.6) {
        // les deux bras se tendent vers le support (et la main est aidée à le rejoindre : le personnage « attrape »)
        const ch = h.parts.chest.rb.translation(), cq = h.parts.chest.rb.rotation(), at = M.qrot(M.qconj(cq), M.vsub(best.q, ch));
        inp.armPose = { L: { at: M.vadd(at, { x: 0.12, y: 0, z: 0 }), g: 3.4 }, R: { at: M.vadd(at, { x: -0.12, y: 0, z: 0 }), g: 3.4 } };
      }
      if (inp.hang && clear && sim.time - A.relT > 0.12) {
        const hands = h.arms.map((arm) => { const hp = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.21, z: 0 })), q = nearSeg(hp, best.p0, best.p1); return { arm, hp, q, d: M.vlen(M.vsub(q, hp)) }; });
        for (const x of hands) if (x.d < 0.9 && x.d > 0.05) { const f = M.vscale(M.vsub(x.q, x.hp), 160 * dt / x.d); x.arm.hand.rb.applyImpulse(f, true); }
        A.reachT = (A.reachT || 0) + dt;
        // la main touche (ou presque) le support, ou l'épaule est à portée de bras depuis un instant (le bras va jusqu'au
        // support : marge pour ne pas demander une précision au centimètre) : la prise est validée, la main se ferme dessus
        const shD = h.arms.map((arm) => { const sh = h.jointWorld(arm.shoulder); return M.vlen(M.vsub(nearSeg(sh, best.p0, best.p1), sh)); });
        // à portée et le bouton appuyé : la prise se fait tout de suite (les mains glissent jusqu'au support), sans exiger
        // de placer la main au centimètre près
        { const kmin = shD.indexOf(Math.min(...shD));
          hands.forEach((x, k) => { if (x.d < 0.65 || shD[k] < 1.3 || k === kmin) h.grabBar(x.arm, { ...x.q, z: M.clamp(x.q.z, best.b.z0 + 0.1, best.b.z1 - 0.1) }, sim.world, sim.R, x.hp); });
          if (h.hang) { h.hang.yaw = Math.PI / 2; h.hang.bar = best.bi; A.used.add(best.bi); A.hangT = round.t; A.reachT = 0; sim.events.push({ type: 'grabBar', who: h.index, t: sim.time }); }
        }
      } else A.reachT = 0;
    }
  }
  if (A.wasHang && !h.hang) { A.relT = sim.time; A.lastBar = A.wasHang - 1; const v = h.parts.trunk.rb.linvel(); A.relV = Math.hypot(v.x, v.y); } A.wasHang = h.hang ? (h.hang.bar ?? 0) + 1 : 0;
}
export function parkourBot(h, sim, round, dt, rng, D) {
  const inp = h.input, A = round.pk.A, b = h.bot;
  inp.x = inp.z = 0; inp.sprint = inp.jump = false; inp.attack = inp.kick = false; inp.faceYaw = null; inp.aimYaw = null;
  if (!A || A.rec.h !== h || A.phase !== 'go') { inp.hang = false; return; }
  if (round.t < A.t0) return;
  const tr = h.parts.trunk.rb.translation(), v = h.parts.trunk.rb.linvel(), x = tr.x;
  b.err ??= (rng() - 0.5) * 0.5 * D.aim;
  const zc = (k = 1) => { inp.z = M.clamp(-tr.z * 2.5, -0.5, 0.5) * k; };
  if (h.hang) {
    // balancement : on pousse dans le sens du mouvement, on lâche vers l'avant au bon moment
    const bar = BARS[h.hang.bar ?? 0]; inp.hang = true;
    inp.x = v.x > 0.15 ? 1 : v.x < -0.15 ? -1 : 0.5;
    b.relV ??= 1.4 + rng() * 0.4; b.relVy ??= rng() * 0.3;
    // lâcher quand le corps part vers l'avant et remonte (et au plus tard après 9 s) ; on ré-appuie aussitôt pour la suivante
    if (b.hangT !== A.hangT) { b.hangT = A.hangT; b.barT = sim.time; }
    if ((sim.time - b.barT > 0.15 && v.x > b.relV && v.y > b.relVy) || round.t - A.hangT > 9) { inp.hang = false; b.relV = null; b.relAt = sim.time; }
    return;
  }
  inp.hang = false;
  const air = h.state !== 'debout';
  const sec = A.sec;
  if (sec === 0) { if (x < 3.4) { inp.x = 0.8; zc(); } else { inp.x = 0.42; zc(1.2); } }
  else if (sec === 1) { b.run ??= 0; if (!b.run) { inp.x = x < 13.4 ? -0.5 : 0; if (x < 13.5) b.run = 1; } else { inp.x = 1; zc(); inp.sprint = true; if (x > 16.85 + b.err * 0.4) inp.jump = true; } }
  else if (sec === 2) { inp.x = x < 23.6 ? 0.7 : 0.45; zc(1.2); }
  else if (sec === 3) { inp.x = 1; zc(); inp.sprint = true; if (x > 34.45 + b.err * 0.3) { inp.jump = true; inp.hang = true; } }
  else if (sec === 4) { inp.x = 1; zc(); inp.sprint = true; if (x > 44.05 + b.err * 0.3) { inp.jump = true; inp.hang = true; } }
  else if (sec === 5) { inp.x = 0.9; zc(); inp.sprint = x < 52.5; if (x > 53.9 + b.err * 0.3) inp.jump = true; }
  else { inp.x = 0.9; zc(); }
  // en l'air vers une barre : on garde la prise demandée
  if (air && (sec === 3 || sec === 4) && sim.time - (b.relAt ?? -9) > 0.12) inp.hang = true;
}

// ======================================================================================================
// TRAIN DE LA MINE : 8 wagonnets dévalent la route de montagne. Le pilote est assis (siège souple : il peut être
// éjecté par un choc, une baffe, un tonneau). Direction, freins, poussée de départ ; dégâts des roues (minecart.js).
// ======================================================================================================
export const MINE_RACE = { countdown: 3.5, afterFirst: 30, respawnT: 2.4, slapCd: 0.7, slapReach: 1.5 };
// abscisse la plus proche AUTOUR de l'abscisse précédente (dans un lacet, la piste repasse tout près : pas de saut d'un brin à l'autre)
function trackLocal(T, x, z, s0, span = 22) {
  let bi = -1, bd = 1e9; const a = Math.max(0, Math.floor(s0 - span)), b = Math.min(T.n - 1, Math.ceil(s0 + span));
  for (let i = a; i <= b; i++) { const d = (T.X[i] - x) ** 2 + (T.Z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
  const tx = T.TX[bi], tz = T.TZ[bi], u = (x - T.X[bi]) * tx + (z - T.Z[bi]) * tz, lat = -(x - T.X[bi]) * tz + (z - T.Z[bi]) * tx;
  return { s: M.clamp(bi + u, 0, T.L), lat, d: Math.sqrt(bd) };
}
const trackYaw = (A) => Math.atan2(A.tx, A.tz);
function placeCart(sim, rec, s, lat) {
  const T = sim.track, A = T.at(s), yaw = trackYaw(A), C = rec.cart, h = rec.h;
  const p = { x: A.x - A.tz * lat, y: T.roadY(s, lat) + 0.12, z: A.z + A.tx * lat };
  if (h.seat) h.standUp(); h.seat = null;
  C.o.rb.setTranslation(p, true); C.o.rb.setRotation(M.qaxis(0, 1, 0, yaw), true); C.o.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); C.o.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
  C.steer = 0; C.steerIn = 0; C.brakeIn = 0; C.prevV = null; C.flipT = 0; C.airT = 0; C.maxFallV = 0; C.o.seatYaw = yaw;
  h.heading = yaw; h.ko = false; h.hp = CFG.hpMax;
  const sp = M.vadd(p, M.qrot(M.qaxis(0, 1, 0, yaw), { x: 0, y: CART.seat.y + 0.17, z: CART.seat.z }));
  h.respawn({ x: sp.x, y: sp.y - 0.9, z: sp.z }); h.setState('debout');
  h.sitOn(C.o, sim.world, sim.R); h.seat.t0 = null;
  rec.s = s;
}
export function createMine(sim, R, round, players, rng, D, addPlayer) {
  const T = sim.track, n = players.length;
  round.mine = { t0: MINE_RACE.countdown, order: [], firstT: null };
  // grille de départ : 4 de front, en rangées ; le joueur humain au hasard dans la grille
  const slots = players.map((_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  players.forEach((p, i) => {
    const k = slots[i], row = Math.floor(k / 4), col = k % 4, s = T.startS - row * 3.4, lat = (col - 1.5) * 2.7, A = T.at(s), yaw = trackYaw(A);
    const pos = { x: A.x - A.tz * lat, y: T.roadY(s, lat) + 0.12, z: A.z + A.tx * lat };
    const o = cleanOutfit(p.outfit), C = createCart(sim, pos, yaw, o.topColor);
    const h = addPlayer(p, i, { x: pos.x, y: pos.y + 0.2, z: pos.z }, yaw);
    h.noFight = true; h.noFallDmg = true; h.drunkExtra = 0; C.owner = h;
    const rec = round.players[round.players.length - 1]; rec.cart = C; rec.s = s; rec.slapT = -9; rec.outAt = null;
    Object.assign(rec.stats, { prog: 0, finished: 0, time: null, place: null, slaps: 0, slapped: 0, ejects: 0, ejected: 0, wheelDmg: 0, topSpeed: 0 });
    if (p.bot) Object.assign(h.bot, { lane: (col - 1.5) * 1.6, laneT: 0, nerve: 0.85 + rng() * 0.3 * (D.aggro || 1), slapK: 0.5 + rng() * 0.8 });
    placeCart(sim, rec, s, lat);
  });
  sim.substepHooks.push((dt) => { for (const r of round.players) stepCart(r.cart, sim, dt); });
  sim.respawnAt = (h) => { const r = round.byIdx.get(h.index); if (r) r.outAt = round.t - MINE_RACE.respawnT; const A = T.at(r?.s ?? T.startS); return { x: A.x, y: T.roadY(r?.s ?? T.startS, 0) + 1, z: A.z }; };
}
export function tickMine(round, sim, dt, rng) {
  const T = sim.track, MR = round.mine, go = round.t >= MR.t0;
  for (const r of round.players) {
    const h = r.h, C = r.cart, inp = h.input, ci = inp.cart || {}, st = r.stats, p = C.o.rb.translation();
    h.hp = CFG.hpMax; h.ko = false;
    // commandes du wagonnet (joueur : lues par le client ; IA : mineBot)
    if (!go || st.finished || !h.seat) { C.input.steer = ci.steer || 0; C.input.brake = st.finished ? 1 : go ? 0.2 : 1; C.input.push = 0; C.input.lean = 0; }
    else { C.input.steer = ci.steer || 0; C.input.brake = ci.brake || 0; C.input.push = round.t - MR.t0 < 4 || C.speed < 2 ? (ci.push || 0) : 0; C.input.lean = ci.lean || 0; }
    inp.seatLean = h.seat ? M.clamp(C.input.lean || 0, -1, 1) : 0;
    // progression le long de la piste
    const N = trackLocal(T, p.x, p.z, r.s); if (Math.abs(N.s - r.s) < 15) r.s = N.s; r.lat = N.lat;
    st.prog = Math.max(st.prog, M.clamp((r.s - T.startS) / (T.finishS - T.startS), 0, 1));
    const v = C.o.rb.linvel(), sp = Math.hypot(v.x, v.y, v.z); st.topSpeed = Math.max(st.topSpeed, sp);
    st.wheelDmg = C.dmg.reduce((a, b) => a + b, 0);
    if (!st.finished && go && r.s >= T.finishS) {
      st.finished = 1; st.time = Math.round((round.t - MR.t0) * 10) / 10; MR.order.push(r.pid); st.place = MR.order.length; st.prog = 1; MR.firstT ??= round.t;
      round.log.push({ t: round.t, type: 'mineFinish', who: r.name, place: st.place, time: st.time }); sim.events.push({ type: 'finish', who: h.index, place: st.place, t: sim.time });
    }
    // éjecté (le siège n'a pas tenu), wagonnet retourné, ou sorti de la piste : on repart un peu plus haut
    const off = Math.abs(N.lat) > T.at(r.s).w / 2 + 7 || p.y < T.roadY(r.s, 0) - 4;
    if (h.seat && (C.flipT > 1.0 || off) && !st.finished) { r.why = C.flipT > 1 ? 'retourné' : 'hors piste'; h.standUp(true); }
    // bloqué (contre un rocher, en travers) : au bout de 3 s, on est remis sur la piste
    r.stuckT = h.seat && go && !st.finished && Math.abs(C.speed || 0) < 0.5 ? (r.stuckT || 0) + dt : 0;
    if (r.stuckT > 3) { r.stuckT = 0; r.why = 'bloqué'; h.standUp(true); }
    if (!h.seat && r.outAt == null && !st.finished) {
      r.outAt = round.t; st.ejected++;
      const by = r.slappedBy && round.t - r.slappedAt < 2.5 ? r.slappedBy : null; if (by) by.stats.ejects++;
      round.log.push({ t: round.t, type: 'mineEject', who: r.name, by: by?.name }); sim.events.push({ type: 'eject', who: h.index, by: by?.h.index ?? -1, t: sim.time, why: r.why || 'choc', s: r.s }); r.why = null;
    }
    if (r.outAt != null && round.t - r.outAt > MINE_RACE.respawnT) {
      const s = Math.max(T.startS, r.s - 5), A = T.at(s); placeCart(sim, r, s, M.clamp(r.lat || 0, -A.w / 2 + 1.2, A.w / 2 - 1.2) * 0.5); r.outAt = null;
      sim.events.push({ type: 'respawn', who: h.index, t: sim.time });
    }
    if (st.finished && !h.seat && r.outAt == null) r.outAt = -1e9;
    // baffe (bouton d'attaque) : la main la plus proche part vers le voisin à portée
    stepCartSlap(r, round, sim, dt);
    // (le joueur est passé aux résultats : une IA finit la descente à sa place)
    if (round.skipped && !r.bot) { h.bot ||= { lane: 0, laneT: 0, nerve: 1, slapK: 0.5 }; mineBot(h, sim, round, dt, rng, round.D); }
  }
  // fin : tout le monde arrivé, ou 30 s après le premier, ou le temps maximum
  if (!round.over && (round.players.every((r) => r.stats.finished) || (MR.firstT != null && round.t - MR.firstT > MINE_RACE.afterFirst) || round.t > MODES2.mine.duration)) {
    round.over = true; round.endT = round.t; sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time });
  }
}
function stepCartSlap(r, round, sim, dt) {
  // (baffe : inp.cartSlap - l'attaque normale est coupée pour les pilotes, ils n'ont pas de combat à pied)
  const h = r.h, inp = h.input, seq = inp.cartSlapSeq | 0, pressed = (!!inp.cartSlap && !r._atk) || seq !== (r._seq ?? seq); r._atk = !!inp.cartSlap; r._seq = seq;
  inp.armPose = null;
  if (r.slap) {
    const S = r.slap; S.t += dt;
    const o = S.target?.h, ch = h.parts.chest.rb, cq = ch.rotation(), ct = ch.translation();
    // cible : la tête du voisin (ou à côté, dans le vide), en repère du buste ; le bras se tend vite
    const tw = o ? o.parts.head.rb.translation() : M.vadd(ct, M.qrot(cq, { x: S.side * 0.9, y: 0.25, z: 0.3 }));
    const reach = M.smooth(Math.min(1, S.t / 0.16)), at = M.qrot(M.qconj(cq), M.vsub(tw, ct)), L = M.vlen(at), atC = M.vscale(at, Math.min(1, 0.68 / (L || 1)));
    const rest = { x: S.side * 0.3, y: -0.1, z: 0.25 };
    inp.armPose = { [S.side > 0 ? 'L' : 'R']: { at: M.vadd(M.vscale(rest, 1 - reach), M.vscale(atC, reach)), g: 5 } };
    // le buste se penche vers la cible (on va chercher le voisin)
    inp.seatLean = (globalThis.LEAN_SGN ?? 1) * S.side * M.smooth(Math.min(1, S.t / 0.12));
    if (o && !S.hit && S.t > 0.08 && S.t < 0.3) {
      const arm = h.arms.find((a) => a.side === (S.side > 0 ? 'L' : 'R')), hp = M.vadd(arm.hand.rb.translation(), M.qrot(arm.hand.rb.rotation(), { x: 0, y: -0.15, z: 0 }));
      // (la main touche ce qu'elle rencontre en premier : tête, épaule, bras levé ou buste du voisin)
      let hd = o.parts.head.rb.translation(), d = M.vlen(M.vsub(hd, hp)) - 0.11, part = 'head';
      for (const pn of ['chest', 'uarmL', 'uarmR', 'farmL', 'farmR']) { const pp = o.parts[pn]?.rb.translation(); if (!pp) continue; const dp = M.vlen(M.vsub(pp, hp)) - (pn === 'chest' ? 0.16 : 0.08); if (dp < d) { d = dp; hd = pp; part = pn; } }
      S.minD = Math.min(S.minD ?? 9, d); if (globalThis.DBG_SLAP && S.t > 0.27) globalThis.DBG_SLAP(S, M.vlen(M.vsub(hd, ct)));
      if (d < 0.4) {
        S.hit = true; const dir = M.vscale(M.vsub(hd, ct), 1 / (M.vlen(M.vsub(hd, ct)) || 1)), J = 95 + 45 * Math.random();
        o.receiveHit(part, { x: dir.x * J, y: 8, z: dir.z * J }, hd, 4, 0.6);
        // le choc passe aussi dans le wagonnet voisin (il chasse un peu)
        // le choc passe dans le wagonnet voisin : poussée latérale appliquée haut (au niveau du pilote) -> il roule et chasse
        // un peu, sans se renverser à coup sûr (la stabilité latérale le rattrape)
        { const tc = S.target.cart.o.rb, tp = tc.translation(), cq = tc.rotation(), hp2 = M.vadd(tp, M.qrot(cq, { x: 0, y: CART.seat.y + 0.37, z: CART.seat.z }));
          tc.applyImpulseAtPoint({ x: dir.x * J * 0.75, y: 0, z: dir.z * J * 0.75 }, hp2, true); tc.applyTorqueImpulse({ x: 0, y: (Math.random() - 0.5) * J * 0.5, z: 0 }, true); }
        r.stats.slaps++; S.target.stats.slapped++; S.target.slappedBy = r; S.target.slappedAt = round.t;
        sim.events.push({ type: 'slap', J, score: 4 * CFG.scorePerDamage, pos: { ...hd }, power: 0.6, dmg: 4, head: part === 'head', from: h.index, to: o.index, t: sim.time, dir: { x: dir.x, y: 0, z: dir.z } });
      }
    }
    if (S.t > 0.38) r.slap = null;
    return;
  }
  if (!pressed || !h.seat || round.t < round.mine.t0 || round.t - r.slapT < MINE_RACE.slapCd) return;
  r.slapT = round.t;
  // voisin le plus proche à portée (devant ou sur le côté)
  const me = h.parts.chest.rb.translation(), q = r.cart.o.rb.rotation(), lft = M.qrot(q, { x: 1, y: 0, z: 0 });
  let best = null, bd = MINE_RACE.slapReach;
  for (const o of round.players) { if (o === r || !o.h.seat) continue; const t = o.h.parts.head.rb.translation(), d = M.vlen(M.vsub(t, me)); if (d < bd) { bd = d; best = o; } }
  const side = best ? (M.vdot(M.vsub(best.h.parts.head.rb.translation(), me), lft) > 0 ? 1 : -1) : (Math.random() < 0.5 ? 1 : -1);
  r.slap = { t: 0, side, target: best, hit: false };
  sim.events.push({ type: 'swing', who: h.index, t: sim.time });
}
// IA : suit la piste sur sa « voie », freine avant les virages serrés et les tremplins, baffe quand un voisin est collé
export function mineBot(h, sim, round, dt, rng, D) {
  const r = round.byIdx.get(h.index), b = h.bot, T = sim.track, C = r.cart, inp = h.input;
  inp.x = inp.z = 0; inp.attack = false; inp.kick = false; inp.cartSlap = false;
  const ci = (inp.cart ||= {}); ci.steer = 0; ci.brake = 0; ci.push = 0; ci.lean = 0;
  if (!h.seat || round.t < round.mine.t0 - 0.2) return;
  const p = C.o.rb.translation(), q = C.o.rb.rotation(), f = M.qrot(q, { x: 0, y: 0, z: 1 }), sp = Math.max(0, C.speed || 0);
  // voie : un écart latéral qui change de temps en temps (dépasser, se rabattre)
  b.laneT -= dt; if (b.laneT <= 0) { b.laneT = 3 + rng() * 5; b.lane = (rng() - 0.5) * 2.4; }
  // obstacles devant (rochers, tonneaux, caisses, wagonnets arrêtés) : on choisit une voie qui les évite
  let lane = b.lane;
  if ((b.obsT = (b.obsT || 0) - dt) <= 0) { b.obsT = 0.25; b.avoid = null; if (!b.avoidHold || sim.time > b.avoidHold) b.avoidPrev = null;
    const ahead = [];
    for (const o of sim.props) { if (!(o.kind === 'rocher' || o.kind === 'tonneau' || o.kind === 'caisse' || (o.cart && o !== C.o && Math.abs(o.rb.linvel().x) + Math.abs(o.rb.linvel().z) < 3))) continue;
      const t = o.rb.translation(); if (Math.abs(t.x - p.x) > 40 || Math.abs(t.z - p.z) > 40) continue; const N = trackLocal(T, t.x, t.z, r.s, 30); const ds = N.s - r.s; if (ds > 1 && ds < 10 + sp * 1.6 && N.d < 12) ahead.push({ ds, lat: N.lat, rad: o.kind === 'rocher' ? 1.2 : 0.9 }); }
    for (const st of sim.statics) if (st.kind === 'rocher') { const t = st.rb.translation(); if (Math.abs(t.x - p.x) > 40 || Math.abs(t.z - p.z) > 40) continue; const N = trackLocal(T, t.x, t.z, r.s, 30); const ds = N.s - r.s; if (ds > 1 && ds < 10 + sp * 1.6 && N.d < 12) ahead.push({ ds, lat: N.lat, rad: 1.3 }); }
    if (ahead.length) { const A2 = T.at(Math.min(T.L, r.s + 8)), hw = A2.w / 2 - 1.1; let best = lane, bs = -1e9;
      const cur = r.lat ?? 0, prev = b.avoidPrev;
      for (let L = -hw; L <= hw + 1e-6; L += 0.35) { let sc = -Math.abs(L - lane) * 0.3 - (prev != null ? Math.abs(L - prev) * 0.6 : 0);
        for (const o of ahead) { const gap = Math.abs(L - o.lat) - o.rad - 0.75; if (gap < 0) sc += gap * 10 / (1 + o.ds * 0.05);
          // (passer de l'autre côté d'un obstacle tout proche : impossible à temps)
          if ((cur - o.lat) * (L - o.lat) < 0 && o.ds < 4 + sp * 0.6) sc -= 25 / (1 + o.ds * 0.2); }
        if (sc > bs) { bs = sc; best = L; } }
      b.avoid = best; b.avoidPrev = best; b.avoidHold = sim.time + 1.5; if (globalThis.DBG_AVOID) globalThis.DBG_AVOID(r, ahead, best, lane); } }
  if (b.avoid != null) lane = b.avoid;
  // conduite (suivi de trajectoire) : cap de la piste un peu devant + correction de l'écart à la voie + anticipation du virage
  const A0 = T.at(Math.min(T.L, r.s + 1 + sp * 0.15)), A1 = T.at(Math.min(T.L, r.s + 3 + sp * 0.3)), latT = M.clamp(lane, -A0.w / 2 + 1.2, A0.w / 2 - 1.2);
  const angT = Math.atan2(f.x * A0.tz - f.z * A0.tx, f.x * A0.tx + f.z * A0.tz);
  const turn = Math.atan2(A0.tx * A1.tz - A0.tz * A1.tx, A0.tx * A1.tx + A0.tz * A1.tz) / Math.max(1, 2 + sp * 0.15);
  const want = -angT - Math.atan(4 * (latT - (r.lat ?? 0)) / (sp + 2)) - Math.atan(CART.wheelZ * 2 * turn);
  const lim = MINE.steerMax / (1 + MINE.steerSpeedK * Math.max(0, sp - 4));
  { const u = M.clamp(want / lim, -1, 1); ci.steer = Math.sign(u) * Math.abs(u) ** (1 / 1.4); }   // (la commande est progressive : on inverse la courbe)
  ci.lean = M.clamp(-ci.steer * 0.6, -1, 1);
  // vitesse visée : la courbure la plus forte devant, et les tremplins (on ne veut pas s'envoler trop loin)
  let kmax = 0; for (let s = r.s + 2; s < r.s + 10 + sp * 1.4; s += 2) kmax = Math.max(kmax, Math.abs(T.at(Math.min(T.L, s)).k));
  let vmax = Math.sqrt(5.2 * b.nerve / Math.max(0.004, kmax));
  for (const B of T.BUMPS) if (B.s - r.s > 0 && B.s - r.s < 8 + sp) vmax = Math.min(vmax, 12.5 * b.nerve);
  if (sp > vmax + 0.8) ci.brake = M.clamp((sp - vmax) / 3, 0.3, 1);
  if (round.t - round.mine.t0 < 4 || sp < 2) ci.push = 1;
  // baffe : un voisin collé, de temps en temps
  for (const o of round.players) { if (o === r || !o.h.seat) continue; const d = M.vlen(M.vsub(o.h.parts.head.rb.translation(), h.parts.head.rb.translation()));
    if (d < 1.4 && rng() < dt * 2.5 * b.slapK * (D.aggro || 1)) { inp.cartSlap = true; break; } }
}

// ---------- Classements ----------
export function rank2(round) {
  const rs = round.players.map((r) => ({ pid: r.pid, name: r.name, bot: r.bot, stats: { ...r.stats }, score: r.score, outT: r.outT, outCycle: r.outCycle }));
  if (round.mode === 'chairs') { rs.sort((a, b) => ((b.pid === round.winnerPid) - (a.pid === round.winnerPid)) || ((b.outCycle ?? 99) - (a.outCycle ?? 99)) || (avgReact(a) - avgReact(b))); rs.forEach((r) => { r.score = r.stats.survived || 0; }); }
  else if (round.mode === 'mine') { rs.sort((a, b) => ((b.stats.finished || 0) - (a.stats.finished || 0)) || (a.stats.finished && b.stats.finished ? a.stats.time - b.stats.time : (b.stats.prog || 0) - (a.stats.prog || 0))); rs.forEach((r) => { r.score = Math.round(100 * (r.stats.prog || 0)); }); }
  else if (round.mode === 'parkour') { rs.sort((a, b) => ((b.stats.finished || 0) - (a.stats.finished || 0)) || (a.stats.finished && b.stats.finished ? a.stats.time - b.stats.time : (b.stats.prog || 0) - (a.stats.prog || 0)) || (a.stats.falls - b.stats.falls)); rs.forEach((r) => { r.score = Math.round(100 * (r.stats.prog || 0)); }); }
  else if (round.mode === 'train') rankTrain(round, rs);
  else rs.sort((a, b) => b.score - a.score);
  rs.forEach((r, i) => { r.rank = i + 1; });
  return rs;
}
const avgReact = (r) => { const a = r.stats.reacts || []; return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 9; };
