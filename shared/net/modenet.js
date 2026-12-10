// Jeu en ligne : état propre à chaque épreuve « à cheval » (Lasso, Joute, Diligence), envoyé par le serveur avec le
// résumé de manche (5 fois par seconde) et recopié chez les joueurs, dont la simulation ne calcule rien.
// On n'envoie que ce que l'affichage lit : cordes du lasso, duel en cours, dégâts de la diligence, phases de la pioche,
// allure des chevaux. Les positions des corps passent, elles, par les instantanés binaires (proto.js).
import { trainNetOut, trainNetIn } from '../game/train.js';
const f2 = (x) => +(+x || 0).toFixed(2);

// tous les chevaux de la manche (on les repère par l'identifiant réseau de leur corps)
function horsesOf(round) {
  const s = new Set();
  for (const r of round.players) if (r.horse) s.add(r.horse);
  for (const H of round.horses || []) s.add(H);
  for (const H of round.dil?.W?.horses || []) s.add(H);
  return [...s];
}
// aspect des pièces cassables (couleur, fêlure, pièce arrachée) : la diligence en a besoin chez tous
function colsState(o) { return o.cols.map((c) => [c.color ?? 0, f2(c.rotZ), f2(c.rotY), c.hidden ? 1 : 0]); }
export function applyColsState(o, st) { if (!o || !st) return; st.forEach(([color, rz, ry, hid], i) => { const c = o.cols[i]; if (!c) return; c.color = color; c.rotZ = rz; c.rotY = ry; c.hidden = !!hid; }); }

export function modeNetOut(round) {
  if (round.mode === 'train') return trainNetOut(round);
  const hs = horsesOf(round).map((H) => [H.body.nid, f2(H.speed), H.gait || '', H.fallen ? 1 : 0, H.neutral ? 1 : 0]);
  const pk = (r) => [r.pk?.ph || '', f2(r.pk?.c)];
  if (round.mode === 'lasso') { const L = round.lasso;
    return { hs, v: L.valid, ko: L.ko, msg: L.msg,
      caps: L.caps.map((c) => [c.by.h.index, c.v.h.index, f2(c.L)]),
      loops: L.loops.filter((lp) => !lp.o.removed).map((lp) => [lp.by.h.index, lp.o.nid]),
      p: round.players.map((r) => [r.out ? 1 : 0, f2(r.struggle), r.respawnT ? 1 : 0, r.loop ? 1 : 0, r.ls?.ph || '', ...pk(r), r.thrown ? 1 : 0, r.caught ? 1 : 0, f2(r.pkAim)]) }; }
  if (round.mode === 'joute') { const JT = round.joute;
    return { hs, ph: JT.phase, t: f2(JT.t), n: JT.n, msg: JT.msg, k: JT.duelIdx, fin: JT.final ? 1 : 0, pairs: JT.pairs, res: JT.results.map((x) => x.winner ? x.winner.h.index : -1),
      p: round.players.map((r) => [r.spectator ? 1 : 0, ...pk(r), r.grip === false ? 0 : 1]) }; }
  if (round.mode === 'diligence') { const L = round.dil, W = L.W;
    return { hs, prog: f2(L.maxProgress), msg: L.msg || '', go: L.go ? 1 : 0, wh: W.wheels.map((w) => (w.off ? 1 : 0)), lost: W.lost.planks, drvOut: L.driver?.out ? 1 : 0,
      p: round.players.map((r) => [r.falls || 0, r.out ? 1 : 0, ...pk(r)]) }; }
  return null;
}

export function modeNetIn(round, ex, byNid) {
  if (!ex) return;
  if (round.mode === 'train') return trainNetIn(round, ex);
  const byIdx = (i) => round.byIdx.get(i);
  const hm = new Map(horsesOf(round).map((H) => [H.body.nid, H]));
  for (const [nid, speed, gait, fallen, neutral] of ex.hs || []) { const H = hm.get(nid); if (H) Object.assign(H, { speed, gait, fallen: !!fallen, neutral: !!neutral }); }
  const setPk = (r, ph, c) => { r.pk ||= {}; r.pk.ph = ph; r.pk.c = c; };
  if (round.mode === 'lasso' && round.lasso) { const L = round.lasso;
    Object.assign(L, { valid: ex.v, ko: ex.ko, msg: ex.msg });
    L.caps = ex.caps.map(([b, v, len]) => ({ by: byIdx(b), v: byIdx(v), L: len })).filter((c) => c.by && c.v);
    L.loops = ex.loops.map(([b, nid]) => ({ by: byIdx(b), o: byNid.get(nid) })).filter((lp) => lp.by && lp.o);
    ex.p.forEach(([out, st, resp, loop, ls, ph, c, thrown, caught, aim], i) => { const r = round.players[i]; if (!r) return;
      Object.assign(r, { out: !!out, struggle: st, respawnT: resp ? 1 : null, loop: loop ? {} : null, thrown: thrown ? {} : null, caught: !!caught, pkAim: aim }); r.ls ||= {}; r.ls.ph = ls; setPk(r, ph, c); }); }
  if (round.mode === 'joute' && round.joute) { const JT = round.joute;
    Object.assign(JT, { phase: ex.ph, t: ex.t, n: ex.n, msg: ex.msg, duelIdx: ex.k, final: !!ex.fin, pairs: ex.pairs, results: ex.res.map((w) => ({ winner: w >= 0 ? byIdx(w) : null })) });
    const duel = (ex.pairs[ex.k] || []).map(byIdx).filter(Boolean);
    ex.p.forEach(([spec, ph, c, grip], i) => { const r = round.players[i]; if (!r) return; r.spectator = !!spec; setPk(r, ph, c); r.grip = !!grip; if (!duel.includes(r)) r.horse = null; });
    duel.forEach((r, s) => { r.horse = round.horses?.[s] || r.horse; r.side = s ? 1 : -1; });
    round.duel = duel; }
  if (round.mode === 'diligence' && round.dil) { const L = round.dil, W = L.W;
    Object.assign(L, { maxProgress: ex.prog, msg: ex.msg, go: !!ex.go }); W.lost.planks = ex.lost; ex.wh.forEach((off, i) => { if (W.wheels[i]) W.wheels[i].off = !!off; });
    if (L.driver) L.driver.out = !!ex.drvOut;
    ex.p.forEach(([falls, out, ph, c], i) => { const r = round.players[i]; if (!r) return; r.falls = falls; r.out = !!out; setPk(r, ph, c); }); }
}
export { colsState };
