// DILIGENCE INFERNALE : un conducteur sur sa diligence (deux chevaux attelés) contre tous les autres, à cheval, pioche en main.
// Le conducteur doit traverser le canyon jusqu'à l'arrivée. Les cavaliers frappent la diligence (planches, montants, toit,
// roues, essieux), les chevaux de l'attelage et le conducteur ; la diligence les percute.
// Tout est physique :
//  - la caisse est un corps rigide fait de pièces (chaque planche, montant, essieu est un collisionneur à part, avec sa
//    résistance) ; une pièce abîmée se fend (elle se décale, se teinte), une pièce cassée se détache et devient un débris
//    qui tombe et roule sur la piste ;
//  - quatre vraies roues (cylindres sur pivots), l'avant-train pivote : c'est le timon tiré par les chevaux qui fait tourner ;
//    une roue voilée frotte et tire de côté, une roue cassée se détache, un essieu cassé lâche ses deux roues ;
//  - les deux chevaux sont les mêmes chevaux physiques que partout ailleurs, attelés par un ressort (le timon) ;
//  - chocs (rochers, parois, réceptions de saut, retournement) : les dégâts vont aux pièces du côté qui encaisse.
// Fin immédiate : diligence hors d'usage (2 roues perdues, caisse effondrée, retournée), conducteur assommé, deux chevaux
// neutralisés, ou temps écoulé → victoire des cavaliers ; arrivée atteinte ou tous les cavaliers à terre → victoire du conducteur.
import { colsState } from '../net/modenet.js';
import * as M from '../sim/math.js';
import { CFG, GROUP, groups } from '../sim/config.js';
import { desertRoute, desertY, DESERT_ROUTES } from '../sim/desertmap.js';
import { createHorse, stepHorse, shakeHorse, HORSE } from '../sim/horse.js';
import { mount, placeHorse, makePick, pickPoint, PICK } from './joute.js';
import { LASSO_HORSE } from './lasso.js';

export const DILIGENCE_MODE = { id: 'diligence', name: 'Diligence infernale', duration: 240, card: 'Une diligence, des cavaliers à la pioche', len: '4 min',
  goal: 'Conducteur : suis le chemin du désert jusqu’à l’arrivée. Cavaliers : mettez la diligence en pièces, assommez le conducteur ou abattez ses chevaux.',
  brief: ['Un joueur conduit la diligence, tous les autres la poursuivent à cheval ; le conducteur change à chaque manche.',
    'CONDUCTEUR — Z/S : accélérer / freiner, Q/D : tourner. Percute les cavaliers, évite rochers et précipices : chaque choc abîme la diligence.',
    'CAVALIERS — à cheval comme d’habitude ; clic maintenu : arme la pioche, relâche : frappe la pièce la plus proche (roue, planche, chevaux, conducteur).',
    'Le chemin change à chaque manche : fond du canyon, montée vers les plateaux, descentes raides…'],
  keys: { pc: 'Z/Q/S/D conduire · Cavalier : clic maintenu puis relâché = coup de pioche', touch: 'Joystick : conduire · Pioche : maintenir puis relâcher' },
  rules: ['Cavaliers gagnants : 2 roues perdues, caisse effondrée ou retournée, conducteur assommé, ou les 2 chevaux à terre.', 'Conducteur gagnant : il franchit l’arrivée, ou tous les cavaliers sont tombés de cheval.', 'Un cavalier qui tombe de son cheval est éliminé.'] };
// chevaux : ceux de l'attelage (puissants, posés) et ceux des cavaliers (plus vifs que la diligence)
// Attelage (retours de test) : accélération plus franche (accel 3.6 → 5.8, gaz qui montent vite : throttleRate 9, jerk 10),
// vitesse de croisière un peu plus haute, mais toujours de l'inertie une fois lancé (accelTop : on finit de prendre de la
// vitesse plus doucement) ; direction plus lourde et progressive : rênes lissées 0.3 s, le virage s'installe lentement
// (turnAcc 1.5, turnSmooth 2.6), et la vitesse de rotation est bornée par la vitesse réelle (rayon mini 7 m : plus de pivot sur place).
export const TEAM_HORSE = { ...HORSE, gallop: 11.5, accel: 5.8, accelTop: 0.45, throttleRate: 9, jerk: 10, turnWalk: 1.0, turnGallop: 0.62, turnAcc: 1.5, turnSmooth: 2.6, turnRadius: 7, turnMinV: 1.2,
  grip: 1.1, fallTilt: 62, uprightK: 4600, uprightD: 680, crashDv: 8.5, crashV: 8, crashRam: 11, inputTau: 0.3, brake: 7, brakeRate: 10 };
export const RIDER_HORSE = { ...LASSO_HORSE, gallop: 13.3, accel: 6.4, crashDv: 6.8, crashV: 7 };
// la diligence
export const WAGON = { mass: 330, wheelMass: 28, rR: 0.56, rF: 0.47, k: 3200, c: 700, Fmax: 5200, draft: 2600, rollK: 9000, rollD: 1300, pitchK: 7000, pitchD: 1400, crashDv: 3.4, crashDmg: 24, landDv: 4.2, landDmg: 26, overT: 2.5, climb: 4800 };   // (climb : N par unité de pente, ≈ le poids de la diligence et de ses roues)
export const BOT_PICK = { cd0: 2.8, cdR: 1.6, dmg: 0.7 };   // cavaliers IA : attente entre deux coups (s), dégâts × dmg
const HP = { planche: 48, montant: 65, toit: 80, essieu: 140, avant: 120, roue: 105 };
const WB = 1 << 15, WW = 1 << 14;   // bits de collision : caisse / roues (la caisse et ses roues ne se cognent pas entre elles)
const GB = groups(GROUP.STATIC | WB, 0xffff & ~WW), GW = groups(GROUP.STATIC | WW, 0xffff & ~WB & ~WW);
const vnorm = (v) => M.vscale(v, 1 / (M.vlen(v) || 1));
const ARM_R = 1;
const lp = (o, l) => M.vadd(o.rb.translation(), M.qrot(o.rb.rotation(), l));   // point local → monde

