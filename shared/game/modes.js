// Modes de jeu de la série : Dernier debout, Roi de la colline, Tir au pigeon.
// Tout est ici (création de la manche, règles, scores, statistiques, comportement des IA) et ne dépend que de la
// simulation : le même code tourne en solo dans la page et sur le serveur en ligne (autorité serveur).
import { CFG, GROUP, groups } from '../sim/config.js';
import * as MM from '../sim/math.js';
import { FLOOR, levelOf, onStairs } from '../sim/world.js';
import { botThink, npcThink, populateSaloon, route, nearest, clampRoom, shout, stageRoute, onStageArea } from '../sim/bot.js';
import { cleanOutfit } from './outfit.js';
import { MODES2, ARENA_OF, createChairs, tickChairs, chairsBot, createQuilles, tickQuilles, quillesBot, createParkour, tickParkour, parkourBot, createMine, tickMine, mineBot, rank2, endQuilles } from './modes2.js';
import { createJoute, tickJoute, jouteBot } from './joute.js';
import { createLasso, tickLasso, lassoBot } from './lasso.js';
import { createDiligence, tickDiligence, diligenceBot } from './diligence.js';
export { ARENA_OF } from './modes2.js';

export const MODES = {
  dm: { id: 'dm', name: 'Dernier debout', duration: 180, card: 'Le dernier debout gagne', len: '3 min',
    goal: 'Être le dernier debout.',
    brief: ['Tout est permis : poings, pieds, genoux, objets, meubles.', 'K.O. = éliminé jusqu’à la fin de la manche.', 'Un client frappé, même par ricochet, entre dans la bagarre.'],
    rules: ['Poings, pieds, genoux, objets et meubles : tout est permis.', 'Un combattant K.O. reste au tapis jusqu’à la fin de la manche.', 'Attention aux clients : frappé, même par ricochet (un corps ou un objet projeté sur lui), un client riposte et devient un adversaire à part entière.', 'Le dernier debout gagne (ancien client compris) · +1 point par élimination.'] },
  koth: { id: 'koth', name: 'Roi de la colline', duration: 135, zoneTime: 45, card: 'Tiens chaque zone 45 s', len: '2 min 15',
    goal: 'Tenir la zone active, l’une après l’autre.',
    brief: ['La scène, puis le comptoir, puis l’étage : 45 s chacune.', 'Seul dans la zone 3 s : elle est à toi, 1 point par seconde.', 'Zone close : +5 points à celui qui la tient.'],
    rules: ['Trois zones, conquises l’une après l’autre : la scène, puis le comptoir, puis l’étage (45 s chacune).', 'Reste seul dans la zone 3 s pour la capturer ; elle te rapporte 1 point par seconde tant qu’elle est à toi.', 'Un adversaire qui y entre la conteste : plus personne ne marque, chasse-le à coups de poing.', 'À la fin des 45 s, la zone est close (+5 points à celui qui la tient) et la suivante s’ouvre. K.O. : retour en jeu au bout de 5 s.'] },
  pigeon: { id: 'pigeon', name: 'Tir au pigeon', turn: 45, card: 'Tireurs, puis pigeons', len: '2 tours',
    goal: 'Deux camps : les tireurs au balcon, les pigeons en bas. Puis on échange.',
    brief: ['Tireurs au balcon, pigeons en bas ; au 2e tour, on inverse.', 'Tireur : vue à la première personne, à ton poste ; vise à la souris, charge (clic gauche), relâche. Le meuble suivant arrive tout seul dans tes mains.', 'Pigeon : esquive et tiens 45 s dans la zone.'],
    rules: ['Deux tours : la moitié des joueurs tire depuis le balcon, l’autre moitié esquive en bas ; au second tour, les rôles s’inversent.', 'Tireurs : uniquement du gros mobilier (chaises, tabourets, tables, tonneaux). Agrippe-le (clic droit maintenu), vise avec la souris (plus haut = plus loin), maintiens le clic gauche pour la puissance, relâche.', 'Pigeons : une barrière invisible vous garde dans la zone ; tenez 45 s.', 'Les tireurs gagnent s’ils mettent tous les pigeons K.O., sinon ce sont les pigeons · Tireur : 2 pts par touche, 5 par K.O. · Pigeon : 6 pts si on tient, +1 par esquive · +3 pour le camp gagnant.'] },
};
Object.assign(MODES, MODES2);
MODES.dm.keys = { pc: 'ZQSD bouger · Clic frapper (maintenir = charger) · F pied/genou · Clic droit saisir', touch: 'Joystick · Frapper (chaque tap = un coup) · Pied · Saisir' };
MODES.koth.keys = MODES.dm.keys;
MODES.pigeon.keys = { pc: 'Tireur : souris pour viser, clic gauche maintenu puis relâché pour lancer', touch: 'Tireur : glisser pour viser, maintenir Lancer puis relâcher · Pigeon : joystick, Courir, Saut' };
export const ORDER = ['dm', 'koth', 'pigeon'];
// (le Train de la mine est mis de côté : il sera refait plus tard d'après un fichier fourni ; son code reste en place)
// tirage habituel : 3 épreuves parmi ces 7 (Chaise musicale et Parkour sont mis de côté ; leur code reste en place)
export const ALL_MODES = ['dm', 'pigeon', 'koth', 'quilles', 'diligence', 'lasso', 'joute'];
export const NEW_MODES = ['quilles', 'diligence', 'lasso', 'joute'];
// tirage au hasard de n épreuves (mélange équitable)
export function drawModes(n = 3, rnd = Math.random) { const a = [...ALL_MODES]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }
// composition choisie (solo ou salon en ligne) : ['lasso', '?', 'joute'] -> les cases « au hasard » piochent parmi les épreuves pas encore prises
export function fillModes(sel, n = 3, rnd = Math.random) {
  const want = Array.from({ length: n }, (_, i) => (ALL_MODES.includes(sel?.[i]) ? sel[i] : null)), out = [];
  for (const m of want) { if (m) { out.push(m); continue; } const free = ALL_MODES.filter((x) => !want.includes(x) && !out.includes(x)), pool = free.length ? free : ALL_MODES; out.push(pool[Math.floor(rnd() * pool.length)]); }
  return out;
}
export const RANK_POINTS = [10, 7, 5, 4, 3, 2, 1, 1];
export const DIFFICULTY = {
  facile: { name: 'Facile', aggro: 0.55, wait: 1.8, aim: 0.45, drink: 1.3 },
  normal: { name: 'Normal', aggro: 1.0, wait: 1.0, aim: 0.2, drink: 1 },
  coriace: { name: 'Coriace', aggro: 1.35, wait: 0.55, aim: 0.07, drink: 0.8 },
};

