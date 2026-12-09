// Série de trois mini-jeux (Dernier debout → Roi de la colline → Tir au pigeon) : enchaînement, points cumulés,
// classement final et départage. Indépendant de l'affichage : utilisé en solo (page) et en ligne (serveur).
import { MODES, ORDER, RANK_POINTS, roundRanking } from './modes.js';
// primes (en dollars) : selon la place, plus un bonus propre à chaque mini-jeu
export const RANK_BOUNTY = [100, 70, 50, 40, 30, 20, 15, 10];
export function bountyBonus(mode, st) {
  const n = (k) => +st[k] || 0;
  switch (mode) {
    case 'dm': return 15 * n('elims') + Math.round(n('dmg') / 10);
    case 'koth': return 10 * n('captures') + Math.round(n('hold')) + 10 * n('closes');
    case 'pigeon': return 5 * n('thrHits') + 15 * n('thrKos') + 3 * n('dodges') + (n('survived') ? 20 : 0);
    case 'chairs': return 15 * n('survived') + 4 * n('outlived') + (st.reacts?.length ? Math.max(0, Math.round(20 - 6 * st.reacts.reduce((a, b) => a + b, 0) / st.reacts.length)) : 0);
    case 'quilles': return Math.round(25 * n('prog')) + 3 * Math.min(10, n('dodges')) + Math.min(20, n('avoided')) + 25 * Math.min(3, n('reached')) + Math.min(60, n('downs')) + Math.round(n('accuracy') / 4) + Math.round(n('holdT') / 4);
    case 'parkour': return Math.max(0, Math.round(20 * n('prog')) + 3 * Math.floor(n('obstacles')) + 2 * n('landings') + 5 * n('swings') + (n('finished') ? 20 + Math.max(0, Math.round(75 - n('time'))) : 0) + (n('nofall') ? 20 : 0) - 2 * n('falls'));
    // descente : arrivée (vite), distance, baffes données, voisins éjectés ; éjections subies et roues abîmées coûtent
    case 'mine': return Math.max(0, Math.round(25 * n('prog')) + (n('finished') ? 25 + Math.max(0, Math.round(90 - n('time'))) : 0) + 3 * Math.min(10, n('slaps')) + 12 * Math.min(4, n('ejects')) - 4 * Math.min(5, n('ejected')) - Math.round(5 * n('wheelDmg')));
    default: return 0;
  }
}

export class Series {
  constructor(participants, difficulty = 'normal', order = ORDER) {
    this.participants = participants.map((p) => ({ id: p.id, outfit: p.outfit, bot: !!p.bot, name: p.outfit?.name || p.id }));
    this.order = order;
    this.difficulty = difficulty; this.mi = 0; this.turn = 0; this.results = []; this.acc = null;
    this.totals = Object.fromEntries(this.participants.map((p) => [p.id, { pid: p.id, name: p.name, bot: p.bot, points: 0, rounds: [], wins: 0, elims: 0, hold: 0, thrHits: 0, dmg: 0 }]));
  }
  get mode() { return this.order[this.mi]; }
  get M() { return MODES[this.mode]; }
  get roundNo() { return this.mi + 1; }
  get done() { return this.mi >= this.order.length; }
  turnsFor(mode = this.mode) { return mode === 'pigeon' || mode === 'quilles' ? 2 : 1; }   // (Tir au pigeon : deux tours, rôles inversés)
  roundSpec() { return { mode: this.mode, players: this.participants.map((p) => ({ id: p.id, outfit: p.outfit, bot: p.bot })), difficulty: this.difficulty, turn: this.turn, mi: this.mi }; }

  // une manche (ou un tour du Tir au pigeon) est finie : 'nextTurn' (encore un tour) ou 'results' (tableau des scores)
  finishTurn(round) {
    const rk = roundRanking(round);
    if (this.turnsFor() > 1) {
      const z = this.mode === 'pigeon' ? { throws: 0, thrHits: 0, thrKos: 0, touched: 0, survived: 0, dodges: 0, surviveT: 0, dmg: 0, hits: 0, elims: 0, deaths: 0 } : { throws: 0, hits: 0, downs: 0, hitThrows: 0, holdT: 0, prog: 0, dodges: 0, reached: 0, falls: 0, dist: 0 };
      this.acc ||= Object.fromEntries(this.participants.map((p) => [p.id, { pid: p.id, name: p.name, bot: p.bot, score: 0, stats: { ...z } }]));
      for (const r of rk) { const a = this.acc[r.pid]; if (!a) continue; a.score += r.score; for (const k in a.stats) a.stats[k] += r.stats[k] || 0; a.roles = (a.roles || []).concat(r.stats.role || ''); }
      this.lastTurn = { mode: this.mode, shooters: round.players.filter((r) => round.shooters.has(r.i)).map((r) => r.name), winner: round.winner, rk, reachedBy: round.reachedBy };
      this.turn++;
      if (this.turn < this.turnsFor()) return 'nextTurn';
      const list = Object.values(this.acc).sort((a, b) => b.score - a.score || (b.stats.thrHits || b.stats.hits || 0) - (a.stats.thrHits || a.stats.hits || 0) || b.stats.dodges - a.stats.dodges);
      list.forEach((r, i) => { r.rank = i + 1; r.stats.accuracy = r.stats.throws ? Math.round(100 * (this.mode === 'pigeon' ? r.stats.thrHits : r.stats.hitThrows) / r.stats.throws) : 0; });
      return this.record(list);
    }
    return this.record(rk);
  }
  record(list) {
    const mode = this.mode;
    // les rangs ne comptent que les participants de la série pour les points (un client entré dans la bagarre décale le classement affiché, pas les points)
    let k = 0; for (const r of list) r.prank = this.totals[r.pid] ? ++k : null;
    for (const r of list) {
      // prime en dollars : la place, plus ce qu'on a fait de bien dans ce mini-jeu
      r.bonus = bountyBonus(mode, r.stats); r.points = (RANK_BOUNTY[(r.prank ?? r.rank) - 1] ?? 10) + r.bonus;
      const T = this.totals[r.pid]; if (!T) { r.points = 0; r.guest = true; continue; } T.points += r.points; T.rounds[this.mi] = { mode, rank: r.rank, points: r.points, score: r.score, stats: r.stats };
      if (r.rank === 1) T.wins++; T.elims += r.stats.elims || 0; T.hold += r.stats.hold || 0; T.thrHits += r.stats.thrHits || 0; T.dmg += r.stats.dmg || 0;
    }
    this.results[this.mi] = { mode, list };
    return 'results';
  }
  next() { this.mi++; this.turn = 0; this.acc = null; return this.done ? 'final' : 'intro'; }
  // classement général : total des points ; à égalité, manches gagnées, puis meilleur classement moyen, éliminations, contrôle, touches
  standings() {
    const avgRank = (T) => T.rounds.filter(Boolean).reduce((a, r) => a + r.rank, 0) / Math.max(1, T.rounds.filter(Boolean).length);
    const list = Object.values(this.totals).map((T) => ({ ...T, avgRank: avgRank(T) }));
    list.sort((a, b) => b.points - a.points || b.wins - a.wins || a.avgRank - b.avgRank || b.elims - a.elims || b.hold - a.hold || b.thrHits - a.thrHits || b.dmg - a.dmg);
    list.forEach((r, i) => { r.rank = i + 1; });
    return list;
  }
  // même tablée, nouvelle série
  restart() { const s = new Series(this.participants, this.difficulty, this.order); return s; }
}
