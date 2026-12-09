import { cleanInput } from '../shared/net/proto.js';
// Connexion au serveur de jeu (WebSocket) : création / rejoindre une partie privée, reconnexion automatique.
export function defaultServer() {
  try { const saved = localStorage.getItem('baffes.server'); if (saved) return saved; } catch (_) {}
  // page servie par le serveur de jeu lui-même : même adresse
  if (/^https?:$/.test(location.protocol) && !/claude\.ai|claudeusercontent|anthropic/.test(location.host)) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  return '';
}
export function saveServer(url) { try { localStorage.setItem('baffes.server', url); } catch (_) {} }
const tokKey = (code) => 'baffes.net.' + code;
export function savedToken(code) { try { return localStorage.getItem(tokKey(code)); } catch (_) { return null; } }

export class NetClient {
  constructor(url, handlers) {
    this.url = url; this.h = handlers; this.closed = false; this.retries = 0; this.code = null; this.token = null; this.outfit = null;
    this.open();
  }
  open() {
    let ws; try { ws = new WebSocket(this.url); } catch (e) { this.h.error?.('Adresse du serveur invalide.'); return; }
    this.ws = ws; ws.binaryType = 'arraybuffer';
    ws.onopen = () => { this.retries = 0; this.h.open?.(); if (this.code && this.token) this.send({ t: 'join', code: this.code, token: this.token, outfit: this.outfit }); else this.pending?.(); this.pending = null; };
    ws.onmessage = (e) => {
      if (e.data instanceof ArrayBuffer) return this.h.snap?.(e.data);
      let m; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.t === 'welcome') { this.code = m.code; this.token = m.you.token; this.you = m.you; try { localStorage.setItem(tokKey(m.code), m.you.token); } catch (_) {} }
      this.h[m.t]?.(m);
    };
    ws.onclose = () => {
      if (this.closed) return;
      // coupure : on réessaie pendant ~2 minutes (on retrouve sa place grâce au jeton)
      if (this.code && this.retries < 60) { this.retries++; this.h.reconnecting?.(this.retries); setTimeout(() => !this.closed && this.open(), 2000); }
      else this.h.close?.();
    };
    ws.onerror = () => { if (!this.code) this.h.error?.('Impossible de joindre le serveur de jeu à cette adresse.'); };
  }
  send(m) {
    // hôte : ses propres commandes vont directement à la partie qu'il fait tourner (pas d'aller-retour par le serveur)
    if (this.local) { if (m.t === 'input') return this.local.setInput(this.you.id, cleanInput(m.i)); if (m.t === 'next' || m.t === 'again') return this.local.cmd(m.t); if (m.t === 'lobby') return this.local.cmd('lobby'); }
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  sendRaw(data) { if (this.ws && this.ws.readyState === 1) this.ws.send(data); }
  create(outfit) { this.outfit = outfit; const go = () => this.send({ t: 'create', outfit }); if (this.ws.readyState === 1) go(); else this.pending = go; }
  join(code, outfit) { this.outfit = outfit; const go = () => this.send({ t: 'join', code, outfit, token: savedToken(code) }); if (this.ws.readyState === 1) go(); else this.pending = go; }
  close() { this.closed = true; try { this.send({ t: 'leave' }); this.ws.close(); } catch (_) {} }
}