// ---------- Lieux ----------
const SPAWNS = {
  dm: [[0.3, -2.6, Math.PI], [-5.0, 2.8, 1.2], [5.0, -0.4, -1.4], [4.0, -4.3, -0.6], [-4.4, -3.0, 0.8], [-1.5, 3.4, 2.6], [2.6, 3.0, -2.5], [-2.6, -0.4, 1.4]],
  koth: [[0.3, -1.0, Math.PI], [-5.2, 2.6, 1.6], [5.2, 2.6, -1.6], [-4.8, -3.6, 0.6], [4.8, -3.6, -0.6], [-2.2, 1.0, 2.0], [2.6, 1.2, -2.0], [0.2, 2.4, 3.1]],
};
export const ZONES = [
  { id: 'scene', name: 'La scène', x: 0, y: 0.4, z: -6.1, r: 1.7 },
  { id: 'comptoir', name: 'Le comptoir', x: -1.0, y: 0, z: 4.55, r: 1.6 },
  { id: 'etage', name: 'L’étage', x: 1.2, y: FLOOR.h, z: 6.25, r: 1.35 },
];
// Tir au pigeon : zone à tenir (rez-de-chaussée, à portée du balcon), place du lanceur, réserve de projectiles
export const PIGEON = { zone: { x0: -4.3, x1: 4.3, z0: -3.4, z1: 3.6 }, throwerZ: 5.6, ammoPer: 3, outDamage: 9, grace: 2 };
// camps du Tir au pigeon : moitié / moitié (le premier camp prend le joueur en plus si le nombre est impair), inversés au 2e tour
export const pigeonShooter = (i, turn) => (i % 2 === 0) === (turn % 2 === 0);

const flat = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const alive = (h) => h && !h.ko;

// ---------- Création d'une manche (ou d'un tour du Tir au pigeon) ----------
// players : [{ id, outfit, bot }] ; renvoie l'état de la manche. Les participants sont créés en premier (chacun son
// canal de collision), puis le saloon se remplit (barman, musiciens, clients) dans la limite de CFG.maxHumans.
export function createRound(sim, R, { mode, players, difficulty = 'normal', turn = 0, mi = 0, rng = Math.random, lite = false }) {
  const M = MODES[mode], D = DIFFICULTY[difficulty] || DIFFICULTY.normal;
  sim.series = true; sim.noConvert = mode !== 'dm'; sim.projDamageK = 1;
  const round = { mode, t: 0, over: false, players: [], byIdx: new Map(), turn, mi, difficulty, D, evSeen: 0, log: [] };
  const n = players.length;
  if (MODES2[mode]) {
    // nouveaux mini-jeux : chacun place ses participants (et son décor)
    sim.noConvert = true; sim.projDamageK = 1;
    const addPlayer = (p, i, pos, hd) => {
      const o = cleanOutfit(p.outfit), h = sim.addHuman({ position: pos, heading: hd, color: o.topColor, seed: 101 + i * 13 });
      h.role = p.bot ? 'fighter' : 'player'; h.pid = p.id; h.name = o.name; h.outfit = o; h.isBot = !!p.bot; h.contestant = true;
      h.hat = o.hat !== 'aucun' ? o.hatColor : undefined;
      if (p.bot) h.bot = { mode: 'approach', t: 0, wait: (1 + rng() * 2) * D.wait, aggro: Math.min(1.4, (0.5 + rng() * 0.5) * D.aggro), startT: 0 };
      const rec = { pid: p.id, name: o.name, h, bot: !!p.bot, i, stats: { elims: 0, deaths: 0, dmg: 0, hits: 0 }, score: 0, outT: null };
      round.players.push(rec); round.byIdx.set(h.index, rec); return h;
    };
    ({ chairs: createChairs, quilles: createQuilles, parkour: createParkour, mine: createMine, joute: createJoute, lasso: createLasso, diligence: createDiligence })[mode](sim, R, round, players, rng, D, addPlayer);
    round.M = M; return round;
  }
  let spots;
  if (mode === 'pigeon') {
    const Z = PIGEON.zone; spots = []; const sh = [], pg = [];
    for (let i = 0; i < n; i++) (pigeonShooter(i, turn) ? sh : pg).push(i);
    for (let i = 0; i < n; i++) {
      if (sh.includes(i)) { const k = sh.indexOf(i), x = (k - (sh.length - 1) / 2) * 2.4; spots.push([x, PIGEON.throwerZ, Math.PI, 1]); continue; }
      const k = pg.indexOf(i), a = (k / Math.max(1, pg.length)) * Math.PI * 2, x = (Z.x0 + Z.x1) / 2 + Math.cos(a) * 2.2, z = (Z.z0 + Z.z1) / 2 + Math.sin(a) * 2.0;
      spots.push([x, z, Math.atan2(-x, PIGEON.throwerZ - z), 0]);
    }
    round.shooters = new Set(sh);
  } else spots = SPAWNS[mode].map(([x, z, h]) => [x, z, h, 0]);
  players.forEach((p, i) => {
    const o = cleanOutfit(p.outfit); const [x, z, hd, fl] = spots[i % spots.length];
    const h = sim.addHuman({ position: { x, y: fl ? FLOOR.h : 0, z }, heading: hd, color: o.topColor, seed: 101 + i * 13 });
    h.role = p.bot ? 'fighter' : 'player'; h.pid = p.id; h.name = o.name; h.outfit = o; h.isBot = !!p.bot; h.contestant = true;
    h.hat = o.hat !== 'aucun' ? o.hatColor : undefined;
    if (p.bot) h.bot = { mode: 'approach', t: 0, charge: 0.5, side: 'slapL', wait: (1 + rng() * 2) * D.wait, goal: null, aggro: Math.min(1.4, (0.5 + rng() * 0.5) * D.aggro), startT: sim.time + 2.5 + rng() * 2.5, thirst: (0.6 + rng() * 0.8) * D.drink };
    const rec = { pid: p.id, name: o.name, h, bot: !!p.bot, i, stats: { elims: 0, deaths: 0, dmg: 0, hits: 0 }, score: 0, outT: null };
    if (mode === 'koth') Object.assign(rec.stats, { hold: 0, captures: 0, retakes: 0, defends: 0 });
    if (mode === 'pigeon') Object.assign(rec.stats, { throws: 0, thrHits: 0, thrKos: 0, survived: 0, dodges: 0, surviveT: 0, outT: 0, role: round.shooters.has(i) ? 'tireur' : 'pigeon' });
    // Tir au pigeon : les pigeons ne se battent jamais (ni coups, ni poussées, ni saisies), ils esquivent
    h.noFight = mode === 'pigeon' && !round.shooters.has(i);
    round.players.push(rec); round.byIdx.set(h.index, rec);
  });
  // le saloon autour : moins de monde quand il faut de la place (zones, Tir au pigeon)
  // (Dernier debout : aucun figurant ajouté, seulement les combattants ; les figurants sont pour la Bagarre libre)
  const crowd = mode === 'dm' ? { spectators: 0, seated: 0, fighters: 0 } : mode === 'koth' ? { spectators: 2, seated: 6, fighters: 0, upstairs: false } : { spectators: 0, seated: 3, fighters: 0, upstairs: false };
  // (en ligne, le serveur calcule tout : un peu moins de figurants pour tenir le temps réel)
  if (lite) { crowd.spectators = Math.min(crowd.spectators, 2); crowd.seated = Math.min(crowd.seated, 4); }
  round.crowd = populateSaloon(sim, R, rng, crowd);
  // Tir au pigeon : les tireurs restent à l'étage (rambarde fixe et incassable, paroi invisible pour eux seuls)
  if (mode === 'pigeon') sim.lockUpper(round.players.filter((r) => round.shooters.has(r.i)).reduce((m, r) => m | r.h.bit, 0));
  if (mode === 'koth') round.zones = ZONES.map((z) => ({ ...z, owner: null, cap: null, contested: false, hadEnemy: false }));
  if (mode === 'pigeon') {
    round.ammo = [];
    // tireurs : immobiles à leur poste, toujours debout (vue à la première personne), le prochain meuble leur arrive
    // directement dans les mains dès que le précédent est parti (voir pigeonHands)
    for (const r of round.players) if (round.shooters.has(r.i)) { const h = r.h, t = h.parts.trunk.rb.translation();
      Object.assign(h, { noRagdoll: true, noFallDmg: true, onlyThrow: true, noDrop: true, aimAssist: false }); r.post = { x: t.x, z: t.z }; r.nextAmmoT = 0.6; }
    sim.substepHooks.push((dt) => { for (const r of round.players) { if (!r.post) continue; const h = r.h, t = h.parts.trunk.rb, p = t.translation(), v = t.linvel(), m = h.mass;
      t.applyImpulse({ x: m * ((r.post.x - p.x) * 70 - v.x * 12) * dt, y: 0, z: m * ((r.post.z - p.z) * 70 - v.z * 12) * dt }, true);
      for (const [pn, k] of [['trunk', 1400], ['chest', 700]]) { const b = h.parts[pn].rb, q = b.rotation(), w = b.angvel(), e = MM.qlog(MM.qmul(MM.qaxis(0, 1, 0, h.heading), MM.qconj(q)));
        b.applyTorqueImpulse(MM.vscale({ x: k * e.x - k * 0.12 * w.x, y: 0, z: k * e.z - k * 0.12 * w.z }, dt), true); } } });
    // seulement du gros mobilier à lancer : les petits objets ne s'attrapent plus dans ce mode
    sim.bigOnly = true;
    // barrière invisible autour de la zone des pigeons : elle n'arrête QUE les pigeons (ni les objets, ni les tireurs, ni la caméra)
    let mask = 0; for (const r of round.players) if (!round.shooters.has(r.i)) mask |= r.h.bit;
    const Z = PIGEON.zone, body = sim.world.createRigidBody(R.RigidBodyDesc.fixed()), T = 0.1, H = 1.4;
    for (const [x, z, hx, hz] of [[(Z.x0 + Z.x1) / 2, Z.z0 - T, (Z.x1 - Z.x0) / 2 + T, T], [(Z.x0 + Z.x1) / 2, Z.z1 + T, (Z.x1 - Z.x0) / 2 + T, T], [Z.x0 - T, (Z.z0 + Z.z1) / 2, T, (Z.z1 - Z.z0) / 2 + T], [Z.x1 + T, (Z.z0 + Z.z1) / 2, T, (Z.z1 - Z.z0) / 2 + T]])
      sim.world.createCollider(R.ColliderDesc.cuboid(hx, H, hz).setTranslation(x, H, z).setFriction(0.1).setRestitution(0.2).setCollisionGroups(groups(GROUP.BALL, mask)), body);
  }
  round.M = M;
  return round;
}

