// Serveur de jeu « Baffes ivres au saloon » : parties privées entre amis, autorité serveur.
// - sert la page du jeu (dist/index.html) et un point WebSocket /ws sur le même port ;
// - chaque partie privée (« salle ») a un code et un lien d'invitation ; le créateur est l'hôte ;
// - le serveur fait tourner LA simulation (physique, IA, règles, scores) ; les joueurs n'envoient que leurs commandes
//   et reçoivent 20 fois par seconde la position de tous les corps + l'état de la partie.
// Lancer : node server/server.mjs   (port : variable PORT, 8080 par défaut)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import R from '@dimforge/rapier3d-compat';
import { Sim } from '../shared/sim/world.js';
import { npcThink } from '../shared/sim/bot.js';
import { createRound, tickRound, modeBotThink, MODES, DIFFICULTY, ARENA_OF, drawModes } from '../shared/game/modes.js';
import { Series } from '../shared/game/series.js';
import { cleanOutfit, randomOutfit, BOT_NAMES } from '../shared/game/outfit.js';
import { encodeSnapshot, humanMeta, roundSummary, cleanInput, SNAP_RATE } from '../shared/net/proto.js';

await R.init();
const DIR = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.join(DIR, '..', 'dist', 'index.html');
const PORT = +(process.env.PORT || 8080);
const MAX_PLAYERS = 8, ROOM_IDLE = 30 * 60 * 1000, RECONNECT_GRACE = 3 * 60 * 1000;
const TICK = 1 / 60;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const code = () => Array.from(crypto.randomBytes(5)).map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---------- HTTP : la page du jeu ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok ' + rooms.size + ' salle(s) ' + [...rooms.values()].map((r) => `${r.code}:${(r.cost || 0).toFixed(1)}ms`).join(' ')); }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    if (!existsSync(PAGE)) { res.writeHead(500); return res.end('dist/index.html introuvable : lancez d’abord « node build.mjs »'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(readFileSync(PAGE));
  }
  res.writeHead(404); res.end('introuvable');
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const rooms = new Map();

// ---------- Salles ----------
class Room {
  constructor(host) {
    do this.code = code(); while (rooms.has(this.code));
    this.members = []; this.hostId = host.id; this.state = 'lobby'; this.cfg = { bots: 2, difficulty: 'normal' };
    this.series = null; this.sim = null; this.round = null; this.phaseT = 0; this.seq = 0; this.lastActive = Date.now();
    rooms.set(this.code, this);
  }
  get host() { return this.members.find((m) => m.id === this.hostId); }
  send(m, msg) { if (m.ws && m.ws.readyState === 1) m.ws.send(typeof msg === 'string' || msg instanceof ArrayBuffer ? msg : JSON.stringify(msg)); }
  broadcast(msg) { const s = msg instanceof ArrayBuffer ? msg : JSON.stringify(msg); for (const m of this.members) this.send(m, s); }
  lobbyInfo() { return { t: 'lobby', code: this.code, host: this.hostId, state: this.state, cfg: this.cfg, members: this.members.map((m) => ({ id: m.id, name: m.outfit.name, outfit: m.outfit, ready: m.ready, connected: !!m.ws })) }; }
  pushLobby() { this.broadcast(this.lobbyInfo()); }
  // l'hôte s'en va : le plus ancien joueur encore là devient l'hôte
  fixHost() { if (!this.host?.ws) { const n = this.members.find((m) => m.ws); if (n) this.hostId = n.id; } }

