import * as M from './math.js';
import { BANJO } from './banjo_env.js';
// IA simple pour les persos non joués. Elle ne fait que remplir h.input (comme un joueur) :
// la physique est exactement la même pour tous.
// Comportements : aller boire quand l'énergie baisse, ramasser une bouteille et la lancer de loin,
// gifler de près (charge variable).
import { FLOOR, levelOf, onStairs, stairsAt, STAIRS } from './world.js';
import { CFG } from './config.js';
const flat = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);

// ---------- Se déplacer d'un étage à l'autre : par l'un des deux escaliers (le plus court) ----------
const STW = STAIRS.map((S) => ({ S, bot: { x: S.cx, z: S.z0 - 1.0 }, top: { x: S.cx, z: 5.6 }, beside: { x: S.open === 'x1' ? S.x1 + 0.9 : S.x0 - 0.9, z: S.z0 - 1.5 }, upEnd: { x: S.cx, z: 6.0 }, landing: { x: S.open === 'x1' ? S.x1 + 0.5 : S.x0 - 0.5, z: 6.0 } }));
const nearSide = (me, W) => (W.S.open === 'x1' ? me.x < W.S.x1 + 0.6 : me.x > W.S.x0 - 0.6) && me.z > W.S.z0 - 0.6 && me.z < W.S.z1;
// Monter sur la scène (40 cm) : par une des trois marches. Renvoie le point où aller maintenant.
const STAGE_STEPS = [{ a: { x: -0.9, z: -4.55 }, b: { x: -0.9, z: -5.7 } }, { a: { x: -2.75, z: -5.9 }, b: { x: -1.7, z: -5.9 } }, { a: { x: 2.75, z: -5.9 }, b: { x: 1.7, z: -5.9 } }];
export const onStageArea = (p) => p.x > -2.1 && p.x < 2.1 && p.z < -5.2;
export function stageRoute(me, goal, mem = {}) {
  let S = STAGE_STEPS[0], sd = 1e9; for (const x of STAGE_STEPS) { const dd = flat(me, x.a) + flat(x.a, goal); if (dd < sd) { sd = dd; S = x; } }
  mem.stepPh = flat(me, S.a) < 0.35 ? 1 : (mem.stepPh && flat(me, S.a) < 1.0 ? mem.stepPh : 0);
  return mem.stepPh ? S.b : S.a;
}
export function route(me, goal) {
  const gl = goal.level ?? 0;
  const st = stairsAt(me);
  if (st) { const W = STW.find((w) => w.S === st); return gl === 1 ? (me.z > 4.3 ? W.landing : W.upEnd) : { x: W.S.cx, z: W.S.z0 - 1.3 }; }
  const ml = levelOf(me);
  if (ml === gl) return goal;
  // escalier le plus court : (moi -> bas/haut) + (haut/bas -> but)
  let W = STW[0], best = 1e9;
  for (const w of STW) { const c = ml === 0 ? flat(me, w.bot) + flat(w.top, goal) : flat(me, w.top) + flat(w.bot, goal); if (c < best) { best = c; W = w; } }
  if (ml === 0) {
    if (flat(me, W.bot) < 0.9) return W.upEnd;
    if (nearSide(me, W)) return W.beside;     // à côté de l'escalier : on le contourne par devant
    return W.bot;
  }
  if (flat(me, W.top) < 0.8 || (W.S.open === 'x1' ? me.x < W.S.x1 - 0.05 : me.x > W.S.x0 + 0.05)) return { x: W.S.cx, z: W.S.z0 - 1.3 };
  return W.top;
}
// même étage (ou tous deux dans l'escalier) ?
const sameFloor = (a, b) => (onStairs(a) && onStairs(b)) || (!onStairs(a) && !onStairs(b) && levelOf(a) === levelOf(b));

// Choix de cible : on garde sa cible un moment (pas de zapping), on préfère le plus proche,
// on se venge de celui qui vient de nous frapper, et on ignore ceux qui sont K.O.
export function chooseTarget(h, sim, dt, rng = Math.random) {
  const b = h.bot; b.tgtT = (b.tgtT || 0) - dt;
  const cur = b.target;
  const valid = (o) => o && o !== h && !o.ko && sim.humans.includes(o) && (o.role === undefined || o.role === 'fighter' || o.role === 'player' || o === h.lastHitBy);
  // vengeance immédiate
  if (h.lastHitBy && valid(h.lastHitBy) && sim.time - (h.lastHitT || -9) < 0.5 && h.lastHitBy !== cur && rng() < 0.7) { b.target = h.lastHitBy; b.tgtT = 3 + rng() * 3; return b.target; }
  if (valid(cur) && b.tgtT > 0 && cur.state !== 'au sol') return cur;
  const me = h.parts.trunk.rb.translation(); let best = null, bs = 1e9;
  for (const o of sim.humans) { if (!valid(o)) continue;
    const t = o.parts.trunk.rb.translation(); let sc = flat(me, t) + 2 * Math.abs(levelOf(me) - levelOf(t)) + rng() * 2.5 + (o.state === 'au sol' ? 3 : 0) + (o === cur ? -0.5 : 0) + (o.role === 'player' ? -1.5 : 0);
    if (sc < bs) { bs = sc; best = o; } }
  b.target = best; b.tgtT = 4 + rng() * 5;
  return best;
}