// réserve de gros mobilier au balcon (chaises, tabourets, petites tables, tonneaux), quelques pièces à côté de chaque tireur
const C_ = (x, y, z, hh, r, color) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color }), B_ = (x, y, z, hx, hy, hz, color) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color });
const AMMO = [
  { kind: 'chaise', mass: 6, cols: [B_(0, 0.45, 0, 0.2, 0.025, 0.2, 0x7a5030), B_(0, 0.75, -0.18, 0.2, 0.28, 0.02, 0x7a5030), B_(0.17, 0.22, 0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(-0.17, 0.22, 0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(0.17, 0.22, -0.17, 0.02, 0.22, 0.02, 0x4a2c16), B_(-0.17, 0.22, -0.17, 0.02, 0.22, 0.02, 0x4a2c16)] },
  { kind: 'tabouret', mass: 7, cols: [C_(0, 0.72, 0, 0.04, 0.2, 0x8a2020), C_(0, 0.36, 0, 0.33, 0.035, 0x888888), C_(0, 0.02, 0, 0.02, 0.18, 0x888888)] },
  { kind: 'table', mass: 11, cols: [C_(0, 0.6, 0, 0.025, 0.36, 0x9a6a3a), C_(0, 0.3, 0, 0.29, 0.045, 0x4a2c16), C_(0, 0.02, 0, 0.02, 0.22, 0x4a2c16)] },
  { kind: 'tonneau', mass: 11, cols: [C_(0, 0.32, 0, 0.32, 0.25, 0x7a5030), C_(0, 0.55, 0, 0.025, 0.26, 0x666666), C_(0, 0.1, 0, 0.025, 0.26, 0x666666)] },
];
// Tir au pigeon : un meuble apparaît directement dans les mains du tireur dès que le précédent est lancé (enchaînement rapide) ;
// les meubles retombés en bas disparaissent au bout d'un moment (ils ne s'accumulent pas)
const AMMO_DELAY = 0.45, AMMO_MAX = 22;
function pigeonHands(round, sim, rng) {
  for (const r of round.players) { if (!r.post) continue; const h = r.h;
    if (h.carry || h.arms.some((a) => a.hold)) { r.nextAmmoT = round.t + AMMO_DELAY; continue; }
    if (round.t < r.nextAmmoT || h.ko) continue;
    const d = AMMO[Math.floor(rng() * AMMO.length) % AMMO.length], ch = h.parts.chest.rb, cp = ch.translation(), q = ch.rotation();
    const at = MM.vadd(cp, MM.qrot(q, { x: 0, y: -0.55, z: 0.55 }));
    const o = sim.addBody({ ...d, cols: d.cols.map((c) => ({ ...c })), pos: at, rotY: h.heading });
    o.ammo = true; o.bornT = round.t; round.ammo.push(o); sim.events.push({ type: 'propAdd', t: sim.time });
    sim.grab(h, o); if (h.carry) h.carry.lift.dur = 0.12;
    r.nextAmmoT = round.t + AMMO_DELAY;
  }
  // ménage : les plus anciens meubles tombés en bas s'en vont
  round.ammo = round.ammo.filter((o) => !o.removed);
  const down = round.ammo.filter((o) => !o.heldBy && o.rb.translation().y < FLOOR.h - 0.5);
  while (down.length > AMMO_MAX) sim.removeProp(down.shift());
  for (const o of down) if (round.t - o.bornT > 25 && o.rb.linvel && Math.hypot(o.rb.linvel().x, o.rb.linvel().z) < 0.2) sim.removeProp(o);
}
// (ancienne réserve posée au sol du balcon : plus utilisée, le meuble arrive dans les mains)
export function refillAmmo(round, sim, rng) {
  round.ammo = round.ammo.filter((o) => !o.removed && !o.broken && sim.props.includes(o) && o.rb.translation().y > FLOOR.h - 0.5);
  const shooters = round.players.filter((r) => round.shooters.has(r.i)), want = shooters.length * PIGEON.ammoPer;
  let k = 0;
  while (round.ammo.length < want && k++ < 20) {
    const d = AMMO[Math.floor(rng() * AMMO.length) % AMMO.length], s = shooters[round.ammo.length % shooters.length], sp = s.h.parts.trunk.rb.translation();
    const x = Math.max(-5.6, Math.min(5.6, (round.ammoSlot = ((round.ammoSlot || 0) + 1)) % 2 ? sp.x - 0.9 : sp.x + 0.9)), z = 6.6 + rng() * 0.4;
    const o = sim.addBody({ ...d, cols: d.cols.map((c) => ({ ...c })), pos: { x, y: FLOOR.h + 0.02, z }, rotY: rng() * 6.28 });
    o.ammo = true; round.ammo.push(o);
    sim.events.push({ type: 'propAdd', t: sim.time });
  }
}

// remise en jeu (Roi de la colline)
export function revive(h, pos) {
  h.ko = false; h.hp = CFG.hpMax; h.energy = CFG.energyMax; h.drunkExtra = 0; h.vomitT = 0; h.stunT = 0; h.ctrlLoss = 0;
  for (const a of h.arms) { a.phase = 'idle'; a.t = 0; a.c = 0; }
  h.respawn(pos); h.falls = h.falls || 0;
}

// ---------- Une image de jeu : règles, scores, statistiques ----------
const isShooter = (round, r) => round.mode === 'pigeon' && round.shooters.has(r.i);
export function tickRound(round, sim, dt, rng = Math.random) {
  if (round.over) return;
  round.t += dt;
  // Dernier debout : un client frappé (même par ricochet) qui riposte devient un adversaire à part entière
  if (round.mode === 'dm') for (const h of sim.humans) {
    if (h.role !== 'fighter' || h.ko || h.dead || round.byIdx.has(h.index) || h.isMusician || h.isBarman) continue;
    const name = h.name && !/^Un client/.test(h.name) ? h.name : `Le client n°${h.index}`;
    h.name = name; h.contestant = true; h.outfit ||= { topColor: h.color, name };
    const rec = { pid: 'npc' + h.index, name, h, bot: true, joined: true, i: round.players.length, stats: { elims: 0, deaths: 0, dmg: 0, hits: 0 }, score: 0, outT: null };
    round.players.push(rec); round.byIdx.set(h.index, rec);
    round.log.push({ t: round.t, type: 'join', who: name }); sim.events.push({ type: 'joinFight', who: h.index, t: sim.time });
  }
  // Dernier debout : un participant K.O. est mort jusqu'à la fin de la manche (ni spectateur, ni combattant)
  if (round.mode === 'dm') for (const r of round.players) if (r.h.ko && !r.dead) { r.dead = true; r.h.dead = true; if (r.h.role !== 'player') r.h.role = 'dead'; }
  // événements de la simulation (coups, lancers) depuis la dernière fois
  for (const e of sim.events) {
    if (e._r) continue; e._r = true;
    if (e.type === 'slap') { const a = round.byIdx.get(e.from), b = round.byIdx.get(e.to);
      if (a && b && a !== b) { a.stats.dmg += e.dmg || 0; a.stats.hits++; }
      if (a && b && isShooter(round, a) && !isShooter(round, b) && e.projectile) { a.stats.thrHits++; (a.hitWho ||= new Set()).add(b.pid); a.stats.touched = a.hitWho.size; } }
    if (e.type === 'throw' && round.mode === 'pigeon') { const a = round.byIdx.get(e.who); if (a && isShooter(round, a)) a.stats.throws++; }
  }
  // éliminations : à qui revient le K.O. (le dernier qui a frappé, s'il est récent)
  for (const r of round.players) {
    const h = r.h;
    if (h.ko && !r.koSeen) {
      r.koSeen = true; r.stats.deaths++; r.outT = round.t;
      const k = h.lastHitBy && sim.time - (h.lastHitT || -99) < 6 ? round.byIdx.get(h.lastHitBy.index) : null;
      if (k && k !== r) { k.stats.elims++; if (isShooter(round, k)) k.stats.thrKos++; }
      round.log.push({ t: round.t, type: 'ko', who: r.name, by: k ? k.name : null });
      sim.events.push({ type: 'elim', who: h.index, by: k ? k.h.index : -1, t: sim.time });
      if (round.mode === 'koth') r.reviveAt = round.t + 5;
    }
    if (!h.ko) r.koSeen = false;
  }
  if (round.mode === 'chairs') tickChairs(round, sim, dt, rng);
  else if (round.mode === 'quilles') tickQuilles(round, sim, dt, rng);
  else if (round.mode === 'parkour') tickParkour(round, sim, dt, rng);
  else if (round.mode === 'mine') tickMine(round, sim, dt, rng);
  else if (round.mode === 'joute') tickJoute(round, sim, dt, rng);
  else if (round.mode === 'lasso') tickLasso(round, sim, dt, rng);
  else if (round.mode === 'diligence') tickDiligence(round, sim, dt, rng);
  else if (round.mode === 'dm') tickDM(round, sim);
  else if (round.mode === 'koth') tickKOTH(round, sim, dt);
  else tickPigeon(round, sim, dt, rng);
}

function tickDM(round, sim) {
  const up = round.players.filter((r) => !r.h.ko);
  if (round.players.length >= 2 && up.length <= 1) endRound(round, sim);
  else if (round.t >= round.M.duration) endRound(round, sim);
}

function inZone(z, h) { const t = h.parts.trunk.rb.translation(); return flat(t, z) < z.r && Math.abs(t.y - (z.y + 1.0)) < 1.1 && !h.ko && h.state !== 'au sol'; }
// Roi de la colline : les zones s'ouvrent l'une après l'autre (scène, comptoir, étage), 45 s chacune
export const activeZone = (round) => round.zones?.[Math.min(round.zones.length - 1, Math.floor(round.t / round.M.zoneTime))];
function tickKOTH(round, sim, dt) {
  const idx = Math.min(round.zones.length - 1, Math.floor(round.t / round.M.zoneTime));
  if (round.zoneIdx !== idx) {
    // clôture de la zone précédente : +5 à celui qui la tient
    const prev = round.zones[round.zoneIdx];
    if (prev) { prev.closed = true; const o = round.players.find((r) => r.pid === prev.owner); if (o) { o.score += 5; o.stats.closes = (o.stats.closes || 0) + 1; } prev.cap = null; prev.contested = false; }
    round.zoneIdx = idx; const z = round.zones[idx]; z.active = true; z.openT = round.t;
    sim.events.push({ type: 'zoneChange', zone: z.id, name: z.name, t: sim.time }); round.log.push({ t: round.t, type: 'zone', zone: z.name });
  }
  for (const z of round.zones) z.active = z === round.zones[idx] && !z.closed;
  const z = round.zones[idx];
  if (!z.closed) {
    const occ = round.players.filter((r) => inZone(z, r.h)), pids = [...new Set(occ.map((r) => r.pid))];
    const wasContested = z.contested; z.contested = pids.length > 1;
    if (pids.length === 1) {
      const r = occ[0];
      if (z.owner === r.pid) { if (z.hadEnemy && wasContested) { r.stats.defends++; z.hadEnemy = false; } z.cap = null; }
      else {
        if (!z.cap || z.cap.pid !== r.pid) z.cap = { pid: r.pid, prog: 0 };
        z.cap.prog += dt / 3;
        if (z.cap.prog >= 1) { if (z.owner) r.stats.retakes++; z.owner = r.pid; z.cap = null; r.stats.captures++; z.hadEnemy = false;
          round.log.push({ t: round.t, type: 'capture', who: r.name, zone: z.name }); sim.events.push({ type: 'capture', zone: z.id, who: r.h.index, t: sim.time }); }
      }
    } else if (pids.length > 1) { if (z.owner && pids.includes(z.owner)) z.hadEnemy = true; }
    else if (z.cap) z.cap.prog = Math.max(0, z.cap.prog - dt / 3);
    if (z.owner && !z.contested) { const o = round.players.find((r) => r.pid === z.owner); if (o && !o.h.ko) { o.score += dt; o.stats.hold += dt; } }
  }
  for (const r of round.players) if (r.h.ko && r.reviveAt && round.t >= r.reviveAt) {
    const sp = SPAWNS.koth[Math.floor(Math.random() * SPAWNS.koth.length)]; r.reviveAt = null; revive(r.h, { x: sp[0], y: 0, z: sp[1] });
    sim.events.push({ type: 'revive', who: r.h.index, t: sim.time });
  }
  if (round.t >= round.M.duration) {
    const last = round.zones[round.zones.length - 1], o = round.players.find((r) => r.pid === last.owner);
    if (o && !last.closed) { o.score += 5; o.stats.closes = (o.stats.closes || 0) + 1; } last.closed = true;
    endRound(round, sim);
  }
}

// Tir au pigeon : un tour (deux par épreuve, rôles inversés)
function tickPigeon(round, sim, dt, rng) {
  const Z = PIGEON.zone, shooters = round.players.filter((r) => isShooter(round, r)), pigeons = round.players.filter((r) => !isShooter(round, r));
  pigeonHands(round, sim, rng);
  // esquives : un objet lancé par un tireur passe près d'un pigeon sans le toucher
  for (const o of sim.props) {
    const by = o.thrown?.by ? round.byIdx.get(o.thrown.by.index) : null;
    if (!by || !isShooter(round, by)) { if (o._pg && !o._pgDone) { o._pgDone = true; for (const [pid, d] of o._pg) { const r = round.players.find((x) => x.pid === pid); if (r && d < 1.5 && !o._pgHit?.has(pid) && !r.h.ko) r.stats.dodges++; } } continue; }
    o._pg ||= new Map(); const p = o.rb.translation();
    for (const r of pigeons) { if (r.h.ko) continue; const c = r.h.parts.chest.rb.translation(), d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z); o._pg.set(r.pid, Math.min(o._pg.get(r.pid) ?? 9, d)); if (r.h.lastHitT === sim.time) (o._pgHit ||= new Set()).add(r.pid); }
  }
  for (const r of pigeons) {
    const h = r.h; if (h.ko) continue;
    r.stats.surviveT += dt;
    // (la barrière invisible les garde dans la zone ; filet de sécurité si l'un d'eux était éjecté par-dessus)
    const t = h.parts.trunk.rb.translation(), inside = t.x > Z.x0 - 0.3 && t.x < Z.x1 + 0.3 && t.z > Z.z0 - 0.3 && t.z < Z.z1 + 0.3 && levelOf(t) === 0;
    r.outFor = inside ? 0 : (r.outFor || 0) + dt; r.outside = !inside;
    if (r.outFor > PIGEON.grace) { h.hp = Math.max(0, h.hp - PIGEON.outDamage * dt); if (h.hp <= 0 && !h.ko) { h.ko = true; h.koCount = (h.koCount || 0) + 1; h.fallCause = 'zone'; h.setState('au sol'); } }
  }
  const up = pigeons.filter((r) => !r.h.ko);
  if (!up.length || round.t >= round.M.turn) {
    const shootersWin = !up.length;
    for (const r of pigeons) if (!r.h.ko) r.stats.survived++;
    for (const r of shooters) r.score += r.stats.thrHits * 2 + r.stats.thrKos * 5 + (shootersWin ? 3 : 0);
    for (const r of pigeons) r.score += (r.h.ko ? 4 * Math.min(1, r.stats.surviveT / round.M.turn) : 6) + r.stats.dodges + (shootersWin ? 0 : 3);
    endRound(round, sim, shootersWin ? 'tireurs' : 'pigeons');
  }
}

function endRound(round, sim, winner = null) {
  round.over = true; round.endT = round.t; round.winner = winner;
  sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time });
}

