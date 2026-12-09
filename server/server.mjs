// Serveur de jeu BANJOS : parties privées entre amis.
// - sert la page du jeu (dist/index.html) et un point WebSocket /ws sur le même port ;
// - chaque partie privée (« salle ») a un code et un lien d'invitation ; le créateur est l'hôte ;
// - la partie tourne dans le navigateur de l'HÔTE (comme en solo) ; le serveur relaie : commandes des invités → hôte,
//   positions et état de la partie de l'hôte → invités (20 fois par seconde).
// Lancer : node server/server.mjs   (port : variable PORT, 8080 par défaut)
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { DIFFICULTY, ALL_MODES } from '../shared/game/modes.js';
import { cleanOutfit } from '../shared/game/outfit.js';
import { cleanInput } from '../shared/net/proto.js';
const DIR = path.dirname(fileURLToPath(import.meta.url));
const PAGE = path.join(DIR, '..', 'dist', 'index.html');
const PORT = +(process.env.PORT || 8080);
const MAX_PLAYERS = 8, ROOM_IDLE = 30 * 60 * 1000, RECONNECT_GRACE = 3 * 60 * 1000;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const code = () => Array.from(crypto.randomBytes(5)).map((b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

// ---------- HTTP : la page du jeu ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok ' + rooms.size + ' salle(s) ' + [...rooms.values()].map((r) => `${r.code}:${r.state}`).join(' ')); }
  if (url.pathname === '/' || url.pathname === '/index.html') {
    if (!existsSync(PAGE)) { res.writeHead(500); return res.end('dist/index.html introuvable : lancez d’abord « node build.mjs »'); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(readFileSync(PAGE));
  }
  res.writeHead(404); res.end('introuvable');
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const rooms = new Map();

// ---------- Salles ----------
// Le serveur ne calcule RIEN : c'est le navigateur de l'hôte qui fait tourner la partie (shared/net/gamehost.js).
// Ici : salon d'attente, codes, reconnexion, et relais (commandes des invités → hôte ; instantanés de l'hôte → invités).
// Un hébergement gratuit (0,1 processeur) suffit donc, quel que soit le nombre de salles.
class Room {
  constructor(host) {
    do this.code = code(); while (rooms.has(this.code));
    this.members = []; this.hostId = host.id; this.state = 'lobby'; this.cfg = { bots: 2, difficulty: 'normal', modes: ['?', '?', '?'] }; this.lastActive = Date.now();
    rooms.set(this.code, this);
  }
  get host() { return this.members.find((m) => m.id === this.hostId); }
  send(m, msg) { if (m.ws && m.ws.readyState === 1) m.ws.send(typeof msg === 'string' || msg instanceof ArrayBuffer || Buffer.isBuffer(msg) ? msg : JSON.stringify(msg)); }
  broadcast(msg, except) { const s = typeof msg === 'string' || Buffer.isBuffer(msg) ? msg : JSON.stringify(msg); for (const m of this.members) if (m !== except) this.send(m, s); }
  lobbyInfo() { return { t: 'lobby', code: this.code, host: this.hostId, state: this.state, cfg: this.cfg, members: this.members.map((m) => ({ id: m.id, name: m.outfit.name, outfit: m.outfit, ready: m.ready, connected: !!m.ws })) }; }
  pushLobby() { this.broadcast(this.lobbyInfo()); }
  // l'hôte s'en va : le plus ancien joueur encore là devient l'hôte (en pleine série, la partie s'arrête : elle tournait chez lui)
  fixHost() {
    if (this.host?.ws) return;
    const n = this.members.find((m) => m.ws); if (!n) return;
    const wasGame = this.state === 'game'; this.hostId = n.id;
    if (wasGame) { this.backToLobby(); this.broadcast({ t: 'error', error: 'L’hôte a quitté : la série est interrompue.' }); }
  }
  startSeries() {
    this.state = 'game';
    const humans = this.members.filter((m) => m.ws);
    this.send(this.host, { t: 'hostStart', members: humans.map((m) => ({ id: m.id, outfit: m.outfit, connected: true })), cfg: this.cfg, modes: process.env.MODES ? process.env.MODES.split(',') : this.cfg.modes || null });   // (MODES=lasso,joute,… : épreuves imposées)
    log(`salle ${this.code} : série lancée chez l'hôte (${humans.length} joueur(s), ${this.cfg.bots} IA)`);
  }
  backToLobby() { this.state = 'lobby'; for (const m of this.members) m.ready = false; this.broadcast({ t: 'phase', phase: 'lobby' }); this.pushLobby(); }
}

// ---------- Connexions ----------
wss.on('connection', (ws) => {
  let me = null, room = null;
  const reply = (msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  ws.on('message', (data, isBinary) => {
    // instantané binaire de l'hôte → tous les invités
    if (isBinary) { if (room && me && room.hostId === me.id && room.state === 'game') { room.lastActive = Date.now(); room.broadcast(data, me); } return; }
    let msg; try { msg = JSON.parse(data.toString()); } catch (_) { return; }
    if (room) room.lastActive = Date.now();
    switch (msg.t) {
      case 'create': {
        me = { id: 'j' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), outfit: cleanOutfit(msg.outfit), ready: false, ws };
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
          me = { id: 'j' + crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), outfit: cleanOutfit(msg.outfit), ready: false, ws }; room = r; r.members.push(me);
        }
        room.fixHost();
        reply({ t: 'welcome', you: { id: me.id, token: me.token }, code: room.code }); room.pushLobby();
        // en pleine partie : l'hôte lui renvoie de quoi reprendre (manche en cours, phase)
        if (room.state === 'game' && me.id !== room.hostId) room.send(room.host, { t: 'resync', id: me.id });
        log(`salle ${room.code} : ${me.outfit.name} ${back ? 'revient' : 'arrive'}`); break;
      }
      case 'outfit': if (me && room?.state === 'lobby') { me.outfit = cleanOutfit(msg.outfit); room.pushLobby(); } break;
      case 'ready': if (me && room?.state === 'lobby') { me.ready = !!msg.ready; room.pushLobby(); } break;
      case 'cfg': if (me && room && room.hostId === me.id && room.state === 'lobby') { room.cfg = { bots: Math.max(0, Math.min(7, +msg.cfg?.bots || 0)), difficulty: DIFFICULTY[msg.cfg?.difficulty] ? msg.cfg.difficulty : 'normal', modes: [0, 1, 2].map((i) => (ALL_MODES.includes(msg.cfg?.modes?.[i]) ? msg.cfg.modes[i] : '?')) }; room.pushLobby(); } break;
      case 'start': if (me && room && room.hostId === me.id && room.state === 'lobby') {
        const humans = room.members.filter((m) => m.ws);
        if (humans.some((m) => !m.ready && m !== me)) return reply({ t: 'error', error: 'Tout le monde n’est pas prêt.' });
        if (humans.length + room.cfg.bots < 2) return reply({ t: 'error', error: 'Il faut au moins deux participants (ajoute des IA).' });
        room.startSeries(); } break;
      case 'lobby': if (me && room && room.hostId === me.id && room.state === 'game') room.backToLobby(); break;
      // message de l'hôte pour tous (to absent) ou pour un joueur (s : déjà en JSON, relayé tel quel)
      case 'relay': if (me && room && room.hostId === me.id && typeof msg.s === 'string') { if (msg.to) { const m = room.members.find((x) => x.id === msg.to); if (m) room.send(m, msg.s); } else room.broadcast(msg.s, me); } break;
      // commandes d'un invité → l'hôte (nettoyées ici)
      case 'input': if (me && room && room.state === 'game' && me.id !== room.hostId) room.send(room.host, { t: 'input', from: me.id, i: cleanInput(msg.i) }); break;
      case 'ping': reply({ t: 'pong', c: msg.c }); break;
      case 'leave': if (me && room) { room.members = room.members.filter((m) => m !== me); room.fixHost(); room.pushLobby(); me = null; } break;
    }
  });
  ws.on('close', () => { if (me && me.ws === ws) { me.ws = null; me.leftAt = Date.now(); room?.fixHost(); room?.pushLobby(); log(`salle ${room?.code} : ${me.outfit.name} déconnecté`); } });
});

// ménage : joueurs partis depuis longtemps (dans le lobby), salles abandonnées
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.state === 'lobby') { const before = r.members.length; r.members = r.members.filter((m) => m.ws || now - (m.leftAt || now) < RECONNECT_GRACE); if (r.members.length !== before) { r.fixHost(); r.pushLobby(); } }
    if (!r.members.some((m) => m.ws) && now - r.lastActive > ROOM_IDLE) { rooms.delete(r.code); log(`salle ${r.code} fermée (inactive)`); }
  }
}, 10000);

server.listen(PORT, () => log(`serveur prêt : http://localhost:${PORT}  (WebSocket /ws)`));