export function botThink(h, target, dt, rng = Math.random, sim = null) {
  const b = h.bot || (h.bot = { mode: 'approach', t: 0, charge: 0.5, side: 'slapL', wait: 1 + rng() * 2, goal: null, aggro: 0.5 + rng() * 0.5 });
  b.t += dt;
  // Mêlée générale : chaque IA choisit sa cible parmi TOUS les persos (joueur ou autres IA)
  if (sim && sim.humans.length > 2) target = chooseTarget(h, sim, dt, rng) || target;
  const inp = h.input;
  inp.slapL = false; inp.slapR = false; inp.x = 0; inp.z = 0; inp.grab = false; inp.drink = false; inp.sprint = false; inp.grabTarget = null; inp.push = false; inp.attack = false; inp.aimYaw = null; inp.aimPitch = 0; inp.faceYaw = null; inp.kick = false;
  if (b.mode === 'drink' && h.state !== 'au sol') inp.drink = true;   // on continue de boire même en titubant
  if (h.state !== 'debout' || h.ko) { if (b.mode !== 'drink') b.mode = 'approach'; return; }
  const me = h.parts.trunk.rb.translation();
  const held = h.arms.find((a) => a.hold);
  // début de partie : on observe, on se place, on boit un coup avant de choisir sa cible (sauf si on se fait cogner)
  if (b.startT === undefined) b.startT = (sim?.time || 0) + CFG.observeTime * (0.6 + 0.8 * rng());
  if (sim && sim.time < b.startT && !(h.lastHitT && sim.time - h.lastHitT < 2)) {
    if (target) { const tp0 = target.parts.trunk.rb.translation(); inp.faceYaw = Math.atan2(tp0.x - me.x, tp0.z - me.z); }
    if (!b.idleGoal || b.t > 3) { b.idleGoal = { x: me.x + (rng() - 0.5) * 2.5, z: me.z + (rng() - 0.5) * 2.5 }; b.t = 0; }
    const ig = clampRoom(b.idleGoal, levelOf(me)); if (flat(me, ig) > 0.4) { const dx = ig.x - me.x, dz = ig.z - me.z, d = Math.hypot(dx, dz); inp.x = dx / d * 0.35; inp.z = dz / d * 0.35; }
    return;
  }
  const go = (p, k = 1) => { const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1; inp.x = dx / d * k; inp.z = dz / d * k; return d; };
  const facing = (p) => { const q = h.parts.trunk.rb.rotation(); const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const dx = p.x - me.x, dz = p.z - me.z; return Math.abs(Math.atan2(dx * fz - dz * fx, dx * fx + dz * fz)); };

  // --- Boire : un arbitrage. Besoin (énergie, vie, envie de cogner plus fort) contre risque (déjà trop ivre) ---
  if (sim && !held && !h.carry && b.mode !== 'drink' && b.mode !== 'fetch') {
    b.thirst ??= 0.6 + rng() * 0.8;      // tempérament : certains boivent plus volontiers
    const need = 0.75 * (1 - h.energy / CFG.energyMax) + 0.95 * (1 - h.hp / CFG.hpMax) + 0.3 * (1 - (h.drunkPower() - 1) / Math.max(0.01, CFG.drunkPowerK));
    const risk = 1.5 * Math.max(0, h.dk() - 0.55);
    const tgtD = target ? flat(me, target.parts.trunk.rb.translation()) : 9;
    const urge = (need - risk) * b.thirst - (tgtD < 1.8 ? 0.3 : 0);
    b.urge = urge;
    if (urge > 0.42 && rng() < dt * 1.2) {
      const ok = (o) => o.full && !o.heldBy && !o.broken && !o.removed && (!o.reservedBy || o.reservedBy === h || sim.time - (o.reservedT || 0) > 10);
      // de préférence un verre servi au comptoir ; sinon le plus proche
      let drink = nearest(sim, me, (o) => ok(o) && o.slot, 16) || nearest(sim, me, ok, 7);
      if (drink) { drink.reservedBy = h; drink.reservedT = sim.time; b.mode = 'fetch'; b.goal = drink; b.purpose = 'drink'; b.t = 0; }
    }
  }
  // --- Ramasser une bouteille pour la lancer : cible loin ---
  if (sim && !held && !h.carry && b.mode === 'approach' && target && flat(me, target.parts.trunk.rb.translation()) > 2.5 && rng() < dt * 0.6 * b.aggro) {
    // un projectile : bouteille/verre, ou parfois une chaise
    const chair = rng() < 0.35;
    const obj = chair ? nearest(sim, me, (o) => (o.kind === 'chaise' || o.kind === 'tabouret') && !o.heldBy && !o.broken, 3)
                      : nearest(sim, me, (o) => (o.kind === 'bouteille' || o.kind === 'verre' || (o.mass <= 2.5 && !o.isRail && !o.fixedBreak && !o.drag)) && !o.heldBy && !o.broken && !o.removed, 3.5);
    if (obj) { b.mode = 'fetch'; b.goal = obj; b.purpose = 'throw'; b.t = 0; }
  }

  if (b.mode === 'fetch') {
    const o = b.goal;
    if (!o || o.broken || o.removed || (o.heldBy && o.heldBy !== h) || b.t > (b.purpose === 'drink' ? 16 : 8)) { if (o && o.reservedBy === h) o.reservedBy = null; b.mode = "approach"; b.goal = null; return; }
    const p = o.rb.translation();
    const gl = p.y > FLOOR.h - 0.3 ? 1 : 0;
    if (onStairs(me) || levelOf(me) !== gl) { go(route(me, { x: p.x, z: p.z, level: gl }), 1); return; }
    const d = go(p, flat(me, p) > 0.9 ? 1 : 0.35);
    if (d < 0.8) { inp.grab = (Math.floor(b.t * 4) % 2) === 0; inp.grabTarget = o; }   // appuie sur E par à-coups jusqu'à attraper
    if (h.arms.some((a) => a.hold) || h.carry) { if (o.reservedBy === h) o.reservedBy = null; b.mode = b.purpose === "drink" && !h.carry ? "drink" : "carry"; b.t = 0; b.goal = null; }
    return;
  }
  if (b.mode === 'drink') {
    if (!held) { b.mode = 'approach'; return; }
    if (held.hold.obj.full && b.t < 6) { inp.drink = true; return; }
    inp.grab = true;   // vide (ou abandon) : on lâche le verre
    b.mode = 'cool'; b.t = 0; b.wait = 0.5;
    return;
  }
  if (!target) return;
  const tp = target.parts.trunk.rb.translation(), dist = flat(me, tp);
  // la cible est à un autre étage : on prend l'escalier (en courant si on a de l'énergie)
  // (avec un objet en main à bonne distance : on le lance d'en bas / d'en haut plutôt que de monter)
  const throwOk = (held || h.carry) && (b.mode === 'carry' || b.mode === 'throw') && dist > 1.8 && dist < 6;
  if (!sameFloor(me, tp) && Math.hypot(dist, tp.y - me.y) > 1.3 && !throwOk) {
    const w = route(me, { x: tp.x, z: tp.z, level: onStairs(tp) ? (tp.z > 2 ? 1 : 0) : levelOf(tp) });
    b.tgtT = Math.max(b.tgtT || 0, 1.5); go(w, onStairs(me) ? 0.85 : 1); inp.sprint = false; b.mode = b.mode === 'charge' ? 'approach' : b.mode;
    return;
  }
  // comme un joueur : le regard (la "caméra") suit la cible, avec un peu d'imprécision d'ivrogne
  b.aimErr = (b.aimErr || 0) + ((rng() - 0.5) * 0.6 - (b.aimErr || 0)) * Math.min(1, dt * 2);
  inp.aimYaw = Math.atan2(tp.x - me.x, tp.z - me.z) + b.aimErr * 0.5;

  if (b.mode === 'carry') {
    // porter une bouteille : se mettre à 2-4 m, viser, charger, lancer
    if (!held && !h.carry) { b.mode = 'approach'; return; }
    if (dist > 5) go(tp, 1);
    else if (dist < 1.6) go({ x: me.x - (tp.x - me.x), z: me.z - (tp.z - me.z) }, 0.4);
    else if (facing(tp) > 0.25) go(tp, 0.15);
    else { b.mode = 'throw'; b.t = 0; b.charge = 0.6 + rng() * 0.4; b.side = h.carry ? 'slapL' : (held.s > 0 ? 'slapL' : 'slapR'); }
    if (b.t > 10) { inp.grab = true; b.mode = 'approach'; }
    return;
  }
  if (b.mode === 'throw') {
    if (facing(tp) > 0.2) go(tp, 0.1);
    inp.attack = b.t < b.charge * 1.1;
    if (h.carry) { inp.aimYaw = Math.atan2(tp.x - me.x, tp.z - me.z); inp.aimPitch = Math.min(0.4, (dist - 4) * 0.05); }
    if (b.t > b.charge * 1.1 + 0.6) { b.mode = 'cool'; b.t = 0; b.wait = 0.8 + rng(); }
    return;
  }
  // --- Pousser un gros objet (table, fût, banquette...) sur la cible ---
  if (sim && !held && !h.carry && !h.drag && b.mode === 'approach' && target && rng() < dt * 0.25 * b.aggro) {
    const tp0 = target.parts.trunk.rb.translation(), dT = flat(me, tp0);
    if (dT > 1.6 && dT < 4.5) {
      const ty = Math.atan2(tp0.x - me.x, tp0.z - me.z);
      const obj = nearest(sim, me, (o) => o.drag && !o.heldBy && !o.broken && o.mass < 60 && (() => { const p = o.rb.translation(); let a = Math.atan2(p.x - me.x, p.z - me.z) - ty; a = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(a) < 0.7; })(), 1.6);
      if (obj) { b.mode = 'heave'; b.goal = obj; b.t = 0; }
    }
  }
  if (h.drag && b.mode !== 'heave') { inp.grab = !h._grabPrev; return; }   // traîne encore un objet par erreur : on le lâche
  if (b.mode === 'heave') {
    const o = b.goal; if (!o || o.removed || o.heldBy && o.heldBy !== h || b.t > 4) { b.mode = 'approach'; b.goal = null; return; }
    const op = o.rb.translation(); inp.aimYaw = Math.atan2(op.x - me.x, op.z - me.z);
    if (!h.drag) { if (flat(me, op) > 1.0) go(op, 0.6); else { inp.grab = b.t % 1 < 0.5; } return; }
    // agrippé : on vise la cible, on s'arc-boute un instant puis geste brusque
    inp.aimYaw = Math.atan2(tp.x - me.x, tp.z - me.z); inp.attack = true;
    if ((b.heaveT = (b.heaveT || 0) + dt) > 0.5) { inp.attack = false; inp.shove = { x: tp.x - op.x, z: tp.z - op.z, amp: 0.7 + 0.3 * rng(), speed: 0.6 + 0.4 * rng() }; b.heaveT = 0; b.mode = 'cool'; b.t = 0; b.wait = 0.8; b.goal = null; }
    return;
  }
  if (b.mode === 'approach') {
    if (dist > 2.5 && h.energy > 50 && rng() < 0.6) inp.sprint = true;
    // charge en sprint : poussée à deux mains en arrivant
    if (b.rush === undefined) b.rush = rng() < 0.3;
    if (b.rush && dist < 3.5 && dist > 1.2 && h.energy > 30) { inp.sprint = true; go(tp, 1); if (dist < 1.7) { inp.attack = true; b.rush = false; } return; }
    b.kickCD = (b.kickCD ?? 1) - dt;
    // jambes : collé à l'adversaire -> coup de genou ; à bonne distance -> coup de pied pour le repousser (de temps en temps)
    if (b.kickCD <= 0 && facing(tp) < 0.6 && h.energy > 25 && ((dist < 0.9 && rng() < 0.6) || (dist > 0.95 && dist < 1.2 && rng() < 0.22 * b.aggro))) { inp.kick = true; b.kickCD = 1.4 + rng() * 2.5; b.t = 0; b.mode = 'cool'; b.wait = 0.6 + rng(); return; }
    else if (b.kickCD <= 0) b.kickCD = 0.4 + rng() * 0.6;
    if (dist > 1.05) go(tp, 1);
    else if (facing(tp) < 0.5 && b.t > b.wait) { b.mode = 'charge'; b.t = 0; b.charge = 0.25 + rng() * 0.75 * b.aggro; b.strafe = (rng() - 0.5) * 2; b.rush = undefined; }
    else if (dist < 0.8) go({ x: me.x - (tp.x - me.x), z: me.z - (tp.z - me.z) }, 0.4);   // trop près : on recule pour avoir de l'allonge
    else go(tp, 0.3);
  } else if (b.mode === 'charge') {
    inp.attack = true;
    // pendant la préparation : petit pas de côté (le corps arme un poing) et on garde la bonne distance
    const sx = Math.cos(inp.aimYaw) * b.strafe * 0.4, sz = -Math.sin(inp.aimYaw) * b.strafe * 0.4;
    if (dist > 1.15) { go(tp, 0.6); inp.x += sx; inp.z += sz; } else if (dist < 0.85) { go({ x: me.x - (tp.x - me.x), z: me.z - (tp.z - me.z) }, 0.4); } else { inp.x = sx; inp.z = sz; }
    if (b.t > b.charge * 1.1) inp.attack = false;
    if (b.t > b.charge * 1.1) { b.mode = 'cool'; b.t = 0; b.wait = 0.8 + rng() * 2.2; }
  } else if (b.mode === 'cool') {
    if (b.t > b.wait) { b.mode = 'approach'; b.t = 0; }
  }
}