// ---------- la diligence ----------
function buildWagon(sim, pos, yaw) {
  const q = M.qaxis(0, 1, 0, yaw), at = (l) => M.vadd(pos, M.qrot(q, l)), R = sim.R, W = sim.world;
  const WOOD = 0x7a5232, WOOD_D = 0x5a3a20, WOOD_L = 0x9a6a3e, RED = 0x8a2a1e, IRON = 0x4a4a4a;
  const cols = [], parts = [];
  const add = (c, part) => { cols.push(c); if (part) { part.cols = [...(part.cols || []), cols.length - 1]; } };
  const P = (name, zone, hp, extra = {}) => { const p = { name, zone, hp, max: hp, stage: 0, ...extra }; parts.push(p); return p; };
  // structure (indestructible : c'est elle qui « porte » les pièces)
  add({ shape: 'box', size: [0.72, 0.05, 1.5], off: [0, 0, 0], color: WOOD_D });
  for (const s of [-1, 1]) add({ shape: 'box', size: [0.06, 0.06, 1.62], off: [s * 0.68, -0.09, 0], color: WOOD_D });
  add({ shape: 'box', size: [0.55, 0.08, 1.25], off: [0, -0.15, 0], color: WOOD_D, look: 'skip' });   // (lest sous le plancher : le poids est en bas, comme une vraie diligence chargée)
  add({ shape: 'box', size: [0.9, 0.05, 0.05], off: [0, -0.28, -1.05], color: IRON }, P('essieu arrière', 'essieu', HP.essieu, { axle: true }));
  // flancs : deux rangées de trois planches de chaque côté ; arrière : deux planches ; avant : une
  for (const s of [-1, 1]) for (const y of [0.27, 0.71]) for (const z of [-1.0, 0, 1.0]) add({ shape: 'box', size: [0.035, 0.2, 0.47], off: [s * 0.74, y, z], color: y > 0.5 ? RED : WOOD }, P(`flanc ${s > 0 ? 'droit' : 'gauche'}`, s > 0 ? 'droite' : 'gauche', HP.planche));
  for (const y of [0.27, 0.71]) add({ shape: 'box', size: [0.7, 0.2, 0.035], off: [0, y, -1.52], color: y > 0.5 ? RED : WOOD }, P('arrière', 'arrière', HP.planche));
  add({ shape: 'box', size: [0.7, 0.2, 0.035], off: [0, 0.27, 1.52], color: WOOD }, P('avant', 'avant', HP.planche));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add({ shape: 'box', size: [0.05, 0.6, 0.05], off: [sx * 0.74, 0.6, sz * 1.5], color: WOOD_D }, P('montant', sz > 0 ? 'avant' : 'arrière', HP.montant, { post: true, side: sx }));
  for (const z of [-0.77, 0.77]) add({ shape: 'box', size: [0.84, 0.04, 0.76], off: [0, 1.23, z], color: WOOD_L }, P('toit', 'toit', HP.toit, { roof: true }));
  // la galerie sur le toit, les bagages (décor), la lanterne
  cols.push({ shape: 'box', size: [0.5, 0.18, 0.4], off: [0, 1.45, -0.6], color: 0x6a5040, vis: true }, { shape: 'box', size: [0.32, 0.14, 0.3], off: [0.2, 1.42, 0.3], color: 0x8a6a40, vis: true }, { shape: 'box', size: [0.05, 0.08, 0.05], off: [0.66, 1.05, 1.56], color: 0xffd68a, vis: true });
  const ch = sim.addBody({ kind: 'diligence', pos: at({ x: 0, y: 0, z: 0 }), q, mass: WAGON.mass, damping: 0.05, friction: 0.6, cols });
  ch.rb.setAngularDamping(0.6); ch.wagonPart = true; ch.noGrab = true;
  for (const c of ch.colliders) c.setCollisionGroups(GB);
  const colRefs = [...ch.colliders];
  for (const p of parts) { const c = cols[p.cols[0]]; p.c = { x: c.off[0], y: c.off[1], z: c.off[2] }; p.h = { x: c.size[0], y: c.size[1], z: c.size[2] }; p.col0 = { color: c.color }; }
  // le banc du conducteur (un corps à part, soudé : c'est le « siège » où il s'assoit)
  const benchPos = at({ x: 0, y: 0.98, z: 1.86 });
  const bench = sim.addBody({ kind: 'banc', pos: benchPos, q, mass: 18, cols: [{ shape: 'box', size: [0.62, 0.05, 0.22], color: WOOD }, { shape: 'box', size: [0.62, 0.2, 0.03], off: [0, 0.22, -0.2], color: WOOD_D }, { shape: 'box', size: [0.62, 0.03, 0.2], off: [0, -0.48, 0.28], color: WOOD_D }] });
  bench.wagonPart = true; bench.noGrab = true; for (const c of bench.colliders) c.setCollisionGroups(GB);
  const jb = W.createImpulseJoint(R.JointData.fixed({ x: 0, y: 0.98, z: 1.86 }, { x: 0, y: 0, z: 0, w: 1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }), ch.rb, bench.rb, true); jb.setContactsEnabled(false);
  Object.assign(bench, { seatTop: { x: 0, y: 0.05, z: 0 }, seatYaw: yaw, vehicle: true, straddle: false, softSeat: true, sitRate: 6, holdForce: 2600, ejectErr: 0.8 });   // (le cocher se cale bien : seuls les gros coups ou les gros chocs le font tomber)
  // l'avant-train : pivote sous la caisse (le timon y est fixé) ; on peut casser son essieu
  const axPos = at({ x: 0, y: -0.38, z: 1.25 });
  const axle = sim.addBody({ kind: 'avant-train', pos: axPos, q, mass: 34, cols: [{ shape: 'box', size: [0.86, 0.05, 0.06], color: IRON }, { shape: 'box', size: [0.04, 0.04, 1.1], off: [0, 0.12, 1.2], color: WOOD_D, vis: true }, { shape: 'box', size: [0.75, 0.03, 0.03], off: [0, 0.12, 2.25], color: WOOD_D, vis: true }] });
  axle.wagonPart = true; axle.noGrab = true; for (const c of axle.colliders) c.setCollisionGroups(GW);
  const ja = W.createImpulseJoint(R.JointData.revolute({ x: 0, y: -0.38, z: 1.25 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), ch.rb, axle.rb, true); ja.setContactsEnabled(false); ja.setLimits(-0.62, 0.62);
  const axlePart = { name: 'essieu avant', zone: 'essieu', hp: HP.avant, max: HP.avant, stage: 0, frontAxle: true };
  // les roues : cylindres sur pivots (rayons de roue de diligence : grandes derrière, petites devant)
  const qZ = M.qaxis(0, 0, 1, Math.PI / 2), wheels = [];
  const wheel = (parent, local, r, side, rear) => {
    const wp = lp(parent, local), wq = parent.rb.rotation();
    const o = sim.addBody({ kind: 'roue', pos: wp, q: wq, mass: WAGON.wheelMass, friction: 1.0, damping: 0.02, cols: [
      { shape: 'cyl', size: [0.05, r], rotZ: Math.PI / 2, color: 0x6a4424 }, { shape: 'cyl', size: [0.065, 0.09], rotZ: Math.PI / 2, color: IRON, vis: true },
      { shape: 'box', size: [0.025, r * 0.94, 0.03], color: 0x8a6034, vis: true }, { shape: 'box', size: [0.025, 0.03, r * 0.94], color: 0x8a6034, vis: true },
      { shape: 'cyl', size: [0.055, r + 0.012], rotZ: Math.PI / 2, color: 0x3a3a3a, vis: true, ring: true }] });
    o.colliders[0].setRotationWrtParent(qZ); o.colliders[0].setCollisionGroups(GW); o.rb.setAngularDamping(0.05); o.wagonPart = true; o.noGrab = true;
    const j = W.createImpulseJoint(R.JointData.revolute(local, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }), parent.rb, o.rb, true); j.setContactsEnabled(false);
    const w = { o, joint: j, parent, local, r, side, rear, hp: HP.roue, max: HP.roue, stage: 0, off: false, name: `roue ${rear ? 'arrière' : 'avant'} ${side > 0 ? 'droite' : 'gauche'}`, zone: side > 0 ? 'droite' : 'gauche' };
    wheels.push(w); return w;
  };
  for (const s of [-1, 1]) wheel(ch, { x: s * 0.86, y: -0.28, z: -1.05 }, WAGON.rR, s, true);
  for (const s of [-1, 1]) wheel(axle, { x: s * 0.84, y: 0, z: 0 }, WAGON.rF, s, false);
  return { chassis: ch, colRefs, bench, axle, axleJoint: ja, axlePart, parts, wheels, hits: [], dv: 0, vPrev: null, overT: 0, lost: { wheels: 0, planks: 0 }, plankTotal: parts.filter((p) => !p.axle).length };
}
// une pièce encaisse : elle se fend (teinte, décalage), puis se détache et devient un débris
function damagePart(round, sim, W, p, dmg, dir, by = null, why = 'coup') {
  if (p.gone || dmg <= 0) return;
  p.hp -= dmg; const ch = W.chassis, f = p.hp / p.max;
  const stage = f <= 0 ? 3 : f < 0.34 ? 2 : f < 0.67 ? 1 : 0;
  if (stage !== p.stage && stage < 3) { p.stage = stage; for (const i of p.cols) { const c = ch.cols[i]; c.color = shade(p.col0.color, 1 - 0.18 * stage); c.rotZ = (stage * 0.05) * (i % 2 ? 1 : -1); c.rotY = stage * 0.03 * (i % 3 - 1); } W.refresh = true;
    sim.events.push({ type: 'wagonCrack', part: p.name, stage, pos: lp(ch, p.c), by: by?.h.index ?? null, t: sim.time }); }
  if (p.hp <= 0) detachPart(round, sim, W, p, dir, by, why);
  else sim.events.push({ type: 'wagonHit', part: p.name, dmg, pos: lp(ch, p.c), by: by?.h.index ?? null, t: sim.time });
}
const shade = (c, k) => { const r = Math.round(((c >> 16) & 255) * k), g = Math.round(((c >> 8) & 255) * k), b = Math.round((c & 255) * k); return (r << 16) | (g << 8) | b; };
function detachPart(round, sim, W, p, dir, by, why) {
  if (p.gone) return; p.gone = true; const ch = W.chassis, q = ch.rb.rotation(), v = ch.rb.linvel(), w = ch.rb.angvel();
  if (p.axle) { for (const wh of W.wheels.filter((x) => x.rear && !x.off)) detachWheel(round, sim, W, wh, dir, by, 'essieu cassé'); }
  for (const i of p.cols) { const c = ch.cols[i]; if (c.hidden) continue; c.hidden = true;
    const col = W.colRefs[i]; if (col) { sim.world.removeCollider(col, true); const k = ch.colliders.indexOf(col); if (k >= 0) ch.colliders.splice(k, 1); ch.collider = ch.colliders[0]; } W.colRefs[i] = null;
    const off = { x: c.off[0], y: c.off[1], z: c.off[2] }, wp = lp(ch, off), r = M.vsub(wp, ch.rb.translation());
    const pv = M.vadd(v, { x: w.y * r.z - w.z * r.y, y: w.z * r.x - w.x * r.z, z: w.x * r.y - w.y * r.x });
    const d = sim.addBody({ kind: p.axle ? 'essieu' : 'planche', pos: wp, q, mass: p.axle ? 20 : p.roof ? 9 : 5, friction: 0.7, restitution: 0.2, cols: [{ shape: 'box', size: [...c.size], color: shade(c.color, 0.8) }] });
    const kick = 2.5 + Math.random() * 2; d.rb.setLinvel({ x: pv.x + (dir?.x || 0) * kick, y: pv.y + 1.5 + Math.random() * 2, z: pv.z + (dir?.z || 0) * kick }, true);
    d.rb.setAngvel({ x: (Math.random() - 0.5) * 8, y: (Math.random() - 0.5) * 8, z: (Math.random() - 0.5) * 8 }, true); d.debris = true;
    sim.events.push({ type: 'propAdd', t: sim.time }); }
  W.refresh = true; if (!p.axle) W.lost.planks++;
  sim.events.push({ type: 'wagonBreak', part: p.name, pos: lp(ch, p.c), by: by?.h.index ?? null, why, t: sim.time });
  if (by) by.stats.breaks = (by.stats.breaks || 0) + 1;
  // sans montants, le toit ne tient plus
  if (p.post && W.parts.filter((x) => x.post && x.gone).length >= 3) for (const r of W.parts.filter((x) => x.roof && !x.gone)) detachPart(round, sim, W, r, { x: 0, y: 1, z: 0 }, null, 'toit effondré');
}
function detachWheel(round, sim, W, wh, dir, by, why) {
  if (wh.off) return; wh.off = true; sim.world.removeImpulseJoint(wh.joint, true); W.lost.wheels++;
  const o = wh.o, v = o.rb.linvel(); o.rb.setLinvel({ x: v.x + (dir?.x || wh.side * lp(W.chassis, { x: 1, y: 0, z: 0 }).x * 0) + wh.side * 1.5, y: v.y + 1.2, z: v.z }, true); o.debris = true; o.rb.setAngularDamping(0.3);
  for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.STATIC, 0xffff));   // (une roue arrachée devient un débris qui roule et cogne tout)
  sim.events.push({ type: 'wagonBreak', part: wh.name, wheel: true, pos: { ...o.rb.translation() }, by: by?.h.index ?? null, why, t: sim.time });
  if (by) by.stats.breaks = (by.stats.breaks || 0) + 1;
}
function damageWheel(round, sim, W, wh, dmg, dir, by) {
  if (wh.off || dmg <= 0) return; wh.hp -= dmg; const f = wh.hp / wh.max, stage = f <= 0 ? 3 : f < 0.34 ? 2 : f < 0.67 ? 1 : 0;
  if (stage !== wh.stage && stage < 3) { wh.stage = stage; for (const c of wh.o.cols) if (!c.ring) c.color = shade(c.color, 0.85); wh.o.refreshView = true; sim.events.push({ type: 'wagonCrack', part: wh.name, stage, pos: { ...wh.o.rb.translation() }, by: by?.h.index ?? null, t: sim.time }); }
  if (wh.hp <= 0) detachWheel(round, sim, W, wh, dir, by, by ? 'coup' : 'choc');
  else sim.events.push({ type: 'wagonHit', part: wh.name, dmg, pos: { ...wh.o.rb.translation() }, by: by?.h.index ?? null, t: sim.time });
}
function damageFrontAxle(round, sim, W, dmg, dir, by) {
  const A = W.axlePart; if (A.gone || dmg <= 0) return; A.hp -= dmg;
  if (A.hp <= 0) { A.gone = true; for (const wh of W.wheels.filter((x) => !x.rear && !x.off)) detachWheel(round, sim, W, wh, dir, by, 'essieu avant cassé'); sim.events.push({ type: 'wagonBreak', part: A.name, pos: { ...W.axle.rb.translation() }, by: by?.h.index ?? null, t: sim.time }); }
  else sim.events.push({ type: 'wagonHit', part: A.name, dmg, pos: { ...W.axle.rb.translation() }, by: by?.h.index ?? null, t: sim.time });
}
// chocs (rochers, parois, réceptions) : la vitesse perdue d'un coup se répartit sur les pièces du côté qui a encaissé
function wagonCrashes(round, sim, W, dt) {
  const ch = W.chassis, v = ch.rb.linvel(), pv = W.vPrev || v, dv = { x: v.x - pv.x, y: v.y - pv.y, z: v.z - pv.z }; W.vPrev = { x: v.x, y: v.y, z: v.z };
  if (round.t < 1.5) return;
  W.dvH = (W.dvH || 0) * Math.exp(-dt / 0.08) + Math.hypot(dv.x, dv.z); W.dvY = (W.dvY || 0) * Math.exp(-dt / 0.08) + Math.max(0, dv.y);
  W.dvDir = Math.hypot(dv.x, dv.z) > 0.05 ? vnorm({ x: dv.x, y: 0, z: dv.z }) : W.dvDir;
  if (W.dvH > WAGON.crashDv && (W.hitCD || 0) < sim.time) {
    W.hitCD = sim.time + 0.35; const dmg = (W.dvH - WAGON.crashDv) * WAGON.crashDmg, nL = M.qrot(M.qconj(ch.rb.rotation()), M.vscale(W.dvDir, -1));   // (le choc vient de -dv)
    const cand = W.parts.filter((p) => !p.gone).map((p) => ({ p, k: Math.max(0, (p.c.x * nL.x + p.c.z * nL.z) / Math.hypot(p.c.x, p.c.z || 0.01)) })).filter((e) => e.k > 0.3).sort((a, b) => b.k - a.k).slice(0, 4);
    for (const e of cand) damagePart(round, sim, W, e.p, dmg * (0.5 + e.k * 0.6), W.dvDir, null, 'choc');
    for (const wh of W.wheels) if (!wh.off) { const wl = wh.rear ? wh.local : { x: wh.local.x, y: 0, z: 1.25 }; const k = (wl.x * nL.x + wl.z * nL.z) / Math.hypot(wl.x, wl.z); if (k > 0.5) damageWheel(round, sim, W, wh, dmg * 0.5 * k, W.dvDir, null); }
    sim.events.push({ type: 'wagonCrash', v: W.dvH, pos: { ...ch.rb.translation() }, t: sim.time }); W.dvH = 0;
  }
  if (W.dvY > WAGON.landDv && (W.landCD || 0) < sim.time) {
    W.landCD = sim.time + 0.4; const dmg = (W.dvY - WAGON.landDv) * WAGON.landDmg;
    for (const wh of W.wheels) if (!wh.off) damageWheel(round, sim, W, wh, dmg * (0.6 + Math.random() * 0.6), { x: 0, y: 1, z: 0 }, null);
    damagePart(round, sim, W, W.parts[0], dmg * 0.5, { x: 0, y: 1, z: 0 }, null, 'réception');
    sim.events.push({ type: 'wagonLand', v: W.dvY, pos: { ...ch.rb.translation() }, t: sim.time }); W.dvY = 0;
  }
}

