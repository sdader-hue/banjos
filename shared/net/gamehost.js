// Partie en ligne calculée par l'HÔTE (son navigateur), comme une partie solo.
// Le serveur ne fait que le salon d'attente et le relais des messages : l'offre gratuite d'un hébergeur (0,1 processeur)
// ne peut pas faire tourner la physique, alors que n'importe quel téléphone le peut (c'est ce que fait le solo).
// L'hôte reçoit les commandes des invités (relayées par le serveur), fait tourner la simulation à 60 images/s et envoie
// 20 fois par seconde la position de tous les corps + l'état de la partie. Il s'affiche lui-même par le même chemin que
// les invités (boucle locale), ce qui évite deux façons de dessiner.
import { Sim } from '../sim/world.js';
import { npcThink } from '../sim/bot.js';
import { createRound, tickRound, modeBotThink, ARENA_OF, drawModes, fillModes } from '../game/modes.js';
import { Series } from '../game/series.js';
import { randomOutfit, BOT_NAMES } from '../game/outfit.js';
import { encodeSnapshot, humanMeta, roundSummary, SNAP_RATE } from './proto.js';

export const TICK = 1 / 60;
const MAX_PLAYERS = 8;
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

export class GameHost {
  // out(msg, to) : msg (objet ou ArrayBuffer) à tous (to absent) ou à un joueur ; ctl(msg) : message pour le serveur lui-même
  constructor({ R, hostId, members, cfg, modes, out, ctl }) {
    Object.assign(this, { R, hostId, cfg, modes, out, ctl });
    this.members = members.map((m) => ({ id: m.id, outfit: m.outfit, connected: m.connected !== false, input: null }));
    this.series = null; this.sim = null; this.round = null; this.ph = null; this.phaseT = 0; this.seq = 0; this.dead = false;
  }
  setMembers(list) { for (const l of list) { const m = this.members.find((x) => x.id === l.id); if (m) m.connected = !!l.connected; } }
  setInput(id, input) { const m = this.members.find((x) => x.id === id); if (m) m.input = input; }
  stop() { this.dead = true; this.sim = null; this.round = null; }