export function nearest(sim, p, pred, maxD) {
  let best = null, bd = maxD;
  const ml = p.y !== undefined ? levelOf(p) : 0;
  for (const o of sim.props) { if (!pred(o)) continue; const t = o.rb.translation(), ol = t.y > FLOOR.h - 0.3 ? 1 : 0;
    if (ol !== ml) continue;
    if (ol === 0 && (t.y > 1.9 || t.z > 6.25)) continue;   /* pas les étagères derrière le comptoir */
    if (ol === 1 && t.y > FLOOR.h + 1.3) continue;
    const d = flat(p, t); if (d < bd) { bd = d; best = o; } }
  return best;
}

// =====================================================================================
// Saloon vivant : combattants, spectateurs debout, clients attablés.
// Chaque PNJ ne fait que remplir h.input (comme un joueur) ; la physique est la même pour tous.
// =====================================================================================
const SHOUTS = {
  cheer: ['Vas-y !', 'Cogne-le !', 'Ouais !', 'Bagarre !', 'Encore !', 'Hé hé !', 'Allez !'],
  fear: ['Attention !', 'Ouh là !', 'Pas moi !', 'Au secours !', 'Hé, doucement !'],
  angry: ['Tu vas voir !', 'Ça va pas, non ?', 'Toi, viens là !'],
  sit: ['À la tienne !', 'Encore un verre…', 'Hé, regarde ça !', 'Ha ha !'],
};
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length) % arr.length];
export function shout(sim, h, kind, rng, p = 1) {
  if (!sim || rng() > p || (h._shoutT && sim.time - h._shoutT < 2.5)) return;
  h._shoutT = sim.time; sim.events.push({ type: 'shout', who: h.index, text: pick(SHOUTS[kind], rng), kind, t: sim.time });
}
const fighting = (o) => (o.role === 'fighter' || o.role === 'player') && !o.ko;

// Où est la bagarre la plus proche de moi ? (milieu entre un combattant et sa cible, ou le combattant lui-même)
function nearestFight(h, sim) {
  const me = h.parts.trunk.rb.translation(); let best = null, bd = 1e9;
  for (const o of sim.humans) {
    if (o === h || !fighting(o) || o.state === 'au sol' && o.stateTime > 3) continue;
    const t = o.parts.trunk.rb.translation(), tg = o.bot?.target;
    const c = tg && tg.parts ? (() => { const u = tg.parts.trunk.rb.translation(); return { x: (t.x + u.x) / 2, z: (t.z + u.z) / 2 }; })() : { x: t.x, z: t.z };
    const d = flat(me, c); if (d < bd) { bd = d; best = { x: c.x, z: c.z, dist: d, who: o }; }
  }
  return best;
}
// danger immédiat : un combattant (ou un objet lancé) tout près
function closestFighter(h, sim) {
  const me = h.parts.trunk.rb.translation(); let best = null, bd = 1e9;
  for (const o of sim.humans) { if (o === h || !fighting(o)) continue; const d = flat(me, o.parts.trunk.rb.translation()); if (d < bd) { bd = d; best = o; } }
  return best ? { h: best, dist: bd } : null;
}
// un coup / une poussée / un objet a frappé près de moi dans la dernière seconde ?
function recentAction(h, sim, R) {
  const me = h.parts.trunk.rb.translation();
  for (const e of sim.recentEvents || []) if (e.pos && sim.time - e.t < 1 && Math.hypot(e.pos.x - me.x, e.pos.z - me.z) < R) return e;
  return null;
}
const ROOMH = 7.0;
export const clampRoom = (p, level = 0) => level === 1 ? { x: Math.max(-5.9, Math.min(5.9, p.x)), z: Math.max(5.35, Math.min(7.0, p.z)) }
  : { x: Math.max(-ROOMH + 0.6, Math.min(ROOMH - 0.6, p.x)), z: Math.max(-ROOMH + 2.4, Math.min(ROOMH - 2.3, p.z)) };

export function npcThink(h, sim, dt, rng = Math.random, player = null) {
  // mort (K.O. définitif) : ce n'est plus un spectateur ni un combattant, il ne peut plus être « réveillé » par un coup
  if (h.ko && !h.isMusician && h.role !== 'barman') { h.dead = true; if (h.role !== 'player') h.role = 'dead'; Object.assign(h.input, { x: 0, z: 0, attack: false, grab: false, kick: false, jump: false, aimYaw: null, emote: null }); h.bot = null; return; }
  if (h.role === 'barman') return barmanThink(h, sim, dt, rng);
  if (h.isMusician) {
    // K.O. : il reste sonné un moment, puis se relève et retourne jouer (la musique ne s'arrête jamais pour de bon)
    if (h.ko) { h.koT = (h.koT || 0) + dt; if (h.koT > CFG.musicianKoTime) { h.ko = false; h.hp = CFG.hpMax * 0.6; h.koT = 0; h.stunT = 0; h.role = 'musician'; h.bot = { t: 0, act: 0, slide: 0.5, nod: 0, standPlay: true }; } return; }
    // il a riposté : au bout de quelques secondes (ou si l'autre est à terre), il reprend son banjo
    if (h.role !== 'musician' && (sim.time - (h.lastHitT || -99) > CFG.musicianFightTime || !h.bot?.target || h.bot.target.ko || h.bot.target.state === 'au sol')) { h.role = 'musician'; h.bot = { t: 0, act: 0, slide: 0.5, nod: 0, standPlay: true }; }
    if (h.role === 'musician') return musicianThink(h, sim, dt, rng);
  }
  if (h.role === 'fighter') {
    // le barman qui s'est battu retourne derrière son comptoir quand on le laisse tranquille
    if (h.bot?.prevRole === 'barman' && sim.time - (h.lastHitT || -99) > 15) { h.role = 'barman'; h.bot = null; return barmanThink(h, sim, dt, rng); }
    return botThink(h, player, dt, rng, sim);
  }
  if (h.role === 'seated') return seatedThink(h, sim, dt, rng);
  return spectatorThink(h, sim, dt, rng);
}