// ---------- le chemin de la manche : obstacles, panneaux, arrivée (le terrain, lui, vient de la carte du désert) ----------
function buildRoute(sim, P) {
  const D = sim.decor; let sd0 = 0; for (const c of P.name) sd0 = (sd0 * 31 + c.charCodeAt(0)) >>> 0;
  let st = sd0 || 7; const r = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
  const rock = (x, z, hx, hy, hz, yaw, color = 0xa0603e) => sim.addBody({ fixed: true, kind: 'rocher', pos: { x, y: desertY(x, z) + hy - 0.4, z }, q: M.qaxis(0, 1, 0, yaw), friction: 0.8, restitution: 0.2, cols: [{ shape: 'box', size: [hx, hy, hz], color, look: 'rock' }] });
  sim.runRocks = [];
  // rochers en bordure qui mordent sur le chemin (on les évite ou on s'y abîme) — aucun dans les 30 premiers mètres
  // (chemins du désert plus étroits et sinueux que l'ancien canyon : les rochers mordent d'au plus ~0,7 m, jamais là où le
  //  chemin fait moins de 6 m de demi-largeur ; plus de piliers au milieu du chemin)
  for (let s = P.start + 30; s < P.finish - 12; s += 22 + r() * 18) { const sd = r() < 0.5 ? -1 : 1, z0 = 0.8 + r() * 1.1, lat = sd * (P.W(s) + z0 * 0.95 - 0.7), q = P.pt(s, lat);
    if (P.W(s) < 6) continue;
    if (!globalThis.NO_ROCKS) rock(q.x, q.z, z0, z0 * (0.7 + r() * 0.5), z0, r() * 3); sim.runRocks.push({ x: q.x, z: q.z, s, lat, r: z0 * 1.5 }); }
  // obstacles physiques : tonneaux et caisses (on les percute, ils volent)
  const props = [];
  for (let i = 1; i <= 5; i++) { const s = P.start + (P.finish - P.start) * (i / 6.2) + (r() - 0.5) * 30, c = (r() - 0.5) * Math.min(6, P.W(s) * 1.2);
    for (let k = 0; k < 4; k++) { const q = P.pt(s + (r() - 0.5) * 3, c + (r() - 0.5) * 3);
      props.push(k % 2 ? sim.addBody({ kind: 'tonneau', pos: { x: q.x, y: q.y + 0.45, z: q.z }, mass: 22, friction: 0.6, cols: [{ shape: 'cyl', size: [0.42, 0.3], color: 0x7a5030 }, { shape: 'cyl', size: [0.03, 0.31], off: [0, 0.25, 0], color: 0x555555 }, { shape: 'cyl', size: [0.03, 0.31], off: [0, -0.25, 0], color: 0x555555 }] })
        : sim.addBody({ kind: 'caisse', pos: { x: q.x, y: q.y + 0.36, z: q.z }, rotY: r() * 3, mass: 18, friction: 0.7, cols: [{ shape: 'box', size: [0.35, 0.35, 0.35], color: 0xa07840 }] })); } }
  sim.runProps = props;
  // panneaux : départ, descentes raides, virages serrés ; épaves au bord du chemin
  const sign = (s, sd, text, sub) => { const a = P.at(s), q = P.pt(s, sd * (P.W(s) + 0.8)); D.push({ kind: 'sign', text, sub, size: [2.2, 0.8], pos: [q.x, q.y + 2.1, q.z], rot: [0, a.yaw + Math.PI + (sd > 0 ? -0.5 : 0.5), 0], bg: '#5a3a22', fg: '#f0d8a8' }, { shape: 'box', size: [0.12, 2.0, 0.12], pos: [q.x, q.y + 1.0, q.z], color: 0x5a4030 }); };
  sign(P.start - 6, -1, 'DILIGENCE', 'Départ');
  let lastSign = 0; for (let s = P.start + 20; s < P.finish - 20; s += 4) { if (s - lastSign < 70) continue;
    if (P.grade(s + 15) < -0.16) { sign(s, 1, 'DESCENTE', 'Freinez !'); lastSign = s; }
    else if (P.grade(s + 15) > 0.18) { sign(s, -1, 'CÔTE RAIDE', 'Fouettez !'); lastSign = s; }
    else { const dy = Math.atan2(Math.sin(P.yaw(s + 30) - P.yaw(s + 5)), Math.cos(P.yaw(s + 30) - P.yaw(s + 5))); if (Math.abs(dy) > 1.1) { sign(s, dy > 0 ? -1 : 1, 'VIRAGE', 'Dangereux'); lastSign = s; } } }
  for (let i = 0; i < 4; i++) { const s = P.start + 60 + r() * (P.finish - P.start - 90), sd = r() < 0.5 ? -1 : 1, q = P.pt(s, sd * (P.W(s) + 1.5)); D.push({ kind: 'wagon', pos: [q.x, q.y - 0.25, q.z], yaw: r() * 3, rot: [0.15, r() * 3, 0.35 * sd], seed: i + 3 }, { kind: 'wheel', pos: [q.x + 1.2, q.y + 0.1, q.z + 1.2], r: 0.55, rot: [Math.PI / 2 - 0.2, r() * 3, 0] }); }
  // l'arrivée : banderole entre deux mâts, panneau
  { const s = P.finish, a = P.at(s), w = P.W(s) + 0.5, A = P.pt(s, -w), B = P.pt(s, w), C = P.pt(s);
    D.push({ kind: 'flagpole', pos: [A.x, A.y, A.z], h: 6.5 }, { kind: 'flagpole', pos: [B.x, B.y, B.z], h: 6.5 }, { kind: 'bunting', ends: [[A.x, A.y + 6, A.z], [B.x, B.y + 6, B.z]], sag: 1.2 },
      { kind: 'sign', text: 'ARRIVÉE', sub: 'Fort Banjos', size: [5, 1.4], pos: [C.x, C.y + 4.6, C.z], rot: [0, a.yaw + Math.PI, 0], bg: '#3a2a20', fg: '#f6e2b0' }); }
}