  // ----- série -----
  startSeries() {
    const humans = this.members.filter((m) => m.ws);
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const bots = Array.from({ length: Math.max(0, Math.min(MAX_PLAYERS - humans.length, this.cfg.bots)) }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, names[i % names.length]) }));
    // trois épreuves tirées au hasard parmi les sept, comme en solo
    this.series = new Series([...humans.map((m) => ({ id: m.id, outfit: m.outfit, bot: false })), ...bots], this.cfg.difficulty, process.env.MODES ? process.env.MODES.split(',') : drawModes(3));   // (MODES=lasso,joute,… : épreuves imposées, pour tester)
    this.state = 'game'; this.phase('intro', 8);
    log(`salle ${this.code} : série lancée (${humans.length} joueur(s), ${bots.length} IA)`);
  }
  phase(name, dur, extra = {}) {
    this.ph = name; this.phaseT = dur;
    this.broadcast({ t: 'phase', phase: name, dur, series: this.seriesInfo(), ...extra });
  }
  seriesInfo() {
    const S = this.series; if (!S) return null;
    return { mi: S.mi, mode: S.mode, turn: S.turn, participants: S.participants.map((p) => ({ ...p, outfit: { ...p.outfit, photo: null } })), results: S.results, totals: S.totals, standings: S.standings(), lastTurn: S.lastTurn ? { shooters: S.lastTurn.shooters, winner: S.lastTurn.winner, rk: S.lastTurn.rk } : null, done: S.done };
  }
  startRound() {
    const spec = { ...this.series.roundSpec(), lite: true }, seed = this.seed = 1 + Math.floor(Math.random() * 2e9); this.spec = spec;
    this.sim = new Sim(R, { arena: ARENA_OF[spec.mode] }); this.round = createRound(this.sim, R, { ...spec, rng: seeded(seed) });
    // à partir d'ici, ce qui apparaît ou disparaît est signalé aux joueurs
    this.sim.netTrack = true; this.sim.netSpawn = []; this.sim.netRemove = [];
    this.lastSent = new Map(); this.fullT = 0; this.snapT = 0; this.evIdx = 0; this.overT = null;
    this.ph = 'play';
    const pidIndex = Object.fromEntries(this.round.players.map((r) => [r.pid, r.h.index]));
    this.broadcast({ t: 'round', spec, seed, pidIndex, series: this.seriesInfo() });
  }
  // ----- une image de jeu (60 par seconde) -----
  tick() {
    if (this.state !== 'game') return;
    if (this.ph !== 'play') {
      this.phaseT -= TICK;
      if (this.phaseT <= 0) {
        if (this.ph === 'intro' || this.ph === 'turn') this.startRound();
        else if (this.ph === 'results') this.advance();
      }
      return;
    }
    const sim = this.sim, round = this.round;
    for (const r of round.players) {
      const m = !r.bot && this.members.find((x) => x.id === r.pid);
      // joueur connecté : ses commandes ; déconnecté : une IA le remplace le temps qu'il revienne
      if (m && m.ws) { Object.assign(r.h.input, m.input || {}); r.h.aimAssist = false; r.h.manualGetup = true; m.input && (m.input.shove = null); }
      else { r.h.manualGetup = false; r.h.aimAssist = undefined; if (!r.h.bot) r.h.bot = { mode: 'approach', t: 0, charge: 0.5, side: 'slapL', wait: 1, aggro: 0.7, startT: sim.time, ...(r.botInit || {}) }; modeBotThink(r.h, sim, round, TICK); }
    }
    for (const h of round.crowd || []) npcThink(h, sim, TICK, Math.random, null);
    sim.musicT = sim.time;
    const t0 = performance.now(); sim.tick(TICK); tickRound(round, sim, TICK); this.cost = 0.98 * (this.cost || 0) + 0.02 * (performance.now() - t0);
    this.snapT += TICK; this.fullT += TICK;
    if (this.snapT >= 1 / SNAP_RATE) { this.snapT = 0; this.snapshot(); }
    if (round.over) { this.overT = (this.overT ?? 0) + TICK; if (this.overT > 2.8) { const res = this.series.finishTurn(round); this.sim = null; if (res === 'nextTurn') this.phase('turn', 6); else this.phase('results', 20); } }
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
    this.broadcast(meta); this.broadcast(buf);
  }
  advance() {
    const r = this.series.next();
    if (r === 'final') { this.ph = 'final'; this.phase('final', 1e9); }
    else this.phase('intro', 8);
  }
  backToLobby() { this.state = 'lobby'; this.series = null; this.sim = null; this.round = null; for (const m of this.members) m.ready = false; this.broadcast({ t: 'phase', phase: 'lobby' }); this.pushLobby(); }
}