// ---------- Barman : prend un verre, attrape une bouteille, verse, pose le verre ; ramasse les verres sales, les essuie, les range ----------
const BAR_Z = 6.75;
const BOTTLES = [0x6b4a1e, 0x2e6b2e, 0x8a8a2a, 0x7a2a2a, 0x2a4a7a];
// poses de bras (repère du buste : x = côté, y = haut, z = devant)
const P_SHELF = (sd, hgt) => ({ dir: { x: sd * 0.15, y: hgt, z: 0.95 }, el: 0.35, g: 2.5 });          // vers les étagères (il est tourné vers le mur)
const P_COUNTER = (sd) => ({ dir: { x: sd * 0.15, y: -0.32, z: 0.9 }, el: 0.35, g: 2.5 });              // vers le comptoir
// (gestes ralentis et amplifiés pour qu'on les lise de loin)
const BT = 1.6;
const P_HOLD = (sd) => ({ dir: { x: sd * 0.25, y: -0.15, z: 0.8 }, el: 1.5, g: 2.4 });                     // un objet tenu devant soi
function barmanThink(h, sim, dt, rng) {
  const b = h.bot || (h.bot = { t: 0, act: null, at: 0, emoT: 0, hand: { L: null, R: null } });
  b.t += dt; b.at += dt; b.emoT -= dt;
  const inp = h.input; inp.x = inp.z = 0; inp.attack = false; inp.grab = false; inp.drink = false; inp.sprint = false; inp.aimYaw = null; inp.emote = null; inp.faceYaw = null; inp.armPose = null;
  h.barAnim = { act: b.act, t: b.at, hand: b.hand, bottle: b.bottle, slot: b.slot ? { x: b.slot.x, y: b.slot.y, z: b.slot.z } : null };
  if (h.state !== 'debout' || h.ko) { b.hand = { L: null, R: null }; b.act = null; return; }
  const me = h.parts.trunk.rb.translation();
  // on l'agresse (directement ou non) : il pose tout et riposte
  if (h.lastHitBy && !h.lastHitBy.ko && sim.time - (h.lastHitT || -9) < 0.4) { h.barAnim = null; h.role = 'fighter'; h.bot = { mode: 'approach', t: 0, wait: 0.2, aggro: 0.9, target: h.lastHitBy, tgtT: 8, prevRole: 'barman', startT: 0 }; shout(sim, h, 'angry', rng); return; }
  const go = (p, k = 1) => { const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1; inp.x = dx / d * k; inp.z = dz / d * k; return d; };
  const goX = (x) => go({ x, z: BAR_Z }, Math.min(0.9, Math.abs(x - me.x) * 1.4 + 0.15));
  // revenir derrière le comptoir s'il en est sorti
  const behind = me.z > 6.3 && me.x > -4.6 && me.x < 2.7;
  if (!behind) { b.act = null; b.hand = { L: null, R: null }; const entry = { x: 3.4, z: 6.8 }; if (me.x > 2.6 && me.z > 5.7) go({ x: 2.2, z: BAR_Z }, 0.8); else if (me.z < 5.7 || me.x > 3.0) go(entry, 1); else go({ x: Math.min(2.2, me.x), z: BAR_Z }, 0.8); return; }
  const set = (act) => { b.act = act; b.at = 0; };
  const R = -1, L = 1;    // côtés : bras droit (s = -1), gauche (s = +1)
  // ---- choix de la prochaine tâche ----
  if (!b.act) {
    let best = null, bd = 1e9; for (const sl of sim.barSlots || []) if (sim.slotNeeds(sl)) { const g = sl.glass; const dirty = g && !g.removed && !g.broken && !g.heldBy && !g.full; const d = Math.abs(sl.x - me.x) + (dirty ? 0 : 0.5); if (d < bd) { bd = d; best = sl; } }
    // verre sale posé sur le comptoir (vide, pas à sa place) : il le ramasse
    const dirty = sim.props.find((o) => o.kind === 'verre' && !o.full && !o.heldBy && !o.broken && !o.removed && !o.slot && (() => { const t = o.rb.translation(); return t.z > 5.35 && t.z < 6.35 && t.y > 0.95 && t.y < 1.3 && t.x > -4.7 && t.x < 2.8; })());
    if (best) { b.slot = best; const g = best.glass; b.reuse = g && !g.removed && !g.broken && !g.heldBy && !g.full; set(b.reuse ? 'gotoDirtySlot' : 'gotoShelf'); }
    else if (dirty) { b.dirty = dirty; set('gotoDirty'); }
    else { const r = rng(); b.idleX = -3.8 + rng() * 6; set(r < 0.3 ? 'wipe' : r < 0.55 ? 'polish' : r < 0.75 ? 'arrange' : r < 0.9 ? 'look' : 'lean'); b.idleT = 2.5 + rng() * 3.5; }
  }
  const A = b.act, T = b.at;
  switch (A) {
    // --- service ---
    case 'gotoShelf': if (goX(b.slot.x) < 0.25) set('takeGlass'); break;
    case 'takeGlass': inp.faceYaw = 0; inp.armPose = { R: P_SHELF(R, 0.25 + 0.1 * Math.sin(b.slot.x)) }; if (T > 0.55 * BT) { b.hand.R = 'glass'; set('takeBottle'); b.bottle = BOTTLES[Math.floor(rng() * BOTTLES.length)]; } break;
    case 'takeBottle': inp.faceYaw = 0; inp.armPose = { R: P_HOLD(R), L: P_SHELF(L, 0.05 + rng() * 0.02 + 0.35 * ((b.slot.i % 3) / 2)) }; if (T > 0.5 * BT) { b.hand.L = 'bottle'; set('pour'); } break;
    case 'pour': {
      // verre tenu bas devant lui, bouteille penchée au-dessus : le liquide coule
      inp.faceYaw = Math.PI; inp.armPose = { R: { dir: { x: -0.05, y: -0.3, z: 0.9 }, el: 1.4, g: 2.5 }, L: { dir: { x: 0.05, y: 0.25 + 0.08 * Math.sin(T * 5), z: 0.95 }, el: 1.0 + 0.5 * Math.min(1, T * 1.5), g: 2.5 } };
      if (T > CFG.pourTime * BT + rng() * 0.3) set('putBottle'); break; }
    case 'putBottle': inp.faceYaw = 0; inp.armPose = { R: P_HOLD(R), L: P_SHELF(L, 0.2) }; if (T > 0.45 * BT) { b.hand.L = null; set('place'); } break;
    case 'place': inp.faceYaw = Math.PI; inp.armPose = { R: P_COUNTER(R) }; if (T > 0.45 * BT) { b.hand.R = null; sim.serveSlot(b.slot); b.slot = null; set(null); } break;
    // --- verre sale à sa place : il le prend, le remplit sur place ---
    case 'gotoDirtySlot': if (goX(b.slot.x) < 0.25) set('pickSlot'); break;
    case 'pickSlot': inp.faceYaw = Math.PI; inp.armPose = { R: P_COUNTER(R) }; if (T > 0.45 * BT) { const g = b.slot.glass; if (g && !g.heldBy && !g.removed) { sim.removeProp(g); b.slot.glass = null; } b.hand.R = 'glass'; set('wash'); } break;
    case 'wash': inp.faceYaw = Math.PI; b.hand.L = 'cloth'; inp.armPose = { R: P_HOLD(R), L: { dir: { x: -0.15 + 0.22 * Math.cos(T * 7), y: -0.2 + 0.14 * Math.sin(T * 7), z: 0.85 }, el: 1.5, g: 2.5 } }; if (T > 1.0 * BT + rng() * 0.2) { b.hand.L = null; set('takeBottle'); b.bottle = BOTTLES[Math.floor(rng() * BOTTLES.length)]; } break;
    // --- verre sale qui traîne sur le comptoir ---
    case 'gotoDirty': { if (!b.dirty || b.dirty.removed || b.dirty.heldBy) { set(null); break; } if (goX(b.dirty.rb.translation().x) < 0.3) set('pickDirty'); break; }
    case 'pickDirty': inp.faceYaw = Math.PI; inp.armPose = { R: P_COUNTER(R) }; if (T > 0.45 * BT) { if (b.dirty && !b.dirty.removed && !b.dirty.heldBy) sim.removeProp(b.dirty); b.dirty = null; b.hand.R = 'glass'; set('polishDirty'); } break;
    case 'polishDirty': b.hand.L = 'cloth'; inp.faceYaw = Math.PI; inp.armPose = { R: P_HOLD(R), L: { dir: { x: -0.15 + 0.22 * Math.cos(T * 6), y: -0.2 + 0.14 * Math.sin(T * 6), z: 0.85 }, el: 1.5, g: 2.5 } }; if (T > 1.6 * BT) set('shelve'); break;
    case 'shelve': b.hand.L = null; inp.faceYaw = 0; inp.armPose = { R: P_SHELF(R, 0.55) }; if (T > 0.5 * BT) { b.hand.R = null; set(null); } break;
    // --- pas de client : il s'occupe ---
    default: {
      if (goX(b.idleX) > 0.3 && A !== 'look') break;
      if (A === 'wipe') { b.hand.R = 'cloth'; inp.faceYaw = Math.PI; inp.armPose = { R: { dir: { x: -0.25 + 0.45 * Math.sin(T * 2.4), y: -0.42, z: 0.8 + 0.12 * Math.cos(T * 4.8) }, el: 0.5, g: 2.2 } }; }   // (grands cercles sur le zinc)
      else if (A === 'polish') { b.hand.R = 'glass'; b.hand.L = 'cloth'; inp.faceYaw = Math.PI; inp.armPose = { R: { dir: { x: -0.1, y: 0.05 + 0.1 * Math.sin(T * 0.8), z: 0.85 }, el: 1.4, g: 2.4 }, L: { dir: { x: -0.1 + 0.22 * Math.cos(T * 6), y: 0.0 + 0.14 * Math.sin(T * 6), z: 0.85 }, el: 1.5, g: 2.5 } }; }   // (le verre levé à la lumière)
      else if (A === 'arrange') { inp.faceYaw = 0; inp.armPose = { R: P_SHELF(R, 0.1 + 0.3 * (0.5 + 0.5 * Math.sin(T * 1.3))), L: T % 2 < 1 ? P_SHELF(L, 0.3) : null }; }
      else if (A === 'look') { const f = nearestFight(h, sim); inp.faceYaw = f ? Math.atan2(f.x - me.x, f.z - me.z) : Math.PI; if (f && recentAction(h, sim, 9)) inp.emote = rng() < 0.5 ? 'point' : 'cover'; }
      else { inp.faceYaw = Math.PI; inp.armPose = { R: P_COUNTER(R), L: P_COUNTER(L) }; }
      if (T > b.idleT) { if (b.hand.R === 'cloth' || b.hand.R === 'glass') b.hand.R = null; b.hand.L = null; set(null); }
      // un client attend : il interrompt ce qu'il fait
      if (T > 0.6 * BT && (sim.barSlots || []).some((sl) => sim.slotNeeds(sl))) { b.hand = { L: null, R: null }; set(null); }
    }
  }
  h.barAnim = { act: b.act, t: b.at, hand: b.hand, bottle: b.bottle };
}