// ---------- création de la manche ----------
export const DIL_START_V = 7, DIL_ATTACK_T = 7;
export function createDiligence(sim, R, round, players, rng, D, addPlayer) {
  const n = players.length, di = (round.mi || 0) % n;
  // le chemin de la manche : un des chemins de la carte du désert (collection « Chemins.001 » de Blender), dans un sens ou dans l'autre
  const rk = Math.floor(rng() * DESERT_ROUTES.length), rr = rng() < 0.5, F = globalThis.DIL_ROUTE;   // (DIL_ROUTE = [chemin, sens] : tests)
  const P = F ? desertRoute(F[0], !!F[1]) : desertRoute(rk, rr); sim.route = P;
  P.start = 22; P.finish = P.L - 14;
  buildRoute(sim, P);
  // cap de départ : la direction moyenne du chemin sur les 14 m devant l'attelage (pas la pente locale d'un point)
  const sW = P.start + 6, pa = P.pt(sW + 4), pb = P.pt(sW + 18), yaw0 = Math.atan2(pb.x - pa.x, pb.z - pa.z), p0 = P.pt(sW), posW = { x: p0.x, y: p0.y + 0.92, z: p0.z };
  const W = buildWagon(sim, posW, yaw0);
  // l'attelage : deux chevaux devant, côte à côte
  const fw = { x: Math.sin(yaw0), z: Math.cos(yaw0) }, rt = { x: fw.z, z: -fw.x };
  W.horses = [-1, 1].map((s, k) => { const p = { x: posW.x + fw.x * 4.0 + rt.x * s * 0.78, y: 0, z: posW.z + fw.z * 4.0 + rt.z * s * 0.78 }; p.y = desertY(p.x, p.z);
    const H = createHorse(sim, p, yaw0, 5 + k); H.cfg = { ...TEAM_HORSE }; H.team = true; H.side = s; H.hp = 220; H.maxHp = 220; H.bank = 0;
    for (const o of Object.values(H.parts)) for (const c of o.colliders) c.setCollisionGroups(groups(GROUP.STATIC | WB, 0xffff));   /* (l'attelage voit aussi les barrières « diligence seulement » des raccourcis) */
    return H; });
  round.dil = { W, P, s: sW, t: 0, msg: '', winner: null, progress: 0, maxProgress: 0, route: P.name };
  sim.unbreakable = (o) => !!o.wagonPart || !!o.horse || o.kind === 'pioche' || o.kind === 'banc';
  players.forEach((p, i) => {
    let h;
    if (i === di) {
      const bp = W.bench.rb.translation(); h = addPlayer(p, i, { x: bp.x, y: bp.y - 0.75, z: bp.z }, yaw0);
      const rec = round.players[round.players.length - 1]; rec.team = 'cocher'; rec.cart = { o: W.chassis };
      h.sitOn(W.bench, sim.world, sim.R); h.seat.t0 = null; round.dil.driver = rec;
    } else {
      const k = i < di ? i : i - 1, row = Math.floor(k / 3), col = k % 3 - 1, s = P.start - 4 - row * 5, pos = P.pt(s, col * 3.4);
      h = addPlayer(p, i, { x: pos.x, y: pos.y + 2.2, z: pos.z }, yaw0);
      const rec = round.players[round.players.length - 1]; rec.team = 'cavalier';
      const Hs = createHorse(sim, pos, yaw0, i * 3 + 1); Hs.owner = h; Hs.cfg = { ...RIDER_HORSE }; Hs.bank = 0; Hs.noCrashUntil = sim.time + 7; rec.horse = Hs;   /* (départ groupé : pas de carambolage dans les premières secondes) */
      mount(sim, rec); rec.pick = makePick(sim, rec); rec.pk = { ph: 'repos', t: 0, c: 0 }; rec.balance = 1;
    }
    h.noFight = true; h.noFallDmg = true; h.drunkExtra = 0; h.manualGetup = !p.bot;
    const rec = round.players[round.players.length - 1];
    Object.assign(rec.stats, { role: rec.team, hits: 0, breaks: 0, bestHit: 0, ejects: 0, rams: 0, horseHits: 0, driverHits: 0, progress: 0 });
    { const bi = { side: (i + (round.mi || 0)) % 2 ? 1 : -1, hold: 0.3 + rng() * 0.35, aim: null, aimT: 0, cut: null, lane: (rng() - 0.5) * 4 }; round.players[round.players.length - 1].botInit = bi; if (p.bot) Object.assign(h.bot, bi); }   /* (botInit : si un joueur en ligne se déconnecte, l'IA qui le remplace part de ces réglages) */
  });
  // départ lancé : tout le monde roule déjà (sinon l'attelage démarre en crabe et la direction répond en retard)
  { const v0 = DIL_START_V, Rr = sim.R; sim.world.forEachRigidBody((b) => { if (b.bodyType() !== Rr.RigidBodyType.Dynamic) return; const t = b.translation(); if (P.proj(t.x, t.z, P.start).s > P.start + 16 || Math.hypot(t.x - posW.x, t.z - posW.z) > 40) return; b.setLinvel({ x: fw.x * v0, y: 0, z: fw.z * v0 }, true); });
    for (const wh of W.wheels) wh.o.rb.setAngvel({ x: -rt.x * v0 / wh.r, y: 0, z: -rt.z * v0 / wh.r }, true);
    for (const H of [...W.horses, ...round.players.filter((r) => r.horse).map((r) => r.horse)]) { H.vWant = v0; H.thrS = 0.3; } }
  sim.substepHooks.push((dt) => dilSubstep(round, sim, dt));
  sim.respawnAt = (h) => { const p = h.parts.trunk.rb.translation(), q = P.pt(P.proj(p.x, p.z).s); return { x: q.x, y: q.y + 1, z: q.z }; };
}

