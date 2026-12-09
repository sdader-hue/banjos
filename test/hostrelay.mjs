// Partie en ligne « calculée par l'hôte » sans navigateur : un hôte Node (GameHost) + un invité, via le serveur relais.
// Mesure ce que reçoit l'invité (instantanés/s, débit) et le coût de calcul chez l'hôte. Lancer d'abord : npm start
// Usage : node test/hostrelay.mjs [ia=3] [secondes=30]
import R from '@dimforge/rapier3d-compat';
import WebSocket from 'ws';
import { GameHost, TICK } from '../shared/net/gamehost.js';
await R.init();
const URL = process.env.URL || 'ws://127.0.0.1:8080/ws', BOTS = +(process.argv[2] || 3), SECS = +(process.argv[3] || 30);
const open = () => new Promise((ok) => { const ws = new WebSocket(URL); ws.on('open', () => ok(ws)); });
const H = await open(), G = await open(); let code, hostId, gh, guestId;
const stats = { snaps: 0, bytes: 0, states: 0, phases: [] };
const send = (ws, m) => ws.send(JSON.stringify(m));
H.on('message', (d, bin) => { if (bin) return; const m = JSON.parse(d.toString());
  if (m.t === 'welcome') { code = m.code; hostId = m.you.id; send(G, { t: 'join', code, outfit: { name: 'Invité' } }); }
  if (m.t === 'hostStart') { gh = new GameHost({ R, hostId, members: m.members, cfg: m.cfg, modes: m.modes, out: (msg, to) => { if (msg instanceof ArrayBuffer) return H.send(Buffer.from(msg)); const s = JSON.stringify(msg); if (to !== hostId) H.send(JSON.stringify({ t: 'relay', to, s })); }, ctl: (msg) => send(H, msg) }); gh.startSeries(); }
  if (m.t === 'input') gh?.setInput(m.from, m.i); });
G.on('message', (d, bin) => { if (bin) { stats.snaps++; stats.bytes += d.length; return; } const m = JSON.parse(d.toString());
  if (m.t === 'welcome') { guestId = m.you.id; send(G, { t: 'ready', ready: true }); setTimeout(() => { send(H, { t: 'cfg', cfg: { bots: BOTS, difficulty: 'normal' } }); setTimeout(() => send(H, { t: 'start' }), 300); }, 300); }
  if (m.t === 'state') { stats.states++; stats.bytes += d.length; } if (m.t === 'phase' || m.t === 'round') stats.phases.push((m.phase || 'manche ' + m.spec.mode)); if (m.t === 'error') console.log('erreur', m.error); });
send(H, { t: 'create', outfit: { name: 'Hôte' } });
// boucle de l'hôte à 60 images/s ; l'invité envoie des commandes
let last = performance.now(), acc = 0; const t0 = Date.now(); let lastS = 0, lastB = 0;
setInterval(() => { const now = performance.now(); acc += Math.min(0.2, (now - last) / 1000); last = now; while (acc >= TICK) { acc -= TICK; gh?.tick(); } }, 4);
setInterval(() => send(G, { t: 'input', i: { mx: 0, mz: 1, run: true } }), 33);
const iv = setInterval(() => { const s = (Date.now() - t0) / 1000;
  console.log(`${s.toFixed(0)} s · invité : ${((stats.snaps - lastS) / 5).toFixed(1)} instantanés/s, ${((stats.bytes - lastB) / 5 / 1024).toFixed(0)} Ko/s · hôte : ${(gh?.cost || 0).toFixed(1)} ms/image · ${gh?.round ? gh.round.mode + ' t=' + gh.round.t.toFixed(1) : gh?.ph}`); lastS = stats.snaps; lastB = stats.bytes;
  if (s >= SECS) { clearInterval(iv); console.log('étapes reçues :', stats.phases.join(' → ')); process.exit(0); } }, 5000);