// ---------- Les deux joueurs de banjo ----------
// La musique est la source : le morceau a été analysé (attaques de chaque note, niveau de jeu et hauteur, pour chaque
// musicien, et intensité générale). La main droite frappe les cordes à chaque note entendue, la main gauche glisse le long
// du manche selon la hauteur, la tête marque les temps forts ; quand le morceau monte, ils s'animent puis se lèvent.
// Position du banjo dans le repère du buste (x > 0 = sa gauche, y = haut, z = devant) : la caisse devant le ventre, au-dessus
// des cuisses, le manche part vers la gauche, en haut et en avant ; la peau regarde devant et un peu vers le haut.
export const BANJO_POSE = { body: { x: -0.1, y: -0.12, z: 0.3 }, neck: { x: 0.8, y: 0.4, z: 0.42 }, face: { x: -0.15, y: 0.3, z: 0.94 }, r: 0.15, standDy: 0 };
const B36 = (str, i) => { const c = str.charCodeAt(Math.max(0, Math.min(str.length - 1, i))); return (c <= 57 ? c - 48 : c - 87) / 35; };
const vn = (v) => { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; };
export function banjoFrame() {
  const X = vn(BANJO_POSE.neck), f = BANJO_POSE.face, d = f.x * X.x + f.y * X.y + f.z * X.z, Z = vn({ x: f.x - d * X.x, y: f.y - d * X.y, z: f.z - d * X.z });
  return { X, Z, Y: { x: Z.y * X.z - Z.z * X.y, y: Z.z * X.x - Z.x * X.z, z: Z.x * X.y - Z.y * X.x }, O: BANJO_POSE.body, standDy: BANJO_POSE.standDy };
}
const BF = banjoFrame();
export function banjoAt(t, k) {
  const L = BANJO.dur, tt = ((t % L) + L) % L;
  const on = k ? BANJO.oB : BANJO.oA, act = k ? BANJO.B : BANJO.A, pit = k ? BANJO.pB : BANJO.pA;
  // coup de main droite : somme des notes récentes (la main part sur l'attaque puis revient)
  const fo = tt * BANJO.fpsOn, io = Math.floor(fo); let stroke = 0, last = 9;
  for (let j = 0; j < 14; j++) { const v = B36(on, io - j); if (v > 0) { const age = (fo - (io - j)) / BANJO.fpsOn; stroke = Math.max(stroke, v * Math.exp(-age / 0.07)); last = Math.min(last, age); } }
  const f = tt * BANJO.fps, i = Math.floor(f), u = f - i, g = (s) => B36(s, i) * (1 - u) + B36(s, i + 1) * u;
  const fi = tt * BANJO.fpsI, ii = Math.floor(fi), ui = fi - ii, I = B36(BANJO.I, ii) * (1 - ui) + B36(BANJO.I, ii + 1) * ui;
  return { t: tt, stroke, last, act: g(act), pitch: g(pit), I };
}
// point du banjo (repère du buste) à une distance s le long du manche, décalé de dy en travers et dz au-dessus de la peau
const onBanjo = (s, dy, dz, st = false) => ({ x: BF.O.x + BF.X.x * s + BF.Y.x * dy + BF.Z.x * dz, y: BF.O.y + (st ? BANJO_POSE.standDy : 0) + BF.X.y * s + BF.Y.y * dy + BF.Z.y * dz, z: BF.O.z + BF.X.z * s + BF.Y.z * dy + BF.Z.z * dz });
function musicianThink(h, sim, dt, rng) {
  const b = h.bot || (h.bot = { t: 0, act: 0, slide: 0.5, nod: 0, standPlay: false });
  b.t += dt;
  const inp = h.input; inp.x = inp.z = 0; inp.attack = false; inp.standUp = false; inp.aimYaw = null; inp.emote = null; inp.armPose = null; inp.lookAt = null; inp.faceYaw = null; inp.upright = 0;
  h.banjo = null;
  const me = h.parts.trunk.rb.translation(), close = closestFighter(h, sim), k = h.musicianIndex || 0, st = h.bench;
  // touché : il pose son banjo et riposte (ou fuit s'il n'y a plus personne à frapper)
  if (h.lastHitT && sim.time - h.lastHitT < 0.4 && h.lastHitBy && !h.lastHitBy.ko) {
    if (h.seat) { inp.standUp = true; return; }
    h.role = 'fighter'; h.bot = { mode: 'approach', t: 0, wait: 0.3, aggro: 0.7, target: h.lastHitBy, tgtT: 6, startT: 0, prevRole: 'musician' }; shout(sim, h, 'angry', rng); return;
  }
  if (h.state !== 'debout' && !h.seat) return;   // (tombé : il se relève d'abord)
  const mu = sim.musicPaused ? { stroke: 0, act: 0, I: 0.3, pitch: 0.5, t: 0, last: 9 } : banjoAt(sim.musicT ?? sim.time, k);
  // le morceau monte : il se lève pour jouer (et se rassoit quand ça redescend) ; une bagarre arrive sur lui : il se lève aussi
  const wantStand = mu.I > 0.7 || (close && close.dist < 1.3), wantSit = mu.I < 0.45 && !(close && close.dist < 2);
  if (h.seat && wantStand && b.t > 2) { b.standPlay = true; b.t = 0; inp.standUp = true; return; }
  if (!h.seat) {
    // pas assis (levé pour jouer, bousculé, relevé après une chute) : il revient à son poste, quoi qu'il arrive
    const home = st && !st.removed ? st.home : (h.postHome ||= { x: me.x, y: me.y, z: me.z });
    const yaw = st ? st.seatYaw : h.heading, f = { x: Math.sin(yaw), z: Math.cos(yaw) }, spot = { x: home.x + f.x * 0.45, z: home.z + f.z * 0.45 };
    const dx = spot.x - me.x, dz = spot.z - me.z, d = Math.hypot(dx, dz);
    if (d > 1.2) {
      // loin de la scène : il y retourne (son banjo à la main, il ne joue pas en route)
      const lv = levelOf(me); const w = lv === 1 || onStairs(me) ? route(me, { x: spot.x, z: spot.z, level: 0 }) : spot;
      const wx = w.x - me.x, wz = w.z - me.z, wl = Math.hypot(wx, wz) || 1; inp.x = wx / wl * 0.9; inp.z = wz / wl * 0.9; b.standPlay = true; b.t = 0; return;
    }
    // tombé de la scène : il remonte par une des marches (pas d'escalade de 40 cm)
    if (home.y > 0.2 && me.y < home.y + 0.75 && d > 0.3) { const g = stageRoute(me, spot, b); const gx = g.x - me.x, gz = g.z - me.z, gl = Math.hypot(gx, gz) || 1; inp.x = gx / gl * 0.7; inp.z = gz / gl * 0.7; b.t = 0; return; }
    if (d > 0.25) { inp.x = dx / d * Math.min(0.6, d + 0.15); inp.z = dz / d * Math.min(0.6, d + 0.15); }
    inp.faceYaw = yaw;
    // à son poste et le morceau est calme : son tabouret est remis d'aplomb à sa place, il se rassoit
    if (st && !st.removed && !st.broken && wantSit && b.t > 4 && d < 0.35 && !st.occupant) {
      const sp = st.rb.translation(), q = st.rb.rotation();
      if (Math.hypot(sp.x - home.x, sp.z - home.z) > 0.15 || 1 - 2 * (q.x * q.x + q.z * q.z) < 0.95) { st.rb.setTranslation(st.home, true); st.rb.setRotation(st.homeQ, true); st.rb.setLinvel({ x: 0, y: 0, z: 0 }, true); st.rb.setAngvel({ x: 0, y: 0, z: 0 }, true); }
      else { h.sitOn(st, sim.world, sim.R); b.t = 0; return; }
    }
    b.standPlay = true;
  }
  b.act += (mu.act - b.act) * Math.min(1, dt * 10);
  if (!h.seat) inp.upright = 1;   // (debout : il se tient droit, fier, pour jouer)
  const E = 0.35 + 0.65 * mu.I;   // engagement : amplitude des gestes
  b.slide += ((1 - mu.pitch) - b.slide) * Math.min(1, dt * 8);
  // poses de bras mesurées dans la simulation (voir test/armfk2.mjs) : la main gauche glisse le long du manche
  // (du haut du manche, près de la caisse, jusqu'au bout), la main droite frappe les cordes à chaque note entendue
  const sl = M.clamp(b.slide, 0, 1), lerp3 = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  const idle = b.act < 0.06, hit = idle ? 0 : Math.min(1, mu.stroke * (0.6 + 0.6 * E));
  inp.armPose = {
    L: { dir: lerp3({ x: 0.57, y: 0, z: 0.82 }, { x: 0.66, y: 0.4, z: 0.62 }, sl), el: 2.2 - 0.6 * sl - 0.05 * mu.stroke, g: 2.8 },
    R: { dir: h.seat ? { x: -0.5 + 0.04 * Math.sin(b.t * 1.7), y: -0.3, z: 0.81 } : { x: -0.45 + 0.04 * Math.sin(b.t * 1.7), y: -0.6, z: 0.66 }, el: (h.seat ? 2.2 : 2.1) - 0.35 * hit, g: 3.2 },
  };
  // tête : hoche sur les attaques fortes, plus fort quand le morceau monte ; regarde son partenaire quand c'est à lui de jouer
  b.nod = Math.max(b.nod * Math.exp(-dt * 7), mu.stroke * E);
  const other = sim.humans.find((o) => o !== h && o.isMusician && o.role === 'musician');
  const yaw = h.seat ? h.seat.yaw : st ? st.seatYaw : h.heading;
  const tgt = other && b.act < 0.1 ? other.parts.head.rb.translation() : { x: me.x + Math.sin(yaw) * 3, y: me.y - 0.6 * b.nod, z: me.z + Math.cos(yaw) * 3 };
  inp.lookAt = { x: tgt.x, y: tgt.y, z: tgt.z };
  inp.emote = b.nod > 0.35 ? 'chat' : null;
  h.banjo = { act: b.act, stroke: mu.stroke, I: mu.I, playing: true, standing: !h.seat };
}