// ---------- Connexions ----------
wss.on('connection', (ws) => {
  let me = null, room = null;
  const reply = (msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  ws.on('message', (data, isBinary) => {
    if (isBinary) return;
    let msg; try { msg = JSON.parse(data.toString()); } catch (_) { return; }
    if (room) room.lastActive = Date.now();
    switch (msg.t) {
      case 'create': {
        me = { id: 'j' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), outfit: cleanOutfit(msg.outfit), ready: false, ws, input: null };
        room = new Room(me); room.members.push(me);
        reply({ t: 'welcome', you: { id: me.id, token: me.token }, code: room.code }); room.pushLobby(); log(`salle ${room.code} créée par ${me.outfit.name}`); break;
      }
      case 'join': {
        const r = rooms.get(String(msg.code || '').toUpperCase());
        if (!r) return reply({ t: 'error', error: 'Cette partie n’existe plus (lien expiré ?).' });
        // reconnexion : même jeton -> même place (même personnage s'il est en pleine partie)
        const back = msg.token && r.members.find((m) => m.token === msg.token);
        if (back) { if (back.ws && back.ws !== ws) try { back.ws.close(); } catch (_) {} back.ws = ws; me = back; room = r; if (msg.outfit && r.state === 'lobby') me.outfit = cleanOutfit(msg.outfit); }
        else {
          if (r.members.length >= MAX_PLAYERS) return reply({ t: 'error', error: 'La partie est complète (8 joueurs).' });
          if (r.state !== 'lobby') return reply({ t: 'error', error: 'Une série est en cours : attends la fin pour rejoindre.' });
          me = { id: 'j' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), outfit: cleanOutfit(msg.outfit), ready: false, ws, input: null }; room = r; r.members.push(me);
        }
        room.fixHost();
        reply({ t: 'welcome', you: { id: me.id, token: me.token }, code: room.code }); room.pushLobby();
        // en pleine partie : on renvoie de quoi reprendre (manche en cours, phase)
        if (room.state === 'game') {
          if (room.ph === 'play' && room.round) reply({ t: 'round', spec: room.spec, seed: room.seed, resync: true, series: room.seriesInfo(), pidIndex: Object.fromEntries(room.round.players.map((r2) => [r2.pid, r2.h.index])), props: room.sim.props.filter((o) => !o.removed).map((o) => ({ nid: o.nid, def: o.def || null })) });
          else reply({ t: 'phase', phase: room.ph, dur: room.phaseT, series: room.seriesInfo() });
        }
        log(`salle ${room.code} : ${me.outfit.name} ${back ? 'revient' : 'arrive'}`); break;
      }
      case 'outfit': if (me && room?.state === 'lobby') { me.outfit = cleanOutfit(msg.outfit); room.pushLobby(); } break;
      case 'ready': if (me && room?.state === 'lobby') { me.ready = !!msg.ready; room.pushLobby(); } break;
      case 'cfg': if (me && room && room.hostId === me.id && room.state === 'lobby') { room.cfg = { bots: Math.max(0, Math.min(7, +msg.cfg?.bots || 0)), difficulty: DIFFICULTY[msg.cfg?.difficulty] ? msg.cfg.difficulty : 'normal' }; room.pushLobby(); } break;
      case 'start': if (me && room && room.hostId === me.id && room.state === 'lobby') {
        const humans = room.members.filter((m) => m.ws);
        if (humans.some((m) => !m.ready && m !== me)) return reply({ t: 'error', error: 'Tout le monde n’est pas prêt.' });
        if (humans.length + room.cfg.bots < 2) return reply({ t: 'error', error: 'Il faut au moins deux participants (ajoute des IA).' });
        room.startSeries(); } break;
      case 'next': if (me && room && room.hostId === me.id && room.state === 'game' && room.ph === 'results') room.advance(); break;
      case 'again': if (me && room && room.hostId === me.id && room.state === 'game' && room.ph === 'final') room.startSeries(); break;
      case 'lobby': if (me && room && room.hostId === me.id && room.state === 'game') room.backToLobby(); break;
      case 'input': if (me) me.input = cleanInput(msg.i); break;
      case 'ping': reply({ t: 'pong', c: msg.c }); break;
      case 'leave': if (me && room) { room.members = room.members.filter((m) => m !== me); room.fixHost(); room.pushLobby(); me = null; } break;
    }
  });
  ws.on('close', () => { if (me && me.ws === ws) { me.ws = null; me.leftAt = Date.now(); room?.fixHost(); room?.pushLobby(); log(`salle ${room?.code} : ${me.outfit.name} déconnecté`); } });
});

// ---------- Boucle : 60 images/s pour toutes les salles ----------
let last = performance.now(), acc = 0;
setInterval(() => {
  const now = performance.now(); acc += Math.min(0.25, (now - last) / 1000); last = now;
  while (acc >= TICK) { acc -= TICK; for (const r of rooms.values()) try { r.tick(); } catch (e) { log('erreur salle', r.code, e.stack || e); r.backToLobby(); } }
}, 5);
// ménage : joueurs partis depuis longtemps (dans le lobby), salles abandonnées
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.state === 'lobby') { const before = r.members.length; r.members = r.members.filter((m) => m.ws || now - (m.leftAt || now) < RECONNECT_GRACE); if (r.members.length !== before) { r.fixHost(); r.pushLobby(); } }
    if (!r.members.some((m) => m.ws) && now - r.lastActive > ROOM_IDLE) { rooms.delete(r.code); log(`salle ${r.code} fermée (inactive)`); }
  }
}, 10000);

server.listen(PORT, () => log(`serveur prêt : http://localhost:${PORT}  (WebSocket /ws)`));