// ---------- chaque pas de physique ----------
function dilSubstep(round, sim, dt) {
  const L = round.dil, W = L.W, drv = L.driver, ch = W.chassis;
  // conduite : le conducteur assis commande les deux chevaux ; sans lui (ou à l'arrivée), ils s'arrêtent
  const ci = drv?.h.input.cart || {}, driving = !!drv?.h.seat && !drv.out && !round.over;
  const thr = driving ? (ci.push || 0) - (ci.brake || 0) : -1, steer = driving ? M.clamp(ci.steer || 0, -1, 1) : 0;
  const up = W.horses.filter((H) => !H.fallen && !H.neutral);
  for (const H of W.horses) { H.input.throttle = H.neutral ? -1 : thr; H.input.steer = steer; H.input.jump = false; stepHorse(H, sim, dt); }
  // attelés : les deux chevaux gardent le même cap (ils tirent ensemble)
  if (up.length === 2) { const a = up[0], b = up[1]; let d = b.heading - a.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); a.heading += d * 0.5; b.heading -= d * 0.5; const yr = (a.yawRate + b.yawRate) / 2; a.yawRate = b.yawRate = yr; }
  // le timon : ressort entre le bout du timon (avant-train) et le palonnier (entre les deux chevaux debout)
  const tip = lp(W.axle, { x: 0, y: 0.5, z: 2.35 }), vTip = W.axle.rb.linvel();   // (le timon tire à hauteur du centre de la caisse : pas de couple qui la renverse)
  if (up.length && !W.unhitched) {
    const pts = up.map((H) => lp(H.body, { x: -H.side * 0.0, y: -0.05, z: -0.75 })), tgt = up.length === 2 ? M.vscale(M.vadd(pts[0], pts[1]), 0.5) : M.vadd(pts[0], M.qrot(up[0].body.rb.rotation(), { x: -up[0].side * 0.78, y: 0, z: 0 }));
    const vT = up.length === 2 ? M.vscale(M.vadd(up[0].body.rb.linvel(), up[1].body.rb.linvel()), 0.5) : up[0].body.rb.linvel();
    let F = M.vadd(M.vscale(M.vsub(tgt, tip), WAGON.k), M.vscale(M.vsub(vT, vTip), WAGON.c)); const Fl = M.vlen(F); if (Fl > WAGON.Fmax) F = M.vscale(F, WAGON.Fmax / Fl);
    W.axle.rb.applyImpulseAtPoint(M.vscale(F, dt), tip, true);
    for (let k = 0; k < up.length; k++) up[k].body.rb.applyImpulseAtPoint(M.vscale(F, -dt / up.length), pts[k], true);
    // la traction des chevaux (ils tirent la diligence : sans ça, ils traîneraient 400 kg avec la seule force de leurs pattes)
    const fwH = M.qrot(up[0].body.rb.rotation(), { x: 0, y: 0, z: 1 }), sp = (up.reduce((a, H) => a + H.speed, 0) / up.length);
    if (thr > 0 && sp > 0.4) { const draft = WAGON.draft * up.length / 2 * thr; ch.rb.applyImpulse({ x: fwH.x * draft * dt, y: 0, z: fwH.z * draft * dt }, true); }
    // en côte (chemins du désert : jusqu'à 30 %) : les chevaux tirent aussi le poids de la diligence dans la pente
    if (thr > 0) { const cp = ch.rb.translation(), pj = L.P.proj(cp.x, cp.z, L.s), ta = L.P.at(pj.s), dir = Math.sign(fwH.x * ta.tx + fwH.z * ta.tz || 1), g = L.P.grade(pj.s) * dir;
      if (g > 0.02) { const Fg = WAGON.climb * Math.min(g, 0.4) * thr * up.length / 2; ch.rb.applyImpulse({ x: fwH.x * Fg * dt, y: Fg * g * dt, z: fwH.z * Fg * dt }, true); } }
    // deux chevaux côte à côte : un ressort latéral entre eux (le palonnier)
    if (up.length === 2) { const a = lp(up[0].body, { x: 0, y: 0, z: 0 }), b = lp(up[1].body, { x: 0, y: 0, z: 0 }), d = M.vsub(b, a), dl = M.vlen(d) || 1, e = dl - 1.56, n = M.vscale(d, 1 / dl);
      const rv = M.vdot(M.vsub(up[1].body.rb.linvel(), up[0].body.rb.linvel()), n), f = M.clamp(e * 3500 + rv * 500, -4000, 4000);
      up[0].body.rb.applyImpulse(M.vscale(n, f * dt), true); up[1].body.rb.applyImpulse(M.vscale(n, -f * dt), true); }
  }
  // freins sur les roues (le conducteur freine : les roues frottent) ; roues abîmées : voilées, elles tirent de côté
  const braking = !driving || (ci.brake || 0) > 0;
  for (const wh of W.wheels) { if (wh.off) continue; wh.o.rb.setAngularDamping(braking ? 3.5 : 0.05 + 0.4 * wh.stage);
    if (wh.stage >= 1 && !globalThis.NO_WOBBLE) { const av = wh.o.rb.angvel(), spin = Math.hypot(av.x, av.y, av.z); wh.phase = (wh.phase || 0) + spin * dt; const k = wh.stage * 14 * Math.sin(wh.phase);
      wh.o.rb.applyTorqueImpulse(M.vscale(M.qrot(ch.rb.rotation(), { x: 0, y: 1, z: 0 }), k * dt), true); } }
  // stabilité : une diligence a de la voie et du poids en bas ; un léger rappel en roulis (pas en tangage) tant qu'elle n'est pas
  // franchement couchée — un vrai choc ou une roue perdue la renverse quand même
  { const q = ch.rb.rotation(), f = M.qrot(q, { x: 0, y: 0, z: 1 }), u = M.qrot(q, { x: 0, y: 1, z: 0 }), rgt = M.qrot(q, { x: 1, y: 0, z: 0 }), roll = Math.asin(M.clamp(-rgt.y, -1, 1)), wv = ch.rb.angvel(), rr = M.vdot(wv, f);
    const wl = W.wheels.filter((w) => !w.off).length;
    if (u.y > 0.45 && wl >= 4) { const tq = WAGON.rollK * roll - WAGON.rollD * rr; /* (roll > 0 : côté droit plus bas ; un couple positif autour de l'avant le relève) */ ch.rb.applyTorqueImpulse(M.vscale(f, tq * dt), true); }
    else if (u.y > 0.45) ch.rb.applyTorqueImpulse(M.vscale(f, -WAGON.rollD * 0.5 * rr * dt), true);
    /* tangage : on suit la pente de la piste, mais on refuse le « soleil » (nez planté au pied d'une bosse, cabrage) */
    { const P = L.P, cp = ch.rb.translation(), pj = P.proj(cp.x, cp.z, L.s), ta = P.at(pj.s), sl = Math.atan(P.grade(pj.s) * Math.sign(f.x * ta.tx + f.z * ta.tz || 1)), pitch = Math.asin(M.clamp(f.y, -1, 1)), err = pitch - sl, pr = M.vdot(wv, rgt);
      if (u.y > 0.3) { const tq2 = WAGON.pitchK * err * (Math.abs(err) > 0.12 ? 1 : 0.35) - WAGON.pitchD * pr; ch.rb.applyTorqueImpulse(M.vscale(rgt, tq2 * dt), true); } }
  }
  wagonCrashes(round, sim, W, dt);
  // le siège suit la caisse
  W.bench.seatYaw = Math.atan2(...(() => { const f = M.qrot(ch.rb.rotation(), { x: 0, y: 0, z: 1 }); return [f.x, f.z]; })());
  // cavaliers : chevaux, pioches, chocs contre la diligence
  for (const r of round.players) if (r.team === 'cavalier') {
    const H = r.horse, h = r.h;
    if (!h.seat) { H.input.throttle = -1; H.input.steer = 0; } else { const c2 = h.input.cart || {}; H.input.throttle = (c2.push || 0) - (c2.brake || 0); H.input.steer = c2.steer || 0; H.input.jump = !!c2.jump; }
    H.bank = Math.max(0, (H.bank || 0) - 40 * dt);
    { const wz = W.chassis.rb.translation().z, bz = H.body.rb.translation().z; H.cfg.gallop = wz - bz > 12 ? RIDER_HORSE.gallop + 1.6 : RIDER_HORSE.gallop; }   /* (rattrapage : un cavalier distancé galope un peu plus vite) */
    if (h.seat) { H.body.holdForce = H.fallen ? 220 : 2400; H.body.ejectErr = (H.noCrashUntil || 0) > sim.time ? 1.3 : 0.85; }   // (bien en selle : ce sont les coups, les chocs et les chutes du cheval qui désarçonnent)
    stepHorse(H, sim, dt);
    stepRiderPick(round, sim, r, dt);
    if (h.seat && !round.over) ramCheck(round, sim, r, dt);
  }
}
// la diligence (et ses chevaux) percute un cavalier : poussée selon vitesse relative, masse et angle ; éjection si c'est violent
function ramCheck(round, sim, r, dt) {
  const W = round.dil.W, ch = W.chassis, H = r.horse, h = r.h;
  if ((r.ramCD || 0) > sim.time) return;
  const qi = M.qconj(ch.rb.rotation()), pT = ch.rb.translation(), vW = ch.rb.linvel();
  for (const [pn, b] of [['cheval', H.body.rb], ['cavalier', h.parts.chest.rb]]) {
    const p = b.translation(), l = M.qrot(qi, M.vsub(p, pT));
    if (Math.abs(l.x) > 1.25 || Math.abs(l.z) > 2.2 || l.y < -1.2 || l.y > 2.4) continue;
    const n = vnorm({ x: p.x - pT.x, y: 0, z: p.z - pT.z }), vb = b.linvel(), vn = (vW.x - vb.x) * n.x + (vW.z - vb.z) * n.z;
    if (vn < 2.6) continue;
    r.ramCD = sim.time + 0.7; const side = Math.abs(l.x) > 0.9 ? 1 : 0.6, rnd = 0.75 + 0.5 * ((sim.time * 9.31 + h.index * 0.41) % 1);
    H.body.rb.applyImpulse(M.vscale({ x: n.x, y: 0.15, z: n.z }, vn * 260 * side), true);
    shakeHorse(H, vn * 9 * side * rnd, n, p, 78);
    if (vn * side * rnd > 4.6) { ejectRider(round, sim, r, n, vn * 9, 'percuté'); }
    else { h.parts.chest.rb.applyImpulse(M.vscale(n, vn * 25), true); r.balance = Math.max(0, (r.balance ?? 1) - vn / 9); }
    round.dil.driver && (round.dil.driver.stats.rams++);
    sim.events.push({ type: 'wagonRam', who: round.dil.driver?.h.index ?? null, to: h.index, v: vn, pos: { ...p }, t: sim.time });
    break;
  }
}
function ejectRider(round, sim, r, dir, J, why) {
  const h = r.h; if (!h.seat) return;
  const ov = r.horse.body.rb.linvel(); h.standUp(true); h.setState('au sol'); h.fallCause = why;
  for (const pn of ['chest', 'trunk', 'head']) h.parts[pn].rb.applyImpulse({ x: dir.x * J * 0.6 - ov.x * 2, y: J * 0.45, z: dir.z * J * 0.6 - ov.z * 2 }, true);
  h.parts.chest.rb.applyTorqueImpulse({ x: dir.z * J * 0.3, y: (Math.random() - 0.5) * J * 0.3, z: -dir.x * J * 0.3 }, true); h.limpUntil = h.t + 1.2; h.muscle = 0.06;
  sim.events.push({ type: 'eject', who: h.index, by: null, J, why, t: sim.time });
}