// ---------- Clients attablés : boivent, discutent, regardent la bagarre, se lèvent et fuient si elle arrive sur eux ----------
function seatedThink(h, sim, dt, rng) {
  const b = h.bot || (h.bot = { t: 0, emoT: 0, emo: 'drink', nervous: 0.5 + rng() * 0.5 });
  b.t += dt; b.emoT -= dt;
  const inp = h.input; inp.x = inp.z = 0; inp.attack = false; inp.standUp = false; inp.aimYaw = null;
  if (!h.seat) {
    if (h.indT === h.lastHitT && b.indSeen !== h.lastHitT) { b.indSeen = h.lastHitT; b.mad = rng() < 0.45; }
    if (!h.ko && !sim.noConvert && h.lastHitBy && !h.lastHitBy.ko && sim.time - (h.lastHitT || -9) < 2 && (h.indT !== h.lastHitT || b.mad)) { h.role = 'fighter'; h.contestant = !sim.series; h.name ||= 'Un client'; h.bot = { mode: 'approach', t: 0, wait: 0.3, aggro: 0.7 + rng() * 0.3, target: h.lastHitBy, tgtT: 6, startT: 0 }; shout(sim, h, 'angry', rng); return; }
    h.role = 'spectator'; h.bot = { t: 0, mode: 'flee', fleeT: 2 + rng() * 2 }; return; }
  h.homeChair = h.seat.chair;
  const me = h.parts.trunk.rb.translation();
  const fight = nearestFight(h, sim), close = closestFighter(h, sim);
  const tbl = h.seat.chair.tableObj && !h.seat.chair.tableObj.removed ? h.seat.chair.tableObj : null;
  // la bagarre arrive sur nous, ou on a été touché, ou la table a été poussée : on se lève et on s'écarte
  const tableMoved = (!tbl && h.seat.chair.tableObj) || tbl && Math.hypot(tbl.rb.translation().x - (tbl._t0x ??= tbl.rb.translation().x), tbl.rb.translation().z - (tbl._t0z ??= tbl.rb.translation().z)) > 0.6;
  if ((close && close.dist < 0.55 + 0.45 * b.nervous) || (h.lastHitT && sim.time - h.lastHitT < 0.3) || tableMoved) {
    shout(sim, h, h.lastHitBy ? 'angry' : 'fear', rng, 0.8);
    inp.standUp = true; return;
  }
  const act = recentAction(h, sim, 5);
  if (act && b.emoT < 1) { b.emo = rng() < 0.65 ? 'cheer' : rng() < 0.5 ? 'point' : 'cover'; b.emoT = 1.2 + rng(); if (b.emo === 'cheer') shout(sim, h, 'cheer', rng, 0.35); }
  else if (b.emoT <= 0) {
    // vie à table : boire, discuter, jouer aux cartes (tables de poker), regarder la salle, ajuster son chapeau, trinquer, s'accouder
    const poker = h.seat.chair.table === 1 || h.seat.chair.table === 4, r = rng();
    b.emo = fight && fight.dist < 7 && rng() < 0.5 ? null
      : poker && r < 0.4 ? 'cards' : r < 0.6 ? 'drink' : r < 0.8 ? 'chat' : r < 0.87 ? 'look' : r < 0.91 ? 'hat' : r < 0.95 ? 'toast' : 'lean';
    b.emoT = 2 + rng() * 4; b.lookP = { x: me.x + (rng() - 0.5) * 10, z: me.z + (rng() - 0.5) * 10 };
    if (b.emo === 'drink' && rng() < 0.15) shout(sim, h, 'sit', rng, 0.5);
    if (b.emo === 'toast') shout(sim, h, 'cheer', rng, 0.3);
  }
  inp.armPose = null;
  const T = b.t;
  if (b.emo === 'cards') { inp.armPose = { L: { dir: { x: 0.15, y: -0.55, z: 0.8 }, el: 1.3, g: 2 }, R: { dir: { x: -0.18 + 0.05 * Math.sin(T * 2.3), y: -0.5 + (Math.sin(T * 1.1) > 0.85 ? 0.12 : 0), z: 0.82 }, el: 1.1, g: 2 } }; inp.emote = null; }
  else if (b.emo === 'hat') { inp.armPose = { R: { dir: { x: -0.1, y: 0.9, z: 0.3 }, el: 2.0, g: 2.2 } }; inp.emote = null; }
  else if (b.emo === 'toast') { inp.armPose = { R: { dir: { x: -0.1, y: 0.75, z: 0.6 }, el: 0.4, g: 2.2 } }; inp.emote = null; }
  else if (b.emo === 'lean') { inp.armPose = { L: { dir: { x: 0.1, y: -0.45, z: 0.85 }, el: 1.9, g: 1.6 }, R: { dir: { x: -0.1, y: -0.45, z: 0.85 }, el: 1.9, g: 1.6 } }; inp.emote = null; }
  else inp.emote = b.emo === 'look' ? null : b.emo;
  // regarde : la bagarre si elle est proche, sinon son voisin de table / le centre de la table
  if (fight && fight.dist < 8 && (b.emo === null || b.emo === 'cheer' || b.emo === 'point' || b.emo === 'cover')) inp.lookAt = { x: fight.x, z: fight.z };
  else if (b.emo === 'look' && b.lookP) inp.lookAt = b.lookP;
  else if (tbl) { const tp = tbl.rb.translation(); inp.lookAt = b.emo === 'chat' ? { x: tp.x + Math.sin(b.t * 0.3 + h.index) * 0.8, z: tp.z + Math.cos(b.t * 0.3 + h.index) * 0.8 } : { x: tp.x, z: tp.z }; }
}

