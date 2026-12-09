// Son du saloon : la musique des deux banjos (le morceau fourni, en boucle, spatialisé sur chaque musicien)
// et tous les bruitages synthétisés en direct (WebAudio), placés dans l'espace et dosés selon la force et la distance.
import { BANJO } from '../shared/sim/banjo_env.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export class SoundEngine {
  constructor() { this.ctx = null; this.ready = false; this.voices = 0; this.music = null; this.musicVol = 1.6; this.sfxVol = 0.9; this.enabled = true; }

  // à appeler sur un geste de l'utilisateur (clic, touche) : les navigateurs bloquent le son avant
  init(mp3Base64) {
    this.unlockMobile();
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    let ctx; try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
    this.ctx = ctx;
    // le navigateur peut suspendre le son (onglet en arrière-plan, casque débranché, Safari « interrupted ») : on relance dès que possible
    ctx.onstatechange = () => { if (ctx.state !== 'running' && document.visibilityState === 'visible') ctx.resume().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ctx.state !== 'running') ctx.resume().catch(() => {}); });
    setInterval(() => { if (ctx.state === 'suspended' && document.visibilityState === 'visible') ctx.resume().catch(() => {}); }, 1000);
    // chaîne de sortie : compresseur doux (les grosses bagarres ne saturent pas), réverbération courte de salle en bois
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = this.makeRoomIR(1.1); this.revGain = ctx.createGain(); this.revGain.gain.value = 0.22;
    this.reverb.connect(this.revGain); this.revGain.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.sfxVol; this.sfxBus.connect(this.master); this.sfxBus.connect(this.reverb);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol; this.musicBus.connect(this.master);
    const mSend = ctx.createGain(); mSend.gain.value = 0.35; this.musicBus.connect(mSend); mSend.connect(this.reverb);
    this.noise = this.makeNoise(2);
    this.ready = true;
    if (mp3Base64) this.loadMusic(mp3Base64);
  }
  // iPhone / iPad : le son Web Audio suit le bouton « silencieux » et démarre suspendu ; on passe la session audio en
  // lecture (comme un lecteur de musique) et on joue un petit son muet dans un élément <audio> lors du premier geste
  unlockMobile() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this._silent) { if (this._silent.paused) this._silent.play().catch(() => {}); return; }
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    try {
      const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
      w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
      const a = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); a.loop = true; a.setAttribute('playsinline', ''); a.volume = 0.01; a.play().catch(() => {}); this._silent = a;
    } catch (_) {}
  }
  makeNoise(sec) { const ctx = this.ctx, b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  makeRoomIR(sec) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < 200 ? i / 200 : 1); } }
    return b;
  }

  // ---------- Musique : un canal par musicien (gauche du mix -> musicien 0, droite -> musicien 1) ----------
  async loadMusic(b64) {
    const ctx = this.ctx; const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    let buf; try { buf = await ctx.decodeAudioData(u8.buffer); } catch (_) { return; }
    // le décodeur MP3 ajoute un petit silence au début : on cale la boucle sur le premier vrai échantillon
    const d0 = buf.getChannelData(0); let first = 0; for (let i = 0; i < Math.min(d0.length, 8000); i++) if (Math.abs(d0[i]) > 0.0015) { first = i; break; }
    const loopStart = first / buf.sampleRate, loopEnd = Math.min(buf.duration, loopStart + BANJO.dur);
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = loopStart; src.loopEnd = loopEnd;
    const split = ctx.createChannelSplitter(2);
    src.connect(split);
    const ch = [0, 1].map((k) => {
      const g = ctx.createGain(); g.gain.value = 0;
      const p = ctx.createPanner(); Object.assign(p, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 3.5, rolloffFactor: 0.7, maxDistance: 40, coneInnerAngle: 200, coneOuterAngle: 340, coneOuterGain: 0.6 });   // (la musique remplit la salle, plus forte près de la scène)
      split.connect(g, k); g.connect(p); p.connect(this.musicBus); return { g, p, on: 0 };
    });
    const when = ctx.currentTime + 0.05; src.start(when, loopStart);
    this.music = { src, ch, when, loopStart, len: loopEnd - loopStart, buf, split };
    src.onended = () => this.restartMusic();   // (une source en boucle ne s'arrête jamais d'elle-même : si ça arrive, on reprend)
  }
  restartMusic() {
    const M = this.music; if (!M) return; const ctx = this.ctx, pos = this.musicTime() ?? 0;
    const src = ctx.createBufferSource(); src.buffer = M.buf; src.loop = true; src.loopStart = M.loopStart; src.loopEnd = M.loopStart + M.len;
    src.connect(M.split); const when = ctx.currentTime + 0.02; src.start(when, M.loopStart + pos);
    M.src = src; M.when = when - pos; src.onended = () => this.restartMusic();
  }
  // en ligne : la musique suit l'horloge du serveur (les mains des musiciens y sont calées)
  syncTo(t) {
    const M = this.music; if (!M) return; const cur = this.musicTime(); const L = M.len, tt = ((t % L) + L) % L;
    let d = Math.abs(cur - tt); d = Math.min(d, L - d); if (d < 0.5) return;
    const ctx = this.ctx; M.src.onended = null; try { M.src.stop(); } catch (_) {}
    const src = ctx.createBufferSource(); src.buffer = M.buf; src.loop = true; src.loopStart = M.loopStart; src.loopEnd = M.loopStart + L;
    src.connect(M.split); const when = ctx.currentTime + 0.02; src.start(when, M.loopStart + tt); M.src = src; M.when = when - tt; src.onended = () => this.restartMusic();
  }
  // position dans le morceau (s) : les mains des musiciens suivent ce qu'on entend
  musicTime() { if (!this.music || !this.ctx) return null; if (this.music.pausedAt != null) return this.music.pausedAt; const t = this.ctx.currentTime - this.music.when; return t < 0 ? 0 : t % this.music.len; }
  // Chaise musicale : arrêt net de la musique (on retient l'endroit), puis reprise au même endroit
  pauseMusic(paused) {
    const M = this.music; if (!M || !this.ctx) return;
    if (paused && M.pausedAt == null) { M.pausedAt = this.musicTime(); M.src.onended = null; try { M.src.stop(); } catch (_) {} }
    else if (!paused && M.pausedAt != null) { const pos = M.pausedAt; M.pausedAt = null; const ctx = this.ctx, src = ctx.createBufferSource(); src.buffer = M.buf; src.loop = true; src.loopStart = M.loopStart; src.loopEnd = M.loopStart + M.len;
      src.connect(M.split); const when = ctx.currentTime + 0.02; src.start(when, M.loopStart + pos); M.src = src; M.when = when - pos; src.onended = () => this.restartMusic(); }
  }
  // cloche (départ d'une manche, arrivée), disque rayé (la musique s'arrête)
  bell(pos = null, g = 0.7) { const d = this.out(pos, g, 2.2); if (!d) return; const t = this.ctx.currentTime; for (const [f, a] of [[880, 0.5], [1320, 0.25], [2210, 0.15], [660, 0.3]]) this.ping(d, t, f, 1.8, a, 'triangle'); }
  scratch() { const d = this.out(null, 0.9, 0.6); if (!d) return; const t = this.ctx.currentTime; this.burst(d, t, 'bandpass', 2400, 3, 0.35, 0.9, 0.005, 300); this.ping(d, t, 196, 0.25, 0.4, 'sawtooth'); this.thump(d, t + 0.02, 140, 60, 0.18, 0.5); }

  setListener(cam) {
    if (!this.ready) return; const L = this.ctx.listener, p = cam.position, t = this.ctx.currentTime;
    const f = { x: 0, y: 0, z: -1 }, u = { x: 0, y: 1, z: 0 }; const q = cam.quaternion;
    const rot = (v) => { const ix = q.w * v.x + q.y * v.z - q.z * v.y, iy = q.w * v.y + q.z * v.x - q.x * v.z, iz = q.w * v.z + q.x * v.y - q.y * v.x, iw = -q.x * v.x - q.y * v.y - q.z * v.z;
      return { x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z, z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x }; };
    const F = rot(f), U = rot(u);
    if (L.positionX) { L.positionX.setTargetAtTime(p.x, t, 0.02); L.positionY.setTargetAtTime(p.y, t, 0.02); L.positionZ.setTargetAtTime(p.z, t, 0.02);
      L.forwardX.setTargetAtTime(F.x, t, 0.02); L.forwardY.setTargetAtTime(F.y, t, 0.02); L.forwardZ.setTargetAtTime(F.z, t, 0.02); L.upX.setTargetAtTime(U.x, t, 0.02); L.upY.setTargetAtTime(U.y, t, 0.02); L.upZ.setTargetAtTime(U.z, t, 0.02); }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(F.x, F.y, F.z, U.x, U.y, U.z); }
  }
  // musiciens : [{ pos, yaw, playing }] (dans l'ordre de leur canal)
  updateMusicians(list) {
    if (!this.music) return; const t = this.ctx.currentTime;
    this.music.ch.forEach((c, k) => {
      const m = list[k]; const want = m && m.playing ? 1 : 0;
      c.g.gain.setTargetAtTime(want, t, want ? 0.25 : 0.12);
      if (m) { const p = c.p; if (p.positionX) { p.positionX.setTargetAtTime(m.pos.x, t, 0.05); p.positionY.setTargetAtTime(m.pos.y, t, 0.05); p.positionZ.setTargetAtTime(m.pos.z, t, 0.05);
        p.orientationX.setTargetAtTime(Math.sin(m.yaw), t, 0.05); p.orientationY.setTargetAtTime(0, t, 0.05); p.orientationZ.setTargetAtTime(Math.cos(m.yaw), t, 0.05); }
        else { p.setPosition(m.pos.x, m.pos.y, m.pos.z); p.setOrientation(Math.sin(m.yaw), 0, Math.cos(m.yaw)); } }
    });
  }
  setVolumes(music, sfx) { this.musicVol = music; this.sfxVol = sfx; if (!this.ready) return; this.musicBus.gain.setTargetAtTime(music, this.ctx.currentTime, 0.1); this.sfxBus.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.1); }

  // ---------- Briques de synthèse ----------
  // une voix placée dans l'espace ; renvoie le nœud d'entrée (ou null si trop de sons en même temps / trop loin)
  out(pos, gain, dur) {
    if (!this.ready || !this.enabled) return null;
    if (this.voices > 48 || (this.voices > 32 && gain < 0.5)) return null;
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = gain;
    let node = g;
    if (pos) { const p = ctx.createPanner(); Object.assign(p, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 1.4, rolloffFactor: 1.25, maxDistance: 35 });
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); g.connect(p); p.connect(this.sfxBus); }
    else g.connect(this.sfxBus);
    this.voices++; setTimeout(() => { this.voices--; try { g.disconnect(); } catch (_) {} }, (dur + 0.3) * 1000);
    return node;
  }
  thump(dst, t, f0, f1, dur, g) {
    const ctx = this.ctx, o = ctx.createOscillator(), e = ctx.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + 0.004); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(dst); o.start(t); o.stop(t + dur + 0.02);
  }
  burst(dst, t, type, f, Q, dur, g, att = 0.002, fEnd = null) {
    const ctx = this.ctx, s = ctx.createBufferSource(); s.buffer = this.noise;
    const bq = ctx.createBiquadFilter(); bq.type = type; bq.frequency.setValueAtTime(f, t); if (fEnd) bq.frequency.exponentialRampToValueAtTime(fEnd, t + dur); bq.Q.value = Q;
    const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + att); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq); bq.connect(e); e.connect(dst); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  ping(dst, t, f, dur, g, type = 'sine') {
    const ctx = this.ctx, o = ctx.createOscillator(), e = ctx.createGain(); o.type = type; o.frequency.value = f;
    e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(dst); o.start(t); o.stop(t + dur + 0.02);
  }

  // ---------- Bruitages ----------
  // coups : p = puissance 0..1 (le son grossit, devient plus grave et plus sec avec la force)
  punch(pos, p, head) {
    const d = this.out(pos, 0.35 + 0.65 * p, 0.4); if (!d) return; const t = this.ctx.currentTime;
    this.thump(d, t, 120 - 30 * p, 40, 0.1 + 0.08 * p, 0.9);
    this.burst(d, t, 'bandpass', head ? 2200 : 1500, 0.9, 0.05 + 0.03 * p, 0.6);
    if (p > 0.55) this.burst(d, t, 'highpass', 3200, 0.7, 0.025, 0.5 * p);   // claque
  }
  kick(pos, p, knee) {
    const d = this.out(pos, 0.4 + 0.6 * p, 0.5); if (!d) return; const t = this.ctx.currentTime;
    if (knee) { this.thump(d, t, 150, 55, 0.12, 1.0); this.burst(d, t, 'bandpass', 1100, 1.2, 0.05, 0.6); }
    else { this.thump(d, t, 85, 32, 0.22, 1.0); this.burst(d, t, 'bandpass', 520, 0.8, 0.1, 0.55); this.burst(d, t + 0.01, 'lowpass', 900, 0.5, 0.15, 0.25); }
  }
  // poussée à deux mains : les paumes claquent sur le torse, le corps encaisse
  shove(pos, p) { const d = this.out(pos, 0.35 + 0.6 * p, 0.5); if (!d) return; const t = this.ctx.currentTime;
    this.burst(d, t, 'bandpass', 1300, 0.9, 0.04, 0.7); this.burst(d, t + 0.012, 'bandpass', 1500, 0.9, 0.04, 0.5); this.thump(d, t, 95, 40, 0.2, 0.9); this.burst(d, t, 'lowpass', 600, 0.6, 0.18, 0.35); }
  whoosh(pos, p) { const d = this.out(pos, 0.12 + 0.2 * p, 0.3); if (!d) return; const t = this.ctx.currentTime; this.burst(d, t, 'bandpass', 380, 1.4, 0.22, 0.8, 0.08, 1600); }
  bodyFall(pos, p) {
    const d = this.out(pos, 0.3 + 0.7 * p, 0.6); if (!d) return; const t = this.ctx.currentTime;
    this.thump(d, t, 75, 28, 0.32, 1.0); this.burst(d, t, 'lowpass', 420, 0.7, 0.28, 0.7); this.burst(d, t + 0.005, 'bandpass', 260, 3, 0.14, 0.5);
    if (p > 0.5) this.burst(d, t + rnd(0.05, 0.1), 'bandpass', 1800, 2, 0.04, 0.2);   // (planches qui craquent)
  }
  footstep(pos, p) {
    const d = this.out(pos, 0.08 + 0.22 * p, 0.15); if (!d) return; const t = this.ctx.currentTime;
    this.burst(d, t, 'bandpass', rnd(260, 360), 1.6, 0.07, 0.7); this.burst(d, t, 'bandpass', rnd(1800, 2600), 3, 0.012, 0.25);   // talon de botte sur le plancher
  }
  woodHit(pos, p) { const d = this.out(pos, 0.2 + 0.6 * p, 0.3); if (!d) return; const t = this.ctx.currentTime; this.thump(d, t, rnd(200, 260), 110, 0.08, 0.7); this.burst(d, t, 'bandpass', rnd(700, 1100), 2, 0.06, 0.6); }
  woodBreak(pos, p) {
    const d = this.out(pos, 0.45 + 0.55 * p, 1.0); if (!d) return; const t = this.ctx.currentTime;
    const n = 4 + Math.round(6 * p); for (let k = 0; k < n; k++) this.burst(d, t + k * rnd(0.008, 0.035), 'bandpass', rnd(1800, 4200), 5, 0.02, rnd(0.3, 0.8));   // fibres qui cèdent
    this.thump(d, t, 170, 60, 0.18, 0.9); this.burst(d, t, 'bandpass', 650, 1.2, 0.3 + 0.2 * p, 0.6);
    for (let k = 0; k < 3 + 4 * p; k++) { const tt = t + rnd(0.15, 0.7); this.burst(d, tt, 'bandpass', rnd(500, 1200), 2.5, 0.05, rnd(0.15, 0.35)); }   // morceaux qui retombent
  }
  glassBreak(pos, p, ceramic) {
    const d = this.out(pos, 0.45 + 0.5 * p, 2.0); if (!d) return; const t = this.ctx.currentTime;
    // l'impact : craquement sec (bruit très aigu, attaque instantanée) + résonance du verre qui éclate
    this.burst(d, t, 'highpass', ceramic ? 1800 : 3200, 0.7, 0.05, 1.0, 0.001);
    this.burst(d, t, 'bandpass', ceramic ? 2400 : 5200, 1.5, ceramic ? 0.15 : 0.28, 0.6, 0.001);
    if (ceramic) this.thump(d, t, 520, 200, 0.07, 0.6); else this.thump(d, t, 900, 400, 0.03, 0.4);
    // les morceaux qui volent (tintements serrés juste après le choc)
    const n = ceramic ? 8 : 16; for (let k = 0; k < n; k++) this.ping(d, t + rnd(0.005, 0.12), ceramic ? rnd(1500, 3800) : rnd(3000, 8500), rnd(0.03, ceramic ? 0.07 : 0.16), rnd(0.12, 0.3));
    // les éclats retombent au sol et rebondissent (rebonds de plus en plus rapprochés et faibles)
    const shards = ceramic ? 4 : 7;
    for (let s = 0; s < shards; s++) {
      let tt = t + rnd(0.18, 0.45), gap = rnd(0.12, 0.22), g = rnd(0.15, 0.3), f = ceramic ? rnd(1800, 3500) : rnd(3500, 7500);
      for (let k = 0; k < 4 && g > 0.02; k++) { this.ping(d, tt, f * rnd(0.97, 1.03), ceramic ? 0.04 : 0.07, g); this.burst(d, tt, 'highpass', 4000, 1, 0.012, g * 0.5, 0.001); tt += gap; gap *= 0.55; g *= 0.5; }
    }
    // petit grésillement des miettes qui glissent
    this.burst(d, t + 0.35, 'highpass', 5000, 0.5, 0.35, 0.08, 0.05);
  }

  glassClink(pos, p) { const d = this.out(pos, 0.15 + 0.45 * p, 0.5); if (!d) return; const t = this.ctx.currentTime, f = rnd(1900, 2600); this.ping(d, t, f, 0.35, 0.4); this.ping(d, t, f * 2.63, 0.18, 0.2); this.burst(d, t, 'bandpass', 3000, 2, 0.01, 0.2); }
  ceramicHit(pos, p) { const d = this.out(pos, 0.15 + 0.4 * p, 0.3); if (!d) return; const t = this.ctx.currentTime; this.ping(d, t, rnd(1300, 1700), 0.12, 0.35); this.ping(d, t, rnd(3200, 3600), 0.08, 0.15); this.thump(d, t, 300, 150, 0.05, 0.4); }
  metalHit(pos, p, mass = 1) {
    const d = this.out(pos, 0.2 + 0.6 * p, 1.2); if (!d) return; const t = this.ctx.currentTime, base = clamp(900 / Math.sqrt(mass), 180, 1100) * rnd(0.9, 1.1);
    for (const [m, dur, g] of [[1, 0.9, 0.35], [2.76, 0.5, 0.2], [5.4, 0.25, 0.12], [8.9, 0.12, 0.08]]) this.ping(d, t, base * m, dur * (0.6 + 0.4 * p), g, 'triangle');
    this.burst(d, t, 'highpass', 2500, 1, 0.015, 0.4);
  }
  softHit(pos, p) { const d = this.out(pos, 0.1 + 0.3 * p, 0.2); if (!d) return; this.burst(d, this.ctx.currentTime, 'lowpass', 1400, 0.6, 0.06, 0.6); }
  impact(pos, mat, v, mass) {
    const p = clamp((v - 1.5) / 6, 0.05, 1);
    if (mat === 'glass') this.glassClink(pos, p); else if (mat === 'ceramic') this.ceramicHit(pos, p); else if (mat === 'metal') this.metalHit(pos, p, mass);
    else if (mat === 'paper' || mat === 'cloth') this.softHit(pos, p); else this.woodHit(pos, p * clamp(mass / 6, 0.4, 1.3));
  }
  pour(pos, dur = 0.8) {
    const d = this.out(pos, 0.25, dur + 0.2); if (!d) return; const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise; const bq = ctx.createBiquadFilter(); bq.type = 'bandpass'; bq.Q.value = 6; bq.frequency.value = 700;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 11; lg.gain.value = 250; lfo.connect(lg); lg.connect(bq.frequency);
    bq.frequency.setValueAtTime(600, t); bq.frequency.linearRampToValueAtTime(1100, t + dur);   // le verre se remplit : ça monte
    const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.7, t + 0.05); e.gain.setValueAtTime(0.7, t + dur - 0.1); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq); bq.connect(e); e.connect(d); lfo.start(t); lfo.stop(t + dur); s.start(t, 0, dur + 0.05);
  }
  gulp(pos) { const d = this.out(pos, 0.3, 0.6); if (!d) return; const t = this.ctx.currentTime; for (let k = 0; k < 3; k++) this.thump(d, t + k * 0.18, 320, 160, 0.09, 0.5); }
  vomit(pos) { const d = this.out(pos, 0.5, 1.8); if (!d) return; const t = this.ctx.currentTime; this.burst(d, t, 'lowpass', 700, 1, 1.5, 0.7, 0.05); this.voice(d, t, 'oh', 95, 80, 0.9, 0.35, true); }
  // ---------- Voix (foule) : synthèse à formants ----------
  // voyelles : (F1, F2) ; f0 = hauteur de la voix
  voice(dst, t, vowel, f0a, f0b, dur, g, rough = false) {
    const ctx = this.ctx, V = { ah: [750, 1200], oh: [480, 850], oo: [330, 800], eh: [560, 1750], ey: [450, 2000], ha: [800, 1250] }[vowel] || [700, 1200];
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0a, t); o.frequency.linearRampToValueAtTime(f0b, t + dur * 0.8);
    const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = rnd(4.5, 6.5); vg.gain.value = f0a * 0.02; vib.connect(vg); vg.connect(o.frequency);
    const mix = ctx.createGain(); mix.gain.value = 1;
    for (const [i, F] of V.entries()) { const bq = ctx.createBiquadFilter(); bq.type = 'bandpass'; bq.frequency.value = F * rnd(0.95, 1.05); bq.Q.value = i ? 9 : 6; const fg = ctx.createGain(); fg.gain.value = i ? 0.55 : 1; o.connect(bq); bq.connect(fg); fg.connect(mix); }
    let src = mix;
    if (rough) { const ws = ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 3); } ws.curve = c; mix.connect(ws); src = ws; }
    const e = ctx.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + 0.04); e.gain.setValueAtTime(g * 0.8, t + dur * 0.7); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(e); e.connect(dst); o.start(t); o.stop(t + dur + 0.05); vib.start(t); vib.stop(t + dur + 0.05);
    this.burst(dst, t, 'bandpass', V[1], 2, dur * 0.6, g * 0.15, 0.03);   // souffle
  }
  shout(pos, kind, female = false) {
    const d = this.out(pos, 0.5, 1.4); if (!d) return; const t = this.ctx.currentTime, k = female ? 1.8 : 1, b = rnd(105, 150) * k;
    if (kind === 'cheer') { this.voice(d, t, 'ey', b * 1.2, b * 1.7, rnd(0.5, 0.8), 0.6); if (Math.random() < 0.5) this.voice(d, t + 0.35, 'ah', b * 1.5, b * 1.3, 0.35, 0.4); }
    else if (kind === 'fear') this.voice(d, t, 'ah', b * 1.9, b * 2.2, rnd(0.3, 0.45), 0.6);
    else if (kind === 'angry') this.voice(d, t, 'eh', b, b * 0.85, rnd(0.35, 0.5), 0.75, true);
    else if (kind === 'surprise') this.voice(d, t, 'oo', b * 1.5, b * 1.1, rnd(0.6, 0.9), 0.5);
    else if (kind === 'laugh') for (let i = 0; i < 4; i++) this.voice(d, t + i * 0.16, 'ha', b * (1.4 - i * 0.05), b * 1.3, 0.12, 0.45);
    else this.voice(d, t, 'oh', b, b * 0.95, 0.3, 0.4);
  }
  // réaction de la foule à un gros coup : plusieurs voix, de plusieurs endroits
  crowd(positions, kind) { positions.slice(0, 6).forEach((p, i) => setTimeout(() => this.shout(p, kind, i % 3 === 2), rnd(0, 180))); }

  // ---------- Ambiance : brouhaha de salle, verres qui tintent au loin, rires ----------
  ambience() {
    const ctx = this.ctx; this.amb = ctx.createGain(); this.amb.gain.value = 0.0; this.amb.connect(this.master); this.amb.connect(this.reverb);
    for (let v = 0; v < 3; v++) {
      const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 450 + v * 120; f1.Q.value = 2.5;
      const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1300 + v * 300; f2.Q.value = 4;
      const am = ctx.createGain(); am.gain.value = 0.5;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 3.1 + v * 0.9; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(am.gain);   // syllabes
      const lfo2 = ctx.createOscillator(), lg2 = ctx.createGain(); lfo2.frequency.value = 0.7 + v * 0.3; lg2.gain.value = 180; lfo2.connect(lg2); lg2.connect(f1.frequency);   // intonation
      s.connect(f1); s.connect(f2); f1.connect(am); f2.connect(am); am.connect(this.amb);
      s.start(0, v * 0.5); lfo.start(); lfo2.start();
    }
    this.ambT = 0;
  }
  updateAmbience(dt, calm, excite, spots) {
    // (plus aucun son continu : de temps en temps, un verre qui tinte ou un rire à une table)
    if (!this.ready || !this.enabled) return;
    this.ambT = (this.ambT ?? 3) - dt;
    if (this.ambT <= 0 && spots.length) {
      this.ambT = rnd(3, 7);
      const p = spots[Math.floor(Math.random() * spots.length)];
      if (Math.random() < 0.6) this.glassClink(p, 0.12); else this.shout(p, 'laugh', Math.random() < 0.3);
    }
  }
}