// ---------- Classement d'une manche ----------
// renvoie [{ pid, name, rank, score, stats }] ; le score « de manche » selon le mode, et le classement qui en découle
export function roundRanking(round) {
  if (MODES2[round.mode]) return rank2(round);
  const rs = round.players.map((r) => ({ pid: r.pid, name: r.name, bot: r.bot, joined: !!r.joined, stats: { ...r.stats }, score: r.score, outT: r.outT, ko: r.h.ko, hp: r.h.hp }));
  if (round.mode === 'dm') {
    // debout d'abord (les plus en forme devant), puis par ordre d'élimination (le plus tard = mieux)
    rs.sort((a, b) => (a.ko - b.ko) || (a.ko ? (b.outT ?? 0) - (a.outT ?? 0) : b.hp - a.hp) || b.stats.elims - a.stats.elims || b.stats.dmg - a.stats.dmg);
    rs.forEach((r) => { r.score = r.stats.elims; });
  } else rs.sort((a, b) => b.score - a.score || b.stats.hits - a.stats.hits);
  rs.forEach((r, i) => { r.rank = i + 1; });
  return rs;
}

// ---------- IA des participants, selon le mode ----------
export function modeBotThink(h, sim, round, dt, rng = Math.random) {
  if (round.over) { h.input.x = h.input.z = 0; h.input.attack = false; return; }
  const D = round.D;
  // le joueur éliminé est passé aux résultats : la bagarre s'emballe (même règle pour toutes les IA, le vainqueur reste le vrai)
  const b = h.bot;
  if (round.rush && b) { if (!b._rushed) { b._rushed = true; b.aggro = Math.min(1.6, b.aggro * 1.5); b.thirst *= 0.3; } b.wait = Math.min(b.wait, 0.5); }
  if (round.mode === 'chairs') return chairsBot(h, sim, round, dt, rng, D);
  if (round.mode === 'quilles') return quillesBot(h, sim, round, dt, rng, D);
  if (round.mode === 'parkour') return parkourBot(h, sim, round, dt, rng, D);
  if (round.mode === 'mine') return mineBot(h, sim, round, dt, rng, D);
  if (round.mode === 'joute') return jouteBot(h, sim, round, dt, rng, D);
  if (round.mode === 'lasso') return lassoBot(h, sim, round, dt, rng, D);
  if (round.mode === 'diligence') return diligenceBot(h, sim, round, dt, rng, D);
  if (round.mode === 'dm') return botThink(h, null, dt, rng, sim);
  if (round.mode === 'koth') return kothBot(h, sim, round, dt, rng, D);
  return pigeonBot(h, sim, round, dt, rng, D);
}
const enemiesNear = (h, round, R) => { const me = h.parts.trunk.rb.translation(); let best = null, bd = R; for (const r of round.players) { const o = r.h; if (o === h || o.ko) continue; const t = o.parts.trunk.rb.translation(); if (Math.abs(t.y - me.y) > 1.2) continue; const d = flat(me, t); if (d < bd) { bd = d; best = o; } } return best ? { h: best, d: bd } : null; };
function kothBot(h, sim, round, dt, rng, D) {
  const b = h.bot, inp = h.input, me = h.parts.trunk.rb.translation();
  b.zoneT = (b.zoneT || 0) - dt;
  // un adversaire tout près : on se bat (règles de combat habituelles)
  // (on ne se bat que si l'autre est collé, ou s'il occupe la zone qu'on vise : le but reste de tenir les zones)
  let en = enemiesNear(h, round, 1.25);
  if (!en && b.zone) { const e2 = enemiesNear(h, round, 2.6); if (e2 && inZone(b.zone, e2.h)) en = e2; }
  if (en && h.state === 'debout') { b.target = en.h; b.tgtT = 1.5; return botThink(h, en.h, dt, rng, sim); }
  // (pas de détour pour aller boire : le but, ce sont les zones)
  inp.x = inp.z = 0; inp.attack = false; inp.grab = false; inp.drink = false; inp.sprint = false; inp.kick = false; inp.faceYaw = null; inp.aimYaw = null;
  if (h.state !== 'debout' || h.ko) return;
  b.zone = activeZone(round);
  const z = b.zone, lv = z.y > 1 ? 1 : 0;
  inp.attack = false;
  if (onStairs(me) || levelOf(me) !== lv) { const w = route(me, { x: z.x, z: z.z, level: lv }); const dx = w.x - me.x, dz = w.z - me.z, d = Math.hypot(dx, dz) || 1; inp.x = dx / d; inp.z = dz / d; inp.aimYaw = null; return; }
  const d = flat(me, z);
  // la scène est surélevée : on monte par une marche
  if (z.y > 0.2 && z.y < 1 && me.y < z.y + 0.75 && !onStageArea(me) || (z.y > 0.2 && z.y < 1 && me.y < z.y + 0.75 && d > z.r)) { const g = stageRoute(me, z, b); const gx = g.x - me.x, gz = g.z - me.z, gl = Math.hypot(gx, gz) || 1; inp.x = gx / gl; inp.z = gz / gl; inp.aimYaw = null; return; }
  if (d > z.r * 0.55) { const dx = z.x - me.x, dz = z.z - me.z; inp.x = dx / d; inp.z = dz / d; inp.sprint = d > 4 && h.energy > 40; inp.aimYaw = null; }
  else { inp.x = inp.z = 0; const en2 = enemiesNear(h, round, 4); if (en2) { const t = en2.h.parts.trunk.rb.translation(); inp.faceYaw = Math.atan2(t.x - me.x, t.z - me.z); } }
}
function pigeonBot(h, sim, round, dt, rng, D) {
  const b = h.bot, inp = h.input, me = h.parts.trunk.rb.translation(), rec = round.byIdx.get(h.index);
  inp.x = inp.z = 0; inp.attack = false; inp.grab = false; inp.grabTarget = null; inp.sprint = false; inp.kick = false; inp.faceYaw = null; inp.aimYaw = null; inp.aimPitch = 0;
  if (h.state !== 'debout' || h.ko) return;
  const go = (p, k = 1) => { const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1; inp.x = dx / d * k; inp.z = dz / d * k; return d; };
  const pigeons = round.players.filter((r) => !isShooter(round, r));
  if (isShooter(round, rec)) {
    // ---- tireur : agripper un meuble de la réserve, viser (direction + hauteur), charger, lâcher ----
    h.aimAssist = false;
    if (!h.carry) return;   // (le prochain meuble arrive tout seul dans les mains)
    b.pt = (b.pt || 0) - dt;
    if (!b.ptgt || b.ptgt.ko || b.pt <= 0) { const c = pigeons.filter((r) => !r.h.ko); b.ptgt = c.length ? c[Math.floor(rng() * c.length)].h : null; b.pt = 3 + rng() * 3; b.c0 = 0.6 + rng() * 0.35; }
    if (!b.ptgt) return;
    const C = h.carry, o = C.obj, tp = b.ptgt.parts.trunk.rb.translation(), tv = b.ptgt.parts.trunk.rb.linvel();
    const sp = CFG.throw2Speed * (0.35 + 0.65 * b.c0) / Math.pow(Math.max(1, o.mass), 0.3);
    const op = o.rb.translation(), from = { x: op.x, y: op.y + 0.3, z: op.z };
    let aim = { x: tp.x, y: tp.y, z: tp.z }; for (let k = 0; k < 2; k++) { const T = flat(from, aim) / (sp * 0.8); aim = { x: tp.x + tv.x * T, y: tp.y, z: tp.z + tv.z * T }; }
    if (rng() < dt * 1.5 || !b.err) b.err = { x: (rng() - 0.5) * 2 * D.aim * 3, z: (rng() - 0.5) * 2 * D.aim * 3 };
    aim.x += b.err.x; aim.z += b.err.z;
    const dx = flat(from, aim), dy = aim.y - from.y, g = CFG.gravity, v2 = sp * sp, disc = v2 * v2 - g * (g * dx * dx + 2 * dy * v2);
    const lo = disc > 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * dx)) : 0.7;
    inp.aimYaw = Math.atan2(aim.x - from.x, aim.z - from.z);
    inp.aimPitch = (lo - CFG.throw2Loft) / CFG.throwPitchK;
    b.cool = (b.cool || 0) - dt;
    if (C.phase === 'charge') inp.attack = (C.c || 0) < b.c0;
    else if (C.phase === 'hold') inp.attack = b.cool <= 0 && (b.aimT = (b.aimT || 0) + dt) > 0.4;
    else { inp.attack = false; b.aimT = 0; b.cool = 0.5; }
    return;
  }
  // ---- pigeon : bouger sans cesse dans la zone, esquiver ce qui arrive ----
  const Z = PIGEON.zone;
  let threat = null;
  for (const o of sim.props) { if (!o.thrown) continue; const p = o.rb.translation(), v = o.rb.linvel(); if (v.y > 6) continue;
    for (let T = 0.05; T < 1.6; T += 0.05) { const y = p.y + v.y * T - 0.5 * CFG.gravity * T * T; if (y < me.y + 0.4) { const q = { x: p.x + v.x * T, z: p.z + v.z * T }; if (flat(q, me) < 1.6) threat = { q, v }; break; } } if (threat) break; }
  if (threat && rng() > D.aim * 0.8) {
    let px = -threat.v.z, pz = threat.v.x; const l = Math.hypot(px, pz) || 1; px /= l; pz /= l;
    const c = { x: (Z.x0 + Z.x1) / 2, z: (Z.z0 + Z.z1) / 2 }; if ((me.x + px - c.x) ** 2 + (me.z + pz - c.z) ** 2 > (me.x - px - c.x) ** 2 + (me.z - pz - c.z) ** 2) { px = -px; pz = -pz; }
    inp.x = px; inp.z = pz; inp.sprint = h.energy > 20; return;
  }
  b.wt = (b.wt || 0) - dt;
  if (!b.wg || b.wt <= 0 || flat(me, b.wg) < 0.4) { b.wg = { x: Z.x0 + 0.7 + rng() * (Z.x1 - Z.x0 - 1.4), z: Z.z0 + 0.7 + rng() * (Z.z1 - Z.z0 - 1.4) }; b.wt = 1.5 + rng() * 2.5; }
  go(b.wg, 0.75);
  inp.faceYaw = Math.atan2(-me.x, PIGEON.throwerZ - me.z);
}