// ---------- Spectateurs debout : flânent, regardent la bagarre en cercle, encouragent, reculent, fuient ou s'en mêlent ----------
function spectatorThink(h, sim, dt, rng) {
  const b = h.bot || (h.bot = { t: 0, mode: 'mingle' });
  b.t += dt; b.emoT = (b.emoT || 0) - dt;
  if (b.brave === undefined) { b.brave = rng(); b.ring = 2.4 + rng() * 1.4; b.angle = rng() * Math.PI * 2; }
  const inp = h.input; inp.x = inp.z = 0; inp.attack = false; inp.sprint = false; inp.aimYaw = null; inp.faceYaw = null; inp.grab = false; inp.lookAt = null;
  if (h.state !== 'debout' || h.ko) { inp.emote = null; return; }
  const me = h.parts.trunk.rb.translation();
  const go = (p, k = 1) => { const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz) || 1; inp.x = dx / d * k; inp.z = dz / d * k; return d; };
  const face = (p) => { inp.faceYaw = Math.atan2(p.x - me.x, p.z - me.z); };
  if (b.floor === undefined) b.floor = h.floor || 0;
  const fight = nearestFight(h, sim), close = closestFighter(h, sim);
  // spectateur du balcon : il regarde d'en haut, accoudé à la rambarde (s'il tombe, il devient spectateur d'en bas)
  const myL = onStairs(me) ? -1 : levelOf(me);
  if (b.floor === 1 && myL === 0) b.floor = 0;
  if (b.floor === 1 && myL === -1) { go(route(me, { x: 0, z: 6, level: 1 }), 0.8); return; }
  const lv = b.floor === 1 ? 1 : 0;
  // touché : on s'en mêle (les plus téméraires) ou on fuit
  // (touché directement ou percuté par un corps / un objet projeté ; on réagit même après s'être relevé)
  if (h.lastHitT && sim.time - h.lastHitT < 6 && b.hitSeen !== h.lastHitT) { b.hitSeen = h.lastHitT;
    // percuté par ricochet : un sur deux s'énerve, les autres fuient
    if (!h.ko && !sim.noConvert && h.lastHitBy && !h.lastHitBy.ko && (h.indT !== h.lastHitT || rng() < 0.5)) { b.prevRole = h.role; h.role = 'fighter'; h.contestant = !sim.series; h.name ||= 'Un client'; h.bot = { mode: 'approach', t: 0, wait: 0.3, aggro: 0.7 + rng() * 0.3, target: h.lastHitBy, tgtT: 6, startT: 0 }; shout(sim, h, 'angry', rng); inp.emote = null; return; }
    b.mode = 'flee'; b.fleeT = 1.5 + rng() * 2; shout(sim, h, 'fear', rng);
  }
  if (b.mode === 'flee') {
    b.fleeT -= dt; const from = close ? close.h.parts.trunk.rb.translation() : fight || me;
    const away = clampRoom({ x: me.x + (me.x - from.x) * 3, z: me.z + (me.z - from.z) * 3 }, lv);
    go(away, 1); inp.sprint = b.fleeT > 0.8; inp.emote = 'cover';
    if (b.fleeT <= 0) b.mode = 'mingle';
    return;
  }
  // un combattant arrive sur nous : on recule en se protégeant
  if (close && close.dist < 1.5) { const p = close.h.parts.trunk.rb.translation(); go({ x: me.x + (me.x - p.x), z: me.z + (me.z - p.z) }, 0.8); face(p); inp.emote = 'cover'; if (close.dist < 1.0) shout(sim, h, 'fear', rng, 0.3); return; }
  b.calm = (b.calm || 0) + dt; if (close && close.dist < 2.5) b.calm = 0;
  // calme autour de soi : un client qui s'était levé retourne à sa chaise (si elle est debout et libre)
  const ch = h.homeChair;
  if (ch && ch.removed) h.homeChair = null;
  if (ch && !ch.removed && b.calm > 5 && !ch.occupant && !ch.heldBy) {
    const cq = ch.rb.rotation(), up = 1 - 2 * (cq.x * cq.x + cq.z * cq.z);
    if (up > 0.9) {
      const cp = ch.rb.translation(), f = { x: Math.sin(ch.seatYaw), z: Math.cos(ch.seatYaw) }, front = { x: cp.x + f.x * 0.55, z: cp.z + f.z * 0.55 };
      if (go(front, 0.5) < 0.35) { inp.x = inp.z = 0; h.sitOn(ch, sim.world, sim.R); h.role = h.isMusician ? 'musician' : 'seated'; h.bot = null; inp.emote = null; }
      else inp.emote = null;
      return;
    }
  }
  if (lv === 1 && fight && fight.dist < 13) {
    // au balcon : on se met à la rambarde, au-dessus de la bagarre, et on encourage
    b.mode = 'watch';
    if (b.railX === undefined) b.railX = (rng() - 0.5) * 2.4;
    const spot = clampRoom({ x: fight.x + b.railX, z: 5.4 }, 1), d = flat(me, spot);
    if (d > 0.35) go(spot, Math.min(0.6, d * 0.6));
    face({ x: fight.x, z: fight.z });
    const act = recentAction(h, sim, 9);
    if (act && b.emoT < 0.6) { inp.emote = rng() < 0.75 ? 'cheer' : 'point'; b.emoT = 1.3 + rng(); shout(sim, h, 'cheer', rng, 0.45); }
    else if (b.emoT <= 0) { inp.emote = rng() < 0.5 ? 'cheer' : rng() < 0.5 ? 'point' : null; b.emoT = 1 + rng() * 2; }
    return;
  }
  if (lv === 0 && fight && fight.dist < 8) {
    // cercle autour de la bagarre : chacun garde sa place (son angle), à bonne distance
    b.mode = 'watch';
    b.angle += (rng() - 0.5) * dt * 0.4;
    const cur = Math.atan2(me.x - fight.x, me.z - fight.z); b.angle += Math.atan2(Math.sin(cur - b.angle), Math.cos(cur - b.angle)) * Math.min(1, dt * 0.8);
    const spot = clampRoom({ x: fight.x + Math.sin(b.angle) * b.ring, z: fight.z + Math.cos(b.angle) * b.ring });
    const d = flat(me, spot); if (d > 0.4) go(spot, Math.min(0.55, d * 0.5));
    face(fight);
    const act = recentAction(h, sim, 6);
    if (act && b.emoT < 0.6) { inp.emote = rng() < 0.7 ? 'cheer' : 'point'; b.emoT = 1.3 + rng(); shout(sim, h, 'cheer', rng, 0.4); }
    else if (b.emoT <= 0) { inp.emote = rng() < 0.4 ? 'cheer' : rng() < 0.5 ? 'point' : null; b.emoT = 1 + rng() * 2; }
    return;
  }
  b.mode = 'mingle';
  if (!b.goal || b.t > b.goalT) {
    const spots = lv === 1 ? [{ x: -5 + rng() * 4, z: 5.5 + rng() }, { x: 1 + rng() * 2, z: 5.6 }, { x: 5 + rng(), z: 5.8 + rng() * 0.6 }]
      : [{ x: -3 + rng() * 5, z: 4.6 }, { x: -2.5 + rng() * 2, z: 2.8 + rng() }, { x: 1 + rng() * 2, z: 2.6 + rng() }, { x: -3.3 + rng(), z: -4.6 }, { x: 5.2 + rng(), z: -1 + rng() * 2 }];
    b.goal = spots[Math.floor(rng() * spots.length) % spots.length]; b.t = 0; b.goalT = 6 + rng() * 8;
  }
  const d = flat(me, b.goal);
  if (d > 0.5) { go(b.goal, 0.45); inp.emote = null; }
  else {
    // à l'arrêt : on se tourne vers le voisin le plus proche et on discute / on boit
    let nb = null, nd = 3; for (const o of sim.humans) { if (o === h) continue; const dd = flat(me, o.parts.trunk.rb.translation()); if (dd < nd) { nd = dd; nb = o; } }
    if (nb) face(nb.parts.trunk.rb.translation());
    if (b.emoT <= 0) { inp.emote = nb ? (rng() < 0.65 ? 'chat' : 'drink') : 'drink'; b.emoT = 2 + rng() * 3; }
  }
}