  // ----- série -----
  startSeries() {
    const humans = this.members.filter((m) => m.connected);
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const bots = Array.from({ length: Math.max(0, Math.min(MAX_PLAYERS - humans.length, this.cfg.bots)) }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, names[i % names.length]) }));
    // trois épreuves tirées au hasard parmi les sept, comme en solo (le serveur peut les imposer : MODES=…)
    this.series = new Series([...humans.map((m) => ({ id: m.id, outfit: m.outfit, bot: false })), ...bots], this.cfg.difficulty, this.modes?.length ? fillModes(this.modes, 3) : drawModes(3));
    this.phase('intro', 8);
  }
  phase(name, dur, extra = {}) { this.ph = name; this.phaseT = dur; this.out({ t: 'phase', phase: name, dur, series: this.seriesInfo(), ...extra }); }
  seriesInfo() {
    const S = this.series; if (!S) return null;
    return { mi: S.mi, mode: S.mode, turn: S.turn, participants: S.participants.map((p) => ({ ...p, outfit: { ...p.outfit, photo: null } })), results: S.results, totals: S.totals, standings: S.standings(), lastTurn: S.lastTurn ? { shooters: S.lastTurn.shooters, winner: S.lastTurn.winner, rk: S.lastTurn.rk } : null, done: S.done };
  }
  pidIndex() { return Object.fromEntries(this.round.players.map((r) => [r.pid, r.h.index])); }
  startRound() {
    const spec = { ...this.series.roundSpec(), lite: true }, seed = this.seed = 1 + Math.floor(Math.random() * 2e9); this.spec = spec;
    this.sim = new Sim(this.R, { arena: ARENA_OF[spec.mode] }); this.round = createRound(this.sim, this.R, { ...spec, rng: seeded(seed) });
    // à partir d'ici, ce qui apparaît ou disparaît est signalé aux joueurs
    this.sim.netTrack = true; this.sim.netSpawn = []; this.sim.netRemove = [];
    this.lastSent = new Map(); this.fullT = 0; this.snapT = 0; this.overT = null; this.ph = 'play';
    this.out({ t: 'round', spec, seed, pidIndex: this.pidIndex(), series: this.seriesInfo() });
  }
  // un joueur revient en pleine partie (coupure réseau) : de quoi reprendre
  resync(id) {
    if (!this.series) return;
    if (this.ph === 'play' && this.round) this.out({ t: 'round', spec: this.spec, seed: this.seed, resync: true, series: this.seriesInfo(), pidIndex: this.pidIndex(), props: this.sim.props.filter((o) => !o.removed).map((o) => ({ nid: o.nid, def: o.def || null })) }, id);
    else this.out({ t: 'phase', phase: this.ph, dur: this.phaseT, series: this.seriesInfo() }, id);
  }
  // ----- une image de jeu -----
  tick() {
    if (this.dead || !this.series) return;
    if (this.ph !== 'play') {
      this.phaseT -= TICK;
      if (this.phaseT <= 0) { if (this.ph === 'intro' || this.ph === 'turn') this.startRound(); else if (this.ph === 'results') this.advance(); }
      return;
    }
    const sim = this.sim, round = this.round;
    for (const r of round.players) {
      const m = !r.bot && this.members.find((x) => x.id === r.pid);
      // joueur connecté : ses commandes ; déconnecté : une IA le remplace le temps qu'il revienne
      if (m && m.connected) { Object.assign(r.h.input, m.input || {}); r.h.aimAssist = false; r.h.manualGetup = true; if (m.input) m.input.shove = null; }
      else { r.h.manualGetup = false; r.h.aimAssist = undefined; if (!r.h.bot) r.h.bot = { mode: 'approach', t: 0, charge: 0.5, side: 'slapL', wait: 1, aggro: 0.7, startT: sim.time, ...(r.botInit || {}) }; modeBotThink(r.h, sim, round, TICK); }
    }
    for (const h of round.crowd || []) npcThink(h, sim, TICK, Math.random, null);
    sim.musicT = sim.time;
    const t0 = performance.now(); sim.tick(TICK); tickRound(round, sim, TICK); this.cost = 0.98 * (this.cost || 0) + 0.02 * (performance.now() - t0);
    this.snapT += TICK; this.fullT += TICK;
    if (this.snapT >= 1 / SNAP_RATE) { this.snapT = 0; this.snapshot(); }
    if (round.over) { this.overT = (this.overT ?? 0) + TICK; if (this.overT > 2.8) { const res = this.series.finishTurn(round); this.sim = null; this.round = null; if (res === 'nextTurn') this.phase('turn', 6); else this.phase('results', 20); } }
  }
  snapshot() {
    const sim = this.sim, full = this.fullT > 3; if (full) this.fullT = 0;
    const buf = encodeSnapshot(sim, ++this.seq, full, this.lastSent);
    const evs = sim.events.splice(0).filter((e) => !['propAdd', 'refill', 'grab'].includes(e.type)).map((e) => { const o = { ...e }; delete o._r; delete o._seen; delete o.chain; return o; });
    const sp = sim.netSpawn.splice(0).filter((o) => !o.removed).map((o) => ({ nid: o.nid, def: { ...o.def, pos: o.rb.translation(), q: o.rb.rotation() }, ammo: !!o.ammo }));
    const rm = sim.netRemove.splice(0);
    const meta = { t: 'state', seq: this.seq, h: sim.humans.map(humanMeta), ev: evs, sp, rm, mt: +sim.musicT.toFixed(2) };
    if (this.seq % 4 === 0 || this.round.over) meta.rs = roundSummary(this.round);
    // (l'ordre compte : les objets créés doivent exister chez le client avant l'instantané qui les déplace)
    this.out(meta); this.out(buf);
  }
  advance() { const r = this.series.next(); if (r === 'final') this.phase('final', 1e9); else this.phase('intro', 8); }
  // commandes de l'hôte (écran des résultats, fin de série)
  cmd(t) {
    if (t === 'next' && this.ph === 'results') this.advance();
    else if (t === 'again' && this.ph === 'final') this.startSeries();
    else if (t === 'lobby') { this.stop(); this.ctl({ t: 'lobby' }); }
  }
}