// ---------- la pioche des cavaliers (à cheval) ----------
// maintenir : armer ; relâcher : le coup part vers la cible la plus proche à portée (pièce de la diligence, roue, cheval de
// l'attelage, conducteur) ; la force vient de la vitesse réelle du fer, plus la vitesse à laquelle on croise la cible
function stepRiderPick(round, sim, r, dt) {
  const h = r.h, arm = h.arms[ARM_R], o = r.pick, P = r.pk; if (!o) return;
  o.rb.setNextKinematicTranslation(sim.handPos(arm)); o.rb.setNextKinematicRotation(arm.hand.rb.rotation());
  if (arm.lost || !h.seat || round.over) { arm.override = null; P.ph = 'repos'; P.t = 0; r.pickPrev = null; return; }
  const want = !!h.input.pick && round.t > DIL_ATTACK_T; P.t += dt;   /* (départ lancé : on ne frappe qu'après quelques secondes) */
  if (P.ph === 'repos' && want) { P.ph = 'prepa'; P.t = 0; P.c = 0; }
  if (P.ph === 'prepa') { P.c = Math.min(1, P.t / 0.55); P.auto = want && P.c >= 0.75 && !h.isBot && !!riderTarget(round, r);   /* (joueur : bouton maintenu, la pioche part toute seule dès qu'une cible passe à portée) */
    if ((!want && P.t > 0.1) || P.auto) { P.ph = 'frappe'; P.t = 0; P.hit = false; P.tgt = riderTarget(round, r); sim.events.push({ type: 'pickSwing', who: h.index, c: P.c, t: sim.time }); } }
  if (P.ph === 'frappe' && P.t > 0.32) { P.ph = 'retour'; P.t = 0; }
  if (P.ph === 'retour' && P.t > 0.42) { P.ph = 'repos'; P.t = 0; }
  const s = arm.s, qC = h.parts.chest.rb.rotation();
  if (P.ph === 'prepa') arm.override = { dir: vnorm({ x: s * 0.35, y: 0.85, z: -0.3 - 0.15 * P.c }), el: 1.5 + 0.3 * P.c, g: 1.6 };
  else if (P.ph === 'frappe') {
    const sh = h.jointWorld(arm.shoulder), tg = P.tgt ? leadP(P.tgt.pos(), P.tgt.vel(), h, Math.max(0.02, 0.12 - P.t)) : null;
    const dirW = tg ? M.vsub(tg, sh) : M.qrot(qC, { x: s * 0.6, y: -0.2, z: 0.8 });
    arm.override = { dir: vnorm(M.qrot(M.qconj(qC), dirW)), el: 0.08, g: 3.4 + 2 * P.c };
    if (P.t > 0.03 && !P.hit) riderPickHit(round, sim, r, dt);
    /* coup « aimanté » : si le fer a frôlé sa cible sans la toucher géométriquement (cible qui bouge, bras ragdoll), il la touche quand même en fin d'élan tant qu'elle reste à portée */
    if (!P.hit && P.tgt && P.t > 0.2 && P.t - dt <= 0.2 && M.vlen(M.vsub(P.tgt.pos(), sh)) < 3.4) { const t = P.tgt, head = pickPoint(o, -PICK.len + 0.03, 0.06), vC = h.parts.chest.rb.linvel(), vT = t.vel();
      const swing = 8 + 5 * P.c, close = Math.max(0, M.vlen(M.vsub(vC, vT)) * 0.5), J = PICK.mEff * 0.8 * (h.isBot ? 0.8 : 1) * (swing * (0.45 + 0.75 * P.c) + 0.3 * close), dir = vnorm({ x: t.pos().x - sh.x, y: 0, z: t.pos().z - sh.z });
      P.hit = true; r.stats.hits++; r.stats.bestHit = Math.max(r.stats.bestHit, Math.round(J)); const pt = t.pos();
      applyHit(round, sim, r, t, J, dir, pt); sim.events.push({ type: 'dilHit', kind: t.kind, zone: t.zone, J, from: h.index, pos: { ...pt }, t: sim.time }); }
  } else if (P.ph === 'retour') arm.override = { dir: vnorm({ x: s * 0.3, y: -0.5, z: 0.6 }), el: 0.6, g: 1.2 };
  else arm.override = { dir: vnorm({ x: s * 0.5, y: -0.45, z: 0.35 }), el: 0.9, g: 1.1 };
  r.pickPrev = { head: pickPoint(o, -PICK.len + 0.03, 0.06) };
}
const leadP = (p, v, h, lead) => { const my = h.parts.chest.rb.linvel(); return { x: p.x + (v.x - my.x) * lead, y: p.y + (v.y - my.y) * lead * 0.5, z: p.z + (v.z - my.z) * lead }; };
// toutes les cibles possibles : pièces de la caisse, roues, essieu avant, chevaux de l'attelage, conducteur
function targets(round) {
  const W = round.dil.W, ch = W.chassis, out = [], vC = () => ch.rb.linvel();
  for (const p of W.parts) if (!p.gone) out.push({ kind: 'pièce', p, pos: () => lp(ch, p.c), vel: vC, test: (pt) => { const l = M.vsub(M.qrot(M.qconj(ch.rb.rotation()), M.vsub(pt, ch.rb.translation())), p.c); return Math.abs(l.x) < p.h.x + 0.16 && Math.abs(l.y) < p.h.y + 0.16 && Math.abs(l.z) < p.h.z + 0.16; } });
  for (const wh of W.wheels) if (!wh.off) out.push({ kind: 'roue', wh, pos: () => wh.o.rb.translation(), vel: () => wh.o.rb.linvel(), test: (pt) => M.vlen(M.vsub(pt, wh.o.rb.translation())) < wh.r + 0.14 });
  if (!W.axlePart.gone) out.push({ kind: 'essieu avant', pos: () => W.axle.rb.translation(), vel: () => W.axle.rb.linvel(), test: (pt) => { const l = M.qrot(M.qconj(W.axle.rb.rotation()), M.vsub(pt, W.axle.rb.translation())); return Math.abs(l.x) < 0.95 && Math.abs(l.y) < 0.2 && Math.abs(l.z) < 0.2; } });
  for (const H of W.horses) if (!H.neutral) for (const [zone, part, rad] of [['tête', H.parts.tete, 0.24], ['tête', H.parts.encolure, 0.22], ['corps', H.parts.tronc, 0.5], ...H.legs.map((L) => ['jambe', L.lo, 0.18])])
    out.push({ kind: 'cheval', H, zone, pos: () => part.rb.translation(), vel: () => part.rb.linvel(), test: (pt) => M.vlen(M.vsub(pt, part.rb.translation())) < rad + 0.12 });
  const d = round.dil.driver; if (d && !d.out) for (const [zone, part, rad] of [['tête', d.h.parts.head, 0.2], ['buste', d.h.parts.chest, 0.28], ['bassin', d.h.parts.trunk, 0.24]])
    out.push({ kind: 'conducteur', zone, part, pos: () => part.rb.translation(), vel: () => part.rb.linvel(), test: (pt) => M.vlen(M.vsub(pt, part.rb.translation())) < rad + 0.12 });
  return out;
}
function riderTarget(round, r) {
  const h = r.h, sh = h.jointWorld(h.arms[ARM_R].shoulder), yaw = h.input.aimYaw ?? r.horse.heading, fw = { x: Math.sin(yaw), z: Math.cos(yaw) };
  let best = null, bs = 1e9;
  for (const t of targets(round)) { const p = t.pos(), d = M.vsub(p, sh), dl = M.vlen(d); if (dl > 3.2) continue;
    const pref = h.isBot && h.bot.aim ? (t.kind === h.bot.aim ? -0.8 : 0) : 0, cosA = (d.x * fw.x + d.z * fw.z) / (Math.hypot(d.x, d.z) || 1);
    const sc = dl + (1 - cosA) * 0.8 + pref + (t.kind === 'conducteur' ? -0.3 : 0); if (sc < bs) { bs = sc; best = t; } }
  return best;
}
function riderPickHit(round, sim, r, dt) {
  const P = r.pk, o = r.pick, head = pickPoint(o, -PICK.len + 0.03, 0.06), pts = [head, pickPoint(o, -PICK.len + 0.03, 0.34), pickPoint(o, -PICK.len + 0.03, -0.17), pickPoint(o, -PICK.len * 0.7, 0)];
  const prev = r.pickPrev?.head; if (prev) for (const f of [0.25, 0.5, 0.75]) pts.push(M.vadd(prev, M.vscale(M.vsub(head, prev), f)));
  for (const t of targets(round)) if (pts.some((pt) => t.test(pt))) {
    const vP = M.vscale(M.vsub(head, prev || head), 1 / dt), vC = r.h.parts.chest.rb.linvel(), swing = Math.min(16, M.vlen(M.vsub(vP, vC))), vT = t.vel();
    const close = Math.max(0, M.vlen(M.vsub(vC, vT)) * 0.5), J = PICK.mEff * 0.8 * (r.h.isBot ? 0.8 : 1) * (swing * (0.45 + 0.75 * P.c) + 0.3 * close);
    const rel = M.vsub(vP, vT), dir = vnorm({ x: rel.x, y: rel.y * 0.3, z: rel.z });
    P.hit = true; r.stats.hits++; r.stats.bestHit = Math.max(r.stats.bestHit, Math.round(J));
    applyHit(round, sim, r, t, J, dir, head);
    sim.events.push({ type: 'dilHit', kind: t.kind, zone: t.zone, J, from: r.h.index, pos: { ...head }, t: sim.time });
    return;
  }
}
function applyHit(round, sim, r, t, J, dir, pt) {
  const W = round.dil.W;
  if (J < 12) return;   // (trop faible : un simple choc, rien ne casse)
  /* beaucoup de cavaliers (5 à 7) : chacun fait un peu moins de dégâts, réglé pour 3 poursuivants */
  const nR = round.players.filter((x) => x.team === 'cavalier').length; J *= Math.min(1, Math.sqrt(3 / Math.max(1, nR)));
  if (r.h.isBot) J *= BOT_PICK.dmg;
  if (J < 12) return;
  if (t.kind === 'pièce') damagePart(round, sim, W, t.p, J * 1.05, dir, r);
  else if (t.kind === 'roue') damageWheel(round, sim, W, t.wh, J * 1.0, dir, r);
  else if (t.kind === 'essieu avant') damageFrontAxle(round, sim, W, J * 0.8, dir, r);
  else if (t.kind === 'cheval') {
    const H = t.H, k = t.zone === 'tête' ? 1.35 : t.zone === 'jambe' ? 1.4 : 1; r.stats.horseHits++;
    H.bank = (H.bank || 0) + J * k; H.hp -= J * k * 0.42;
    shakeHorse(H, J * k, dir, pt, H.bank > 285 ? 0 : t.zone === 'jambe' ? 100 : t.zone === 'tête' ? 112 : 140);
    if (H.hp <= 0 && !H.neutral) { H.neutral = true; H.bigHit = Math.max(H.bigHit || 0, J, 2); H.cfg = { ...H.cfg, getUpT: 1e9, crashGetUpT: 1e9 }; sim.events.push({ type: 'teamHorseDown', who: r.h.index, side: H.side, pos: { ...H.body.rb.translation() }, t: sim.time }); }
  } else if (t.kind === 'conducteur') {
    const d = round.dil.driver, dh = d.h; r.stats.driverHits++;
    const zk = t.zone === 'tête' ? 1.3 : t.zone === 'buste' ? 1.05 : 0.9, Jz = J * zk;
    t.part.rb.applyImpulse(M.vscale(dir, Jz * 1.4), true); dh.parts.chest.rb.applyTorqueImpulse({ x: dir.z * Jz * 0.22, y: 0, z: -dir.x * Jz * 0.22 }, true);
    dh.muscle = Math.min(dh.muscle ?? 1, M.clamp(1 - Jz / 85, 0.06, 0.6)); if (Jz > 40) dh.limpUntil = dh.t + 0.3 + Jz / 110;
    dh.hp -= Jz * (dh.seat ? 0.16 : 0.45);
    if (dh.seat) { d.balance = Math.max(0, (d.balance ?? 1) - Jz / 190); if (Jz > 72 * (0.55 + 0.45 * d.balance) || d.balance <= 0) { dh.standUp(true); dh.setState('au sol'); dh.fallCause = 'désarçonné'; d.balance = 1; dh.parts.chest.rb.applyImpulse({ x: dir.x * Jz * 0.6, y: Jz * 0.4, z: dir.z * Jz * 0.6 }, true); sim.events.push({ type: 'driverFall', by: r.h.index, t: sim.time }); } }
    if (dh.hp <= 0 && !d.out) { d.out = true; dh.ko = true; dh.dead = true; if (dh.seat) dh.standUp(true); dh.setState('au sol'); sim.events.push({ type: 'driverKO', by: r.h.index, t: sim.time }); }
  }
}