// Remplit le saloon : 3 combattants (avec le joueur), 4 spectateurs debout, des clients attablés.
// (au plus 14 personnages : chaque perso a son propre bit de collision)
export const FIGHTER_NAMES = ['Billy la Baffe', 'Calamity Joe', 'Doc Gnôle', 'Jesse Picrate', 'Big Mama Sue', 'Le Kid Tord-Boyaux'];
export function populateSaloon(sim, R, rng = Math.random, crowd = { spectators: 4, seated: 8, fighters: 4 }) {
  const COL = { fighter: [0x4a7fd0, 0x4fae6a, 0xb04ab0, 0xd0a040, 0x40b0b0], spectator: [0x8a6a3a, 0x6a7a5a, 0x7a3a3a, 0x5a5a7a], seated: [0x9a8a6a, 0x5a6a8a, 0x8a5a4a, 0x6a8a6a, 0x7a6a9a, 0xa07040, 0x6a5a4a, 0x8a7a5a], barman: [0xe8e0d0], musician: [0x8a2a1a, 0x3a5a2a] };
  const HATS = [0x5a3a1a, 0x2a2a2a, 0x8a6a3a, 0xc8b08a, 0x4a2a1a];
  const out = [], cap = CFG.maxHumans;
  const add = (role, pos, heading, i, y = 0) => { const h = sim.addHuman({ position: { x: pos.x, y, z: pos.z }, heading, color: COL[role][i % COL[role].length] }); h.role = role; h.hat = HATS[(h.index * 3) % HATS.length]; out.push(h); return h; };
  // barman derrière son comptoir
  { const bm = add('barman', { x: -1, z: 6.75 }, Math.PI, 0); bm.hat = undefined; bm.isBarman = true; }
  // deux joueurs de banjo, assis sur des tabourets au milieu de la petite scène centrale
  for (const [k, st] of (sim.bandStools || []).entries()) {
    const p = st.rb.translation(), f = { x: Math.sin(st.seatYaw), z: Math.cos(st.seatYaw) };
    const mu = add('musician', { x: p.x + f.x * 0.45, z: p.z + f.z * 0.45 }, st.seatYaw, k, p.y); mu.isMusician = true; mu.musicianIndex = k; mu.bench = st; mu.hat = k ? 0xc8b08a : 0x3a2a1a;
    mu.drunkExtra = -0.35;   // (les musiciens jouent à peu près sobres)
    mu.sitOn(st, sim.world, R);
  }
  // combattants : répartis loin les uns des autres (un à l'étage)
  [[-5.0, 2.8, 1.2, 0], [5.0, -0.4, -1.4, 0], [4.0, -6.3, -0.6, 0], [-2.8, 6.3, Math.PI, 1], [-4.4, -3.0, 0.8, 0]].slice(0, crowd.fighters ?? 4).forEach(([x, z, hd, fl], i) => {
    const h = add('fighter', { x, z }, hd, i, fl ? FLOOR.h : 0); h.contestant = true; h.name = FIGHTER_NAMES[i % FIGHTER_NAMES.length]; });
  // spectateurs debout (les deux premiers au balcon)
  [[-1.6, 5.6, Math.PI, 1], [2.4, 5.7, Math.PI, 1], [1.8, 3.6, -2.4, 0], [-4.3, -6.2, 0.4, 0], [5.6, -3.2, -1.2, 0], [-5.6, 0.8, 1.6, 0]].filter((e) => crowd.upstairs !== false || !e[3]).slice(0, Math.min(crowd.spectators, cap - sim.humans.length)).forEach(([x, z, hd, fl], i) => { const h = add('spectator', { x, z }, hd, i, fl ? FLOOR.h : 0); h.floor = fl; });
  // clients attablés : par petits groupes autour des tables
  const chairs = sim.props.filter((o) => o.kind === 'chaise' && o.seatTop);
  const byT = (t, n) => chairs.filter((c) => c.table === t).slice(0, n);
  const want = [...byT(1, 3), ...byT(4, 3), ...byT(0, 2), ...byT(2, 2), ...byT(3, 2)];
  want.slice(0, Math.max(0, Math.min(crowd.seated, cap - sim.humans.length))).forEach((c, i) => {
    const p = c.rb.translation(), f = { x: Math.sin(c.seatYaw), z: Math.cos(c.seatYaw) };
    const h = add('seated', { x: p.x + f.x * 0.55, z: p.z + f.z * 0.55 }, c.seatYaw, i);
    h.sitOn(c, sim.world, R);
  });
  return out;
}