// ---------- Les PNJ du décor (barman, musiciens, clients) : comportement habituel ----------
export function crowdThink(h, sim, dt, rng, player) { return npcThink(h, sim, dt, rng, player); }

// ---------- Le joueur a perdu (ou fini) et passe aux résultats : la manche est conclue TOUT DE SUITE ----------
// Pas de suite en accéléré : chaque IA encore en jeu reçoit un résultat tiré au hasard autour de son niveau (la difficulté
// choisie), le joueur garde exactement ce qu'il a fait. Ensuite le classement et les primes se calculent comme d'habitude.
export const SKILL = { facile: 0.35, normal: 0.55, coriace: 0.75 };
export function resolveSkipped(round, rng = Math.random) {
  if (round.over) return;
  const base = SKILL[round.difficulty] ?? 0.55, skill = (r) => (r._skill ??= M_clamp(base + (rng() - 0.5) * 0.5, 0.05, 0.98));
  const bots = round.players.filter((r) => r.bot);
  if (round.mode === 'dm') {
    const up = round.players.filter((r) => !r.h.ko).map((r) => ({ r, p: skill(r) + rng() * 0.35 })).sort((a, b) => b.p - a.p);
    let t = round.t;
    for (let i = up.length - 1; i >= 1; i--) { const { r } = up[i]; t += 4 + rng() * 10; r.h.ko = true; r.outT = t; r.stats.deaths++;
      const k = up[Math.floor(rng() * i)].r; k.stats.elims++; k.stats.dmg += Math.round(40 + rng() * 60); r.stats.dmg += Math.round(rng() * 50); }
    for (const { r } of up) r.stats.hits += Math.round(2 + skill(r) * 10 * rng());
  } else if (round.mode === 'chairs') {
    const left = round.players.filter((r) => round.alive.has(r.pid)).map((r) => ({ r, p: skill(r) + rng() * 0.4 })).sort((a, b) => a.p - b.p);
    let cyc = round.cycle ?? 0;
    for (let i = 0; i < left.length - 1; i++) { const r = left[i].r; round.alive.delete(r.pid); r.outCycle = cyc++; r.outT = round.t + i * 20; r.stats.out = true;
      for (const o of left.slice(i + 1)) { o.r.stats.survived = (o.r.stats.survived || 0) + 1; o.r.stats.outlived = round.players.filter((x) => !round.alive.has(x.pid)).length; }
      (r.stats.reacts ||= []).push(0.6 + (1 - skill(r)) * 1.5 * rng()); }
    round.winnerPid = left[left.length - 1]?.r.pid;
  } else if (round.mode === 'parkour') {
    for (const r of bots) { const st = r.stats; if (st.finished || (st.tries || 0) >= 3) continue;
      const sk = skill(r), tries = Math.max(st.tries || 0, 1) + Math.floor(rng() * (3 - Math.max(st.tries || 0, 1) + 1));
      if (rng() < 0.15 + sk * 0.8) { st.finished = 1; st.time = Math.round((34 + (1 - sk) * 22 + rng() * 8) * 10) / 10; st.prog = 1; st.obstacles = 7; st.nofall = tries === 1 ? 1 : 0; st.falls = (st.falls || 0) + tries - 1; }
      else { st.prog = Math.max(st.prog || 0, M_clamp(0.25 + sk * 0.6 + (rng() - 0.5) * 0.3, 0.05, 0.97)); st.obstacles = Math.max(st.obstacles || 0, Math.floor(st.prog * 6)); st.falls = (st.falls || 0) + tries; }
      st.tries = 3; st.tried = 1; st.landings = (st.landings || 0) + Math.floor(1 + sk * 3); st.swings = (st.swings || 0) + Math.floor(sk * 6); }
  } else if (round.mode === 'mine') {
    const MR = round.mine, el = Math.max(0, round.t - MR.t0);
    const left = bots.filter((r) => !r.stats.finished).map((r) => ({ r, tt: el + (1 - (r.stats.prog || 0)) * (60 + (1 - skill(r)) * 35) + rng() * 8 })).sort((a, b) => a.tt - b.tt);
    for (const { r, tt } of left) { const st = r.stats; if (rng() < 0.1 + (1 - skill(r)) * 0.15 && (st.prog || 0) < 0.85) { st.prog = Math.max(st.prog || 0, 0.85 + rng() * 0.1); continue; }
      st.finished = 1; st.time = Math.round(tt * 10) / 10; MR.order.push(r.pid); st.place = MR.order.length; st.prog = 1;
      st.slaps += Math.floor(rng() * 4 * skill(r)); st.ejected += rng() < 0.4 ? 1 : 0; }
  } else if (round.mode === 'koth') {
    // le temps restant : chaque IA encore en jeu tient les zones à proportion de son niveau
    const left = Math.max(0, round.M.duration - round.t), up = bots.filter((r) => !r.h.ko).map((r) => ({ r, w: skill(r) * (0.5 + rng()) })), W = up.reduce((a, b) => a + b.w, 0) || 1;
    for (const { r, w } of up) { const hold = left * 0.8 * w / W; r.stats.hold += hold; r.score += hold; r.stats.captures += Math.round(hold / 15 + rng()); }
    const z = round.zones?.filter((x) => !x.closed) || []; for (const zz of z) { const o = up.length ? up[Math.floor(rng() * up.length)].r : null; if (o) { o.score += 5; o.stats.closes = (o.stats.closes || 0) + 1; } zz.closed = true; }
  } else if (round.mode === 'pigeon') {
    const shooters = round.players.filter((r) => round.shooters.has(r.i)), pigeons = round.players.filter((r) => !round.shooters.has(r.i));
    const left = Math.max(0, round.M.turn - round.t), shK = shooters.reduce((a, r) => a + (r.bot ? skill(r) : 0.5), 0) / Math.max(1, shooters.length);
    for (const r of pigeons) { if (r.h.ko) continue; if (!r.bot) { r.h.ko = true; continue; }
      const pOut = Math.min(0.9, shK * left / round.M.turn * (1.3 - skill(r))); if (rng() < pOut) { r.h.ko = true; r.stats.surviveT += left * rng(); const k = shooters[Math.floor(rng() * shooters.length)]; if (k) { k.stats.thrKos++; k.stats.elims++; k.stats.thrHits += 1 + Math.floor(rng() * 2); } }
      else { r.stats.surviveT += left; r.stats.dodges += Math.floor(rng() * 4 * skill(r)); } }
    for (const k of shooters) { k.stats.throws += Math.floor(left / 4); k.stats.thrHits += Math.floor(rng() * 3 * (k.bot ? skill(k) : 0)); }
    const up = pigeons.filter((r) => !r.h.ko), shootersWin = !up.length;
    for (const r of pigeons) if (!r.h.ko) r.stats.survived++;
    for (const r of shooters) r.score += r.stats.thrHits * 2 + r.stats.thrKos * 5 + (shootersWin ? 3 : 0);
    for (const r of pigeons) r.score += (r.h.ko ? 4 * Math.min(1, r.stats.surviveT / round.M.turn) : 6) + r.stats.dodges + (shootersWin ? 0 : 3);
    round.winner = shootersWin ? 'tireurs' : 'pigeons';
  } else if (round.mode === 'quilles') {
    const left = Math.max(0, round.M.turn - round.t), th = round.players.find((r) => r.i === round.thrower), runners = round.players.filter((r) => r !== th);
    for (const r of runners) { if (!r.bot) continue; const sk = skill(r);
      const reach = Math.floor(left / 60 * (rng() < sk ? 1 + rng() * 1.5 : rng() * 0.6)); if (reach) { r.stats.reached = (r.stats.reached || 0) + reach; round.reaches = (round.reaches || 0) + reach; round.reachedBy ??= r.name; round.firstReachT ??= round.t + rng() * left; }
      r.stats.prog = Math.max(r.stats.prog || 0, M_clamp(0.3 + sk * 0.6 + (rng() - 0.5) * 0.3, 0, 1)); r.stats.dodges = (r.stats.dodges || 0) + Math.floor(rng() * 4 * sk); r.stats.avoided = (r.stats.avoided || 0) + Math.floor(rng() * 5); r.stats.falls = (r.stats.falls || 0) + Math.floor(rng() * 4); }
    if (th.bot) { const n = Math.floor(left / 1.8); th.stats.throws = (th.stats.throws || 0) + n; const hk = Math.floor(n * (0.15 + skill(th) * 0.35)); th.stats.hitThrows = (th.stats.hitThrows || 0) + hk; th.stats.hits = (th.stats.hits || 0) + hk; th.stats.downs = (th.stats.downs || 0) + hk; }
    endQuilles(round, { events: [], time: 0 }, round.reaches ? 'quilles' : 'lanceur');
  }
  round.over = true; round.endT = round.t; round.quick = true;
}
const M_clamp = (x, a, b) => Math.max(a, Math.min(b, x));