// ---------- règles ----------
export function tickDiligence(round, sim, dt, rng) {
  const L = round.dil, W = L.W, ch = W.chassis, d = L.driver; L.t += dt;
  const p = ch.rb.translation(), P = L.P; { const pj = P.proj(p.x, p.z, L.s); if (Math.abs(pj.s - L.s) > 60) { const pf = P.proj(p.x, p.z); if (pf.d < pj.d - 1) Object.assign(pj, pf); } L.s = pj.s; L.lat = pj.lat; }
  L.progress = M.clamp((L.s - P.start) / (P.finish - P.start), 0, 1); L.maxProgress = Math.max(L.maxProgress, L.progress); if (d) d.stats.progress = Math.round(L.maxProgress * 100);
  // vue des pièces abîmées à rafraîchir (client)
  if (W.refresh) { W.refresh = false; sim.events.push({ type: 'propRefresh', nid: ch.nid, cols: colsState(ch), t: sim.time }); }
  for (const wh of W.wheels) if (wh.o.refreshView) { wh.o.refreshView = false; sim.events.push({ type: 'propRefresh', nid: wh.o.nid, cols: colsState(wh.o), t: sim.time }); }
  if (!L.go && round.t > DIL_ATTACK_T) { L.go = true; sim.events.push({ type: 'dilGo', t: sim.time }); }
  // retournée ?
  const upY = M.qrot(ch.rb.rotation(), { x: 0, y: 1, z: 0 }).y; W.overT = upY < 0.3 ? W.overT + dt : 0;
  if (upY < 0.3 && d?.h.seat) { d.h.standUp(true); d.h.setState('au sol'); d.h.fallCause = 'diligence renversée'; }
  // le conducteur tombé de son banc : il peut y remonter (debout, tout près, diligence presque arrêtée) tant qu'il n'est pas assommé
  if (d && d.h.seat && d.h.seat.chair !== W.bench) d.h.standUp(true);   /* (le conducteur ne s'assoit que sur son banc : jamais sur un cheval ou ailleurs) */
  if (d && !d.out) { d.h.hp = Math.min(d.h.hp, CFG.hpMax); if (d.h.seat) d.balance = Math.min(1, (d.balance ?? 1) + 0.15 * dt); d.h.input.x = d.h.seat ? 0 : d.h.input.x;
    d.offT = d.h.seat ? 0 : (d.offT || 0) + dt;
    if (!d.h.seat && (d.h.state === 'debout' || d.offT > 2.5)) { const b = W.bench.rb.translation(), t = d.h.parts.trunk.rb.translation(), sp = Math.hypot(ch.rb.linvel().x, ch.rb.linvel().z);
      d.backT = Math.hypot(b.x - t.x, b.z - t.z) < 4 && Math.abs(b.y - t.y) < 3 && sp < 3.5 && upY > 0.6 ? (d.backT || 0) + dt : 0;
      if (d.backT > 0.8) { d.h.sitOn(W.bench, sim.world, sim.R); d.h.seat.t0 = null; d.backT = 0; d.balance = 1; sim.events.push({ type: 'driverBack', t: sim.time }); } } }
  // cavaliers : une chute coûte une vie (remis en selle quelques secondes plus tard, un peu en arrière) ; à la 3e chute, éliminé
  for (const r of round.players) if (r.team === 'cavalier') { r.h.hp = Math.min(r.h.hp, CFG.hpMax);
    if (!r.out && !r.h.seat && r.downAt == null) { r.falls = (r.falls || 0) + 1; r.stats.fell = r.falls; r.downAt = round.t; const pos = { ...r.h.parts.chest.rb.translation() };
      if (r.falls >= RIDER_LIVES) { r.out = true; r.outT = round.t; sim.events.push({ type: 'riderOut', who: r.h.index, cause: r.h.fallCause, pos, t: sim.time }); }
      else sim.events.push({ type: 'riderDown', who: r.h.index, cause: r.h.fallCause, lives: RIDER_LIVES - r.falls, pos, t: sim.time }); }
    if (!r.out && r.downAt != null && round.t - r.downAt > REMOUNT_T && !round.over) { r.downAt = null; remountRider(round, sim, r); } else if (r.h.seat) r.downAt = null;
    if (r.out && r.pick) r.pick.rb.setNextKinematicTranslation({ x: 0, y: -60, z: 0 }); }
  if (round.over) return;
  // conditions de fin (immédiates)
  const riders = round.players.filter((r) => r.team === 'cavalier'), ridersUp = riders.filter((r) => !r.out).length;
  const wheelsLeft = W.wheels.filter((w) => !w.off).length, structure = 1 - W.lost.planks / W.plankTotal;
  let end = null;
  if (L.s >= P.finish && Math.abs(L.lat) < P.W(L.s) + 6) end = ['cocher', 'La diligence a passé la ligne d’arrivée !'];
  else if (riders.length && ridersUp === 0) end = ['cocher', 'Tous les cavaliers sont tombés de cheval !'];
  else if (wheelsLeft <= 2) end = ['cavaliers', 'Deux roues arrachées : la diligence est hors d’usage !'];
  else if (structure < 0.3) end = ['cavaliers', 'La caisse de la diligence s’est effondrée !'];
  else if (W.overT > WAGON.overT) end = ['cavaliers', 'La diligence s’est renversée !'];
  else if (d?.out) end = ['cavaliers', 'Le conducteur est assommé !'];
  else if (d && !d.h.seat && (() => { const t = d.h.parts.trunk.rb.translation(); return t.y < P.y(P.proj(t.x, t.z, L.s).s) - 6; })()) end = ['cavaliers', 'Le conducteur est tombé dans le ravin !'];
  else if (d && d.offT > 30) end = ['cavaliers', 'Le conducteur n’a pas pu remonter sur son banc !'];
  else if (W.horses.every((H) => H.neutral)) end = ['cavaliers', 'Les deux chevaux de l’attelage sont à terre !'];
  else if (p.y < P.y(L.s) - 7) end = ['cavaliers', 'La diligence a quitté le chemin et dévalé la pente !'];
  else if (round.t > DILIGENCE_MODE.duration) end = ['cavaliers', 'Temps écoulé : la diligence n’est pas arrivée !'];
  if (end) endDiligence(round, sim, end[0], end[1]);
}
const RIDER_LIVES = 3, REMOUNT_T = 3.5;
function remountRider(round, sim, r) {
  const L = round.dil, P = L.P, c = r.h.parts.chest.rb.translation();
  let s = M.clamp(Math.min(P.proj(c.x, c.z, L.s).s, L.s - 10), P.start - 4, P.finish - 12);
  for (const k of sim.runRocks || []) if (Math.abs(s - k.s) < 4) s = k.s - 5;
  const sd = r.h.bot?.side ?? (r.h.index % 2 ? 1 : -1), { x, y, z } = P.pt(s, sd * Math.min(3, P.W(s) - 2.5)), yaw = P.yaw(s);
  placeHorse(r.horse, { x, y, z }, yaw); r.horse.noCrashUntil = sim.time + 2.5; r.horse.bank = 0; r.horse.neutral = false;
  mount(sim, r); r.h.limpUntil = 0; r.h.muscle = 1; r.pk = { ph: 'repos', t: 0, c: 0 }; r.balance = 1;
  sim.events.push({ type: 'riderBack', who: r.h.index, lives: RIDER_LIVES - (r.falls || 0), pos: { x, y, z }, t: sim.time });
}
function endDiligence(round, sim, winner, msg) {
  const L = round.dil, W = L.W; L.winner = winner; L.msg = msg;
  for (const r of round.players) {
    const st = r.stats, won = (winner === 'cocher') === (r.team === 'cocher');
    const mine = r.team === 'cocher' ? Math.round(L.maxProgress * 60) + st.rams * 4 + (W.wheels.filter((w) => !w.off).length * 3) : st.breaks * 8 + st.hits + st.horseHits * 2 + st.driverHits * 3 + (r.out ? 0 : 10);
    r.score = (won ? 100 : 0) + mine; st.won = won ? 1 : 0;
  }
  const best = [...round.players].sort((a, b) => b.score - a.score)[0]; round.winnerPid = best?.pid ?? null;
  round.over = true; round.endT = round.t; sim.events.push({ type: 'roundOver', mode: round.mode, msg, t: sim.time });
}

