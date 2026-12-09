// Client réseau sans affichage : crée une partie, ajoute des IA, lance la série, mesure le débit et le temps serveur
import WebSocket from 'ws';
const url = process.env.URL || 'ws://127.0.0.1:8080/ws';
const ws = new WebSocket(url); let bytes = 0, snaps = 0, states = 0, phase = '', t0 = Date.now(), lastT = 0;
ws.on('open', () => ws.send(JSON.stringify({ t: 'create', outfit: { name: 'Robot' } })));
ws.on('message', (d, bin) => { bytes += d.length; if (bin) { snaps++; return; } const m = JSON.parse(d.toString());
  if (m.t === 'lobby' && m.state === 'lobby' && !phase) { phase = 'lobby'; ws.send(JSON.stringify({ t: 'cfg', cfg: { bots: +(process.env.BOTS || 3), difficulty: 'normal' } })); setTimeout(() => ws.send(JSON.stringify({ t: 'start' })), 300); }
  if (m.t === 'phase') { phase = m.phase; console.log('phase', m.phase, m.series?.mode); if (m.phase === 'results') ws.send(JSON.stringify({ t: 'next' })); }
  if (m.t === 'round') { console.log('manche', m.spec.mode, 'tour', m.spec.turn); t0 = Date.now(); bytes = 0; snaps = 0; }
  if (m.t === 'state') { states++; if (m.rs) lastT = m.rs.t; } });
setInterval(async () => { const s = (Date.now() - t0) / 1000; const h = await (await fetch(url.replace('ws', 'http').replace('/ws', '/health'))).text();
  console.log(`  ${s.toFixed(0)} s réels · temps de jeu ${lastT.toFixed(1)} s · ${(bytes / 1024 / s).toFixed(0)} Ko/s · ${(snaps / s).toFixed(1)} instantanés/s · ${h}`); }, 5000);
setTimeout(() => process.exit(0), +(process.env.T || 30) * 1000);