// ---------- IA ----------
export function diligenceBot(h, sim, round, dt, rng, D) {
  const r = round.byIdx.get(h.index); if (!r) return;
  const inp = h.input; inp.x = inp.z = 0; inp.attack = inp.kick = inp.grab = inp.jump = false; inp.cart = inp.cart || {};
  if (r.team === 'cocher') return driverBot(h, sim, round, dt, rng, r);
  return chaserBot(h, sim, round, dt, rng, r, D);
}
function steerTo(H, gx, gz) { const p = H.body.rb.translation(); let a = Math.atan2(gx - p.x, gz - p.z) - H.heading; a = Math.atan2(Math.sin(a), Math.cos(a)); return a; }
// (le chemin est décrit par son abscisse s et l'écart latéral lat, droite > 0 : les IA raisonnent dans ce repère)
function driverBot(h, sim, round, dt, rng, r) {
  const L = round.dil, P = L.P, W = L.W, ch = W.chassis, p = ch.rb.translation(), v = ch.rb.linvel(), sp = Math.hypot(v.x, v.z), inp = h.input, B = h.bot;
  if (!h.seat) { inp.getup = true; const b = W.bench.rb.translation(), t = h.parts.trunk.rb.translation(), d = Math.hypot(b.x - t.x, b.z - t.z); if (d > 1) { inp.x = (b.x - t.x) / d; inp.z = (b.z - t.z) / d; } inp.cart = {}; return; }
  const pj = P.proj(p.x, p.z, L.s), s = pj.s;
  if (globalThis.DUMB_DRIVER && h.seat) { const f = M.qrot(ch.rb.rotation(), { x: 0, y: 0, z: 1 }), g = P.pt(s + 12, globalThis.DUMB_DRIVER * Math.sign(Math.sin(sim.time * 0.15) || 1)); let e = Math.atan2(g.x - p.x, g.z - p.z) - Math.atan2(f.x, f.z); e = Math.atan2(Math.sin(e), Math.cos(e)); inp.cart = { push: 1, brake: 0, steer: M.clamp(-e * 2, -1, 1) }; return; }   /* (test : conducteur qui zigzague volontairement) */
  // (direction lourde : on anticipe ; dans les virages serrés et les descentes raides, on regarde plus près)
  // bloqué contre un obstacle (rocher, talus) : braquer à fond vers le milieu du chemin pendant 2,5 s, les chevaux tirent de côté
  B.stuckT = sp < 0.6 && round.t > 8 ? (B.stuckT || 0) + dt : 0;
  if (B.stuckT > 1.5) B.unstick = 2.5;
  if (B.unstick > 0) { B.unstick -= dt; const H0 = W.horses.find((x) => !x.neutral && !x.fallen) || W.horses[0], c = P.pt(pj.s + 6, -Math.sign(pj.lat || 1) * 1.5); inp.cart = { steer: Math.sign(steerTo(H0, c.x, c.z)) || 1, push: 1, brake: 0, lean: 0 }; return; }
  // courbure à venir : le plus fort changement de cap sur 20 m dans les 45 prochains mètres
  let k0 = 0; for (let d = 0; d <= 25; d += 5) k0 = Math.max(k0, Math.abs(Math.atan2(Math.sin(P.yaw(s + d + 20) - P.yaw(s + d)), Math.cos(P.yaw(s + d + 20) - P.yaw(s + d)))) * (d < 10 ? 1.25 : 1));
  const steep = P.grade(s + 8) < -0.12;
  const look = (k0 > 0.6 || steep ? 7 + sp * 0.7 : 11 + sp * 1.35), sA = Math.min(P.L, s + look);
  let lat = 0;
  // piliers : on passe à côté (du côté le plus large) ; rochers en bordure : on s'en écarte
  for (const pl of (sim.runRocks || []).filter((k) => k.pillar)) if (s > pl.s - 45 && s < pl.s + 4) { const sd = (B.pSide ??= (pl.lat > 0 ? -1 : 1)), k = M.clamp((s - (pl.s - 45)) / 15, 0, 1), want = M.clamp(pl.lat + sd * 4.4, -P.W(pl.s) + 2.6, P.W(pl.s) - 2.6); lat = want * k + lat * (1 - k); B.pDone = pl.s; }
  if (B.pDone && s > B.pDone + 4) { B.pSide = null; B.pDone = null; }
  for (const k of sim.runRocks || []) { if (k.pillar || k.s < s || k.s > s + look + 6) continue; if (Math.abs(lat - k.lat) < k.r + 2.8) lat += Math.sign(lat - k.lat || 1) * (k.r + 2.8 - Math.abs(lat - k.lat)); }
  // cavalier tout près sur le flanc : on se rabat dessus (un coup d'épaule)
  const near = round.players.filter((o) => o.team === 'cavalier' && !o.out).map((o) => ({ o, q: P.proj(o.horse.body.rb.translation().x, o.horse.body.rb.translation().z, s) })).filter((e) => Math.abs(e.q.lat - pj.lat) < 4.5 && e.q.s > s - 1.5 && e.q.s < s + 2.5)[0];
  if (near && !steep && !(sim.runRocks || []).some((k) => k.pillar && k.s > s - 4 && k.s < s + 30) && rng() < 0.8) lat += M.clamp(near.q.lat - pj.lat, -1.5, 1.5);
  lat = M.clamp(lat, -P.W(sA) + 2.4, P.W(sA) - 2.4);
  const g = P.pt(sA, lat), H = W.horses.find((x) => !x.neutral && !x.fallen) || W.horses[0], a = steerTo(H, g.x, g.z);
  // ralentir : virage serré à venir, cap très faux, descente raide (la diligence pousse les chevaux)
  const vmax = Math.min(steep ? 6.5 : 99, k0 > 0.25 ? 4 + 2.5 / k0 : 99);   // (9 m/s pour un cap qui tourne de 0,5 rad sur 20 m, 6.5 m/s pour 1 rad, 5.7 m/s pour 1,5 rad)
  const sharp = (Math.abs(a) > 0.4 && sp > 7) || (Math.abs(a) > 0.25 && sp > 9.5) || sp > vmax;
  inp.cart = { steer: M.clamp(a * 2.2, -1, 1), push: sharp ? 0 : 1, brake: sharp ? (sp > vmax + 2 ? 1 : 0.6) : 0, lean: 0 };
}
function chaserBot(h, sim, round, dt, rng, r, D) {
  const inp = h.input, B = h.bot, H = r.horse, L = round.dil, P = L.P, W = L.W, ch = W.chassis;
  if (r.out || !h.seat) { inp.cart = {}; inp.pick = false; return; }
  const me = H.body.rb.translation(), wp = ch.rb.translation(), wv = ch.rb.linvel(), fwW = M.qrot(ch.rb.rotation(), { x: 0, y: 0, z: 1 }), rtW = { x: fwW.z, z: -fwW.x };
  const mj = P.proj(me.x, me.z, B.s ?? L.s); B.s = mj.s;
  const ds = L.s - mj.s, dist = Math.hypot(wp.x - me.x, wp.z - me.z);
  // cible de la pioche (chaque IA a sa préférence : roues, caisse, chevaux, conducteur)
  if (!B.aim || rng() < dt * 0.05) B.aim = ['roue', 'roue', 'roue', 'pièce', 'cheval', 'conducteur'][Math.floor(rng() * 6)];
  let gx, gz, thr = 1;
  if (dist > 14 || ds > 10) { const g = P.pt(Math.min(L.s + 4, mj.s + 14), B.lane * 0.5); gx = g.x; gz = g.z; }
  else {
    // à hauteur de la diligence, sur son flanc (ou à hauteur des chevaux / du conducteur selon la cible)
    const along = B.aim === 'cheval' ? 3.6 : B.aim === 'conducteur' ? 1.9 : B.aim === 'roue' ? -1.0 : 0;
    const off = B.side * (B.aim === 'cheval' ? 2.9 : 2.1), tx = wp.x + rtW.x * off + fwW.x * along + wv.x * 0.25, tz = wp.z + rtW.z * off + fwW.z * along + wv.z * 0.25;
    gx = tx + fwW.x * 4; gz = tz + fwW.z * 4;
    const ahead = (me.x - tx) * fwW.x + (me.z - tz) * fwW.z, wsp = Math.hypot(wv.x, wv.z);
    thr = ahead > 0.8 ? -0.6 : ahead < -2 ? 1 : (H.speed < wsp + 0.6 ? 1 : 0);
    /* jamais devant l'attelage : si on est dans son couloir, on s'écarte sur le côté (sinon on bloque les chevaux) */
    const lat = (me.x - wp.x) * rtW.x + (me.z - wp.z) * rtW.z, alongW = (me.x - wp.x) * fwW.x + (me.z - wp.z) * fwW.z;
    if (alongW > 1.5 && Math.abs(lat) < 2.6) { const sg = Math.sign(lat || B.side); gx = me.x + rtW.x * sg * 4 + fwW.x * 3; gz = me.z + rtW.z * sg * 4 + fwW.z * 3; thr = H.speed > wsp ? 0.2 : 0.8; }
  }
  /* les autres cavaliers : on garde ses distances (pas de carambolage entre poursuivants) — dans le repère du cheval */
  { const fh = { x: Math.sin(H.heading), z: Math.cos(H.heading) }, rh = { x: fh.z, z: -fh.x };
    for (const o of round.players) { if (o === r || o.team !== 'cavalier' || o.out || !o.horse) continue; const q = o.horse.body.rb.translation(), dx = q.x - me.x, dz = q.z - me.z, ox = dx * rh.x + dz * rh.z, oz = dx * fh.x + dz * fh.z;
      if (Math.abs(ox) < 2.2 && oz > -1 && oz < 4) { const k = -Math.sign(ox || (r.h.index > o.h.index ? 1 : -1)) * (2.2 - Math.abs(ox)) * 1.3; gx += rh.x * k; gz += rh.z * k; if (oz > 0.5 && oz < 3 && Math.abs(ox) < 1.5) thr = Math.min(thr, 0.3); } } }
  // rochers et piliers devant : on les contourne (trajectoire visée et trajectoire actuelle, dans le repère du chemin)
  let tg = P.proj(gx, gz, mj.s);
  { const hv = H.body.rb.linvel(), a0 = P.at(mj.s), vs = Math.max(3, hv.x * a0.tx + hv.z * a0.tz), vl = hv.x * a0.nx + hv.z * a0.nz, horizon = 8 + H.speed * 1.4;
    for (const k of sim.runRocks || []) { if (k.s < mj.s - 1 || k.s > mj.s + horizon) continue; const mg = k.r + (k.pillar ? 2.4 : 1.8);
      const tl = mj.lat + (tg.lat - mj.lat) * M.clamp((k.s - mj.s) / Math.max(1, tg.s - mj.s), 0, 1), vlat = mj.lat + vl / vs * (k.s - mj.s);
      const ex = Math.abs(tl - k.lat) < Math.abs(vlat - k.lat) ? tl : vlat;
      if (Math.abs(ex - k.lat) < mg) { tg.lat += Math.sign(ex - k.lat || B.side) * (mg - Math.abs(ex - k.lat)) * 1.6; if (k.s - mj.s < 6 + H.speed * 0.5 && Math.abs(vlat - k.lat) < mg) thr = Math.min(thr, -0.4); } } }
  // on reste sur le chemin
  tg.lat = M.clamp(tg.lat, -P.W(tg.s) + 1.2, P.W(tg.s) - 1.2); { const g = P.pt(tg.s, tg.lat); gx = g.x; gz = g.z; }
  const a = steerTo(H, gx, gz);
  inp.cart = { steer: M.clamp(a * 2.2, -1, 1), push: thr > 0 ? 1 : 0, brake: thr < 0 ? -thr : 0, lean: 0 };
  // pioche : armer à l'approche, relâcher quand une cible est à portée
  const tgt = riderTarget(round, r); inp.aimYaw = tgt ? Math.atan2(tgt.pos().x - me.x, tgt.pos().z - me.z) : H.heading;
  // (carte du désert : chemins dégagés, les IA restent facilement collées à la diligence — un coup toutes les 2,4 à 4 s au plus,
  //  sinon trois IA la mettaient en pièces en 10 s)
  if (r.pk.ph === 'frappe' && B.lastPh !== 'frappe') B.cd = BOT_PICK.cd0 + rng() * BOT_PICK.cdR; B.lastPh = r.pk.ph;
  if (r.pk.ph === 'repos') { B.cd = (B.cd || 0) - dt; inp.pick = dist < 6 && B.cd <= 0; }
  else if (r.pk.ph === 'prepa') inp.pick = !(r.pk.t > B.hold && tgt);
  else inp.pick = false;
}
