// Déroulé du jeu côté page : menu principal, personnalisation (aperçu 3D), série solo contre les IA,
// écrans de transition, tableaux des scores, podium final, et l'affichage des modes pendant une manche.
import * as THREE from 'three';
import { buildHumanParts } from './art.js';
import { OUTFIT_OPTIONS, PALETTES, DEFAULT_OUTFIT, randomOutfit, cleanOutfit, BOT_NAMES } from '../shared/game/outfit.js';
import { MODES, ORDER, ALL_MODES, drawModes, DIFFICULTY, ZONES, PIGEON, activeZone, resolveSkipped } from '../shared/game/modes.js';
import { PK_OBST, PK_LIMIT, pkObstacle } from '../shared/game/modes2.js';
import { CHAIRS } from '../shared/game/modes2.js';
import { Series } from '../shared/game/series.js';
import { NetClient, defaultServer, saveServer } from './net.js';
import { plank, joined, hang, t, hd, logo, wanted } from './signs.js';
import { photoEditor, faceImage } from './face.js';
import { touchPrefs, setTouchPrefs } from './touch.js';
import { killcamsOn, setKillcams } from './prefs.js';

// série reçue du serveur (en ligne) : mêmes accès que la série locale pour réutiliser les écrans
function netSeries(info) { if (!info) return null; return { ...info, get M() { return MODES[info.mode]; }, get roundNo() { return info.mi + 1; }, standings() { return info.standings; }, turnsFor() { return info.participants.length; } }; }

const $ = (s) => document.querySelector(s);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const FLOOR_H = 2.6;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtT = (s) => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export function loadOutfit() { try { return cleanOutfit(JSON.parse(localStorage.getItem('baffes.outfit') || 'null') || DEFAULT_OUTFIT); } catch (_) { return { ...DEFAULT_OUTFIT }; } }
function saveOutfit(o) { try { localStorage.setItem('baffes.outfit', JSON.stringify(o)); } catch (_) {} }
function loadPrefs() { try { return { bots: 5, difficulty: 'normal', ...(JSON.parse(localStorage.getItem('baffes.solo') || '{}')) }; } catch (_) { return { bots: 5, difficulty: 'normal' }; } }
function savePrefs(p) { try { localStorage.setItem('baffes.solo', JSON.stringify(p)); } catch (_) {} }

// ---------- Aperçu 3D du personnage (mannequin au repos, sans physique) ----------
const REST = { trunk: [0, 1.0, 0], chest: [0, 1.34, 0], head: [0, 1.72, 0], uarmL: [0.26, 1.31, 0], uarmR: [-0.26, 1.31, 0], farmL: [0.26, 0.95, 0], farmR: [-0.26, 0.95, 0], thighL: [0.1, 0.72, 0], thighR: [-0.1, 0.72, 0], shinL: [0.1, 0.29, 0], shinR: [-0.1, 0.29, 0], footL: [0.1, 0.035, 0.05], footR: [-0.1, 0.035, 0.05] };
export function mannequin(outfit, index = 0) {
  const fake = { index, role: 'player', color: outfit.topColor, outfit, hat: outfit.hat !== 'aucun' ? outfit.hatColor : undefined };
  const P = buildHumanParts(fake), g = new THREE.Group();
  for (const [name, pos] of Object.entries(REST)) {
    const grp = new THREE.Group(); grp.position.set(...pos);
    for (const m of P.out[name] || []) grp.add(m);
    if (name === 'head' && P.hat) { P.hat.position.set(0, 0.098, -0.005); P.hat.rotation.x = -0.12; grp.add(P.hat); }
    // bras un peu écartés, posture de cowboy
    if (name.startsWith('uarm') || name.startsWith('farm')) { const s = name.endsWith('L') ? 1 : -1; grp.rotation.z = s * 0.12; grp.position.x += s * (name.startsWith('farm') ? 0.04 : 0.0); }
    g.add(grp);
  }
  return g;
}
class Preview {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.s = new THREE.Scene(); this.c = new THREE.PerspectiveCamera(30, 1, 0.1, 20); this.c.position.set(0, 1.25, 4.2); this.c.lookAt(0, 0.95, 0);
    this.s.add(new THREE.HemisphereLight(0xffe6c4, 0x3a2414, 1.6)); const d = new THREE.DirectionalLight(0xffd29a, 2.2); d.position.set(2, 3, 3); this.s.add(d);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; this.s.add(floor);
    this.yaw = 0.4; this.m = null; this.drag = null;
    canvas.addEventListener('pointerdown', (e) => { this.drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.drag !== null) { this.yaw += (e.clientX - this.drag) * 0.012; this.drag = e.clientX; } });
    canvas.addEventListener('pointerup', () => { this.drag = null; });
  }
  set(outfit) { if (this.m) this.s.remove(this.m); this.m = mannequin(outfit); this.s.add(this.m); }
  setMany(list) { if (this.m) this.s.remove(this.m); const g = new THREE.Group(); list.forEach((o, i) => { const m = mannequin(o, i); m.position.x = (i - (list.length - 1) / 2) * 0.75; m.rotation.y = 0; g.add(m); }); this.m = g; this.s.add(g); this.fixed = true; this.c.position.set(0, 1.3, 2.2 + list.length * 0.55); this.c.lookAt(0, 0.95, 0); }
  render(dt) {
    const cv = this.r.domElement, w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    if (cv.width !== Math.round(w * this.r.getPixelRatio())) { this.r.setSize(w, h, false); this.c.aspect = w / h; this.c.updateProjectionMatrix(); }
    if (this.fixed) { if (this.m) this.m.children.forEach((c, i) => { c.rotation.y = Math.sin(performance.now() / 1400 + i) * 0.5; }); }
    else { if (this.drag === null) this.yaw += dt * 0.5; if (this.m) this.m.rotation.y = this.yaw; }
    this.r.render(this.s, this.c);
  }
}

// portrait en buste pour les affiches WANTED du salon (rendu une fois par tenue, image mise en cache)
const PORTRAITS = new Map(); let PR = null;
function portrait(outfit, onUpdate) {
  const key = JSON.stringify(outfit); if (PORTRAITS.has(key)) return PORTRAITS.get(key);
  if (!PR) { const c = document.createElement('canvas'); c.width = 300; c.height = 332; const r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }); r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Scene(); s.add(new THREE.HemisphereLight(0xffe6c4, 0x3a2414, 1.7)); const d = new THREE.DirectionalLight(0xffd29a, 2.2); d.position.set(1.5, 3, 3); s.add(d);
    const cam = new THREE.PerspectiveCamera(28, 300 / 332, 0.1, 20); cam.position.set(0.35, 1.5, 2.3); cam.lookAt(0, 1.38, 0); PR = { r, s, cam, c }; }
  const m = mannequin(outfit); m.rotation.y = 0.25; PR.s.add(m); PR.r.render(PR.s, PR.cam); PR.s.remove(m);
  const url = PR.c.toDataURL('image/png'); PORTRAITS.set(key, url);
  if (outfit.photo && !faceImage(outfit.photo).ready) { PORTRAITS.delete(key); faceImage(outfit.photo, () => onUpdate?.()); }
  return url;
}

// ---------- Le déroulé ----------
export class GameFlow {
  // api : startRound(spec) -> round · startSandbox() · player() · sim() · scene · netAvailable
  constructor(api) {
    this.api = api; this.state = 'menu'; this.series = null; this.round = null; this.outfit = loadOutfit(); this.prefs = loadPrefs();
    this.ui = $('#ui'); this.hud = $('#modehud'); this.t = 0;
    this.zoneViews = null;
    // parcours : accélérer l'essai des autres (bouton du bandeau, touche F)
    const pkff = () => { const R = this.round; if (this.state === 'play' && R?.mode === 'parkour' && R.pk?.A && R.pk.A.rec !== R.players.find((r) => !r.bot) && !this.net) this.ff = !this.ff; };
    this.hud.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-a=pkff]')) { e.preventDefault(); e.stopPropagation(); pkff(); } });
    addEventListener('keydown', (e) => { if (e.code === 'KeyF' && !e.repeat) pkff(); });
    addEventListener('resize', () => { this.fitUI(); this.tieRopes(); });
    const q = new URLSearchParams(location.search); if (q.get('server')) saveServer(q.get('server'));
    if (q.get('room')) { this.seenTitle = true; this.api.startAttract?.(); this.showOnline(q.get('room').toUpperCase()); } else this.showTitle();
  }
  get playing() { return this.state === 'play' || this.state === 'sandbox'; }
  // le joueur commande son personnage seulement en partie
  allowInput() { return (this.state === 'play' && !this.out) || this.state === 'sandbox'; }
  // petits écrans (téléphone à l'horizontale) : toute l'enseigne est réduite pour tenir
  fitUI() { const z = Math.min(1, innerHeight / 640, innerWidth / 1100); this.ui.style.zoom = z < 0.98 ? z.toFixed(3) : ''; }
  // les cordes descendent derrière la première planche jusqu'à mi-hauteur : elles la touchent toujours, sans jour
  // Cordes : chaque corde part d'un piton vissé dans la planche du dessus (ou du plafond, hors écran) et descend jusqu'à
  // un piton vissé dans sa propre planche. Positions calculées sur la mise en page (sans les animations de balancement).
  tieRopes() {
    const root = this.ui;
    const pos = (el) => { let x = 0, y = 0, e = el; while (e && e !== root && root.contains(e)) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } return { x, y }; };
    const inset = (f) => { const g = f.classList.contains('jn') || f.classList.contains('wp') ? f : f.firstElementChild?.classList.contains('jn') ? f.firstElementChild : null;
      return g ? 8 : Math.min(24, Math.max(9, f.offsetHeight * 0.24)); };
    const boards = [], sways = [];
    for (const sw of root.querySelectorAll('.hang > .sway')) {
      const kids = [...sw.children].filter((c) => !c.classList.contains('rp') && c.offsetHeight > 0); if (!kids.length) continue;
      const s = pos(sw), list = kids.map((f) => { const p = pos(f); return { sw, f, x: p.x, y: p.y, w: f.offsetWidth, h: f.offsetHeight, k: inset(f) }; });
      boards.push(...list); sways.push({ sw, s, list });
    }
    const set = (r, top, bottom, free) => { r.classList.toggle('free', free); r.style.top = top + 'px'; r.style.height = Math.max(8, bottom - top) + 'px'; };
    for (const { sw, s, list } of sways) {
      const b = list[0], bottom = b.y - s.y + b.k;   // piton vissé dans sa planche (repère du balancier)
      const main = [...sw.querySelectorAll(':scope > .rp:not(.tie)')];
      for (const r of main) {
        const rx = s.x + r.offsetLeft + 3; let up = null;
        for (const o of boards) if (o.sw !== sw && o.y + o.h <= b.y + 6 && rx > o.x + 14 && rx < o.x + o.w - 14 && (!up || o.y + o.h > up.y + up.h)) up = o;
        set(r, up ? up.y + up.h - up.k - s.y : -s.y - 30, bottom, !up);
      }
      // planches suivantes du même panneau : accrochées à celle du dessus par deux petites cordes
      sw.querySelectorAll(':scope > .rp.tie').forEach((r) => r.remove());
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], c = list[i], lo = Math.max(a.x, c.x) + 22, hi = Math.min(a.x + a.w, c.x + c.w) - 29; if (hi - lo < 30) continue;
        for (const rxm of main.length ? main.map((r) => s.x + r.offsetLeft) : [lo, hi]) {
          const r = document.createElement('i'); r.className = 'rp tie'; r.style.left = (Math.min(hi, Math.max(lo, rxm)) - s.x) + 'px';
          sw.insertBefore(r, c.f); set(r, a.y + a.h - a.k - s.y, c.y - s.y + c.k, false);
        }
      }
    }
  }
  panel(html, cls = '') { this.dropSkip(); if (this.state !== 'skip') { this.out = false; this.ff = false; } this.fitUI(); this.ui.className = 'on ' + cls; this.ui.innerHTML = `<div class="scene ${cls}">${html}</div>`; this.ui.scrollTop = 0; this.tieRopes(); document.body.classList.add('menus'); if (document.pointerLockElement) document.exitPointerLock(); }
  hide() { this.ui.className = ''; this.ui.innerHTML = ''; document.body.classList.remove('menus'); }
  // ----- Dernier debout : éliminé, on peut passer directement aux résultats -----
  // La manche continue en arrière-plan (accélérée) jusqu'au vrai vainqueur ; les résultats s'affichent dès qu'elle est finie.
  offerSkip(title = 'Éliminé !') {
    this.out = true; if (document.pointerLockElement) document.exitPointerLock();
    this.dropSkip();
    const box = document.createElement('div'); box.id = 'skipbox';
    box.innerHTML = hang(plank(t(title, '20px var(--ft)'), { w: 300, h: 50, rot: 0.6 }) + plank(t('PASSER AUX RÉSULTATS'), { a: 'skip', w: 380, h: 74, rot: -0.5 }) + plank(t(document.body.classList.contains('touch') ? 'ou regarde la suite' : 'Entrée · ou regarde la suite', '17px var(--ft)'), { w: 360, h: 48, rot: 0.4 }), { cls: 'noropes', rope: 0, rw: 220 });
    document.body.appendChild(box); this.skipBox = box;
    box.querySelector('[data-a=skip]').onclick = () => this.skipToResults();
    this.skipKey = (e) => { if (e.code === 'Enter' || e.code === 'NumpadEnter') this.skipToResults(); }; addEventListener('keydown', this.skipKey);
  }
  dropSkip() { this.skipBox?.remove(); this.skipBox = null; if (this.skipKey) removeEventListener('keydown', this.skipKey); this.skipKey = null; }
  skipToResults() {
    if (this.state !== 'play' || !this.round) return;
    // (contre l'IA : on ne regarde pas la suite, même en accéléré - la manche est conclue tout de suite, résultats tirés selon la difficulté)
    if (!this.net) { resolveSkipped(this.round); this.dropSkip(); this.state = 'skip'; this.hud.style.display = 'none'; this.clearZones(); return; }
    this.dropSkip(); this.state = 'skip'; this.ff = true; this.round.skipped = true; this.api.fastResolve?.(true); this.hud.style.display = 'none'; this.skipT = 0; this.clearZones();
    const S = this.series;
    this.panel(`${hang(plank(t(`Épreuve ${S.roundNo} / ${S.order?.length || 3}`, '20px var(--ft)'), { w: 380, h: 50, rot: 0.5 }) + plank(hd(MODES[this.round.mode].name.toUpperCase(), 40), { w: 520, h: 72, rot: -0.5 }) + plank(t(this.round.mode === 'dm' ? 'La bagarre se termine sans toi…' : 'La manche se termine sans toi…', '21px var(--ft)'), { w: 480, h: 54, rot: 0.6 }), { long: true, rw: 260, style: 'margin-top:8px' })}
      ${hang(`<div id="skiplive">${this.skipTable()}</div>`, { rope: 16, rw: 300, d: 0.15 })}
      ${hang(plank(t('Résultats dans un instant <span id="skipt"></span>', '20px var(--ft)'), { w: 440, h: 62 }), { rope: 22, rw: 220, d: 0.25 })}`, 'wide');
  }
  skipTable() {
    const R = this.round, G = 'grid-template-columns:minmax(170px,1.6fr) 140px 110px 90px';
    const line = (c, f, k) => `<div class="grid" style="${G}">${c.map((x, i) => t(x, f, k(i))).join('')}</div>`;
    // état de chacun, selon le mini-jeu (en jeu = surligné)
    const st = (r) => R.mode === 'chairs' ? [R.alive.has(r.pid) ? 'en lice' : 'éliminé', r.stats.survived || 0, R.alive.has(r.pid)]
      : R.mode === 'parkour' ? [r.stats.finished ? `arrivé ${r.stats.time.toFixed(1)} s` : R.pk?.A?.rec === r ? `en course (essai ${R.pk.A.try}/3)` : r.stats.tried ? `${r.stats.tries} essai${r.stats.tries > 1 ? 's' : ''}, pas arrivé` : 'attend son tour', Math.round(100 * (r.stats.prog || 0)) + ' %', R.pk?.A?.rec === r || !r.stats.tried]
      : R.mode === 'mine' ? [r.stats.finished ? `arrivé ${r.stats.place}e (${r.stats.time.toFixed(1)} s)` : r.h.seat ? 'en course' : 'éjecté', Math.round(100 * (r.stats.prog || 0)) + ' %', !r.stats.finished]
      : [r.h.ko ? 'K.O.' : 'debout', r.stats.elims, !r.h.ko];
    const head = R.mode === 'chairs' ? ['JOUEUR', 'ÉTAT', 'MANCHES', ''] : R.mode === 'parkour' || R.mode === 'mine' ? ['JOUEUR', 'ÉTAT', 'PARCOURU', ''] : ['JOUEUR', 'ÉTAT', 'ÉLIM.', 'DÉGÂTS'];
    const rows = [...R.players].sort((a, b) => st(b)[2] - st(a)[2]);
    return joined([{ html: line(head, '15px var(--fh)', () => 'hd'), h: 48 },
      ...rows.map((r) => { const [a, b, on] = st(r); return { html: line([esc(r.name), a, b, R.mode === 'dm' ? r.stats.dmg : ''], '20px var(--ft)', (i) => i === 1 && on ? 'hd' : (!r.bot && i === 0 ? 'on' : '')), h: 46 }; })], 640);
  }
  // ----- pause (Échap ou M) : reprendre, ou revenir au menu avec confirmation -----
  showPause(confirmQuit = false) {
    if (!['play', 'sandbox', 'pause'].includes(this.state)) return;
    if (this.state !== 'pause') { this.pausedFrom = this.state; this.paused = !this.net; this.hudWas = this.hud.style.display; this.hud.style.display = 'none'; }
    this.state = 'pause';
    const btn = (lab, a, i) => hang(plank(t(lab), { a, w: 360, h: 72, rot: [0.6, -0.7, 0.5][i] }), { rope: 22, rw: 230, d: 0.08 * (i + 1) });
    this.panel(confirmQuit
      ? `${hang(plank(hd('QUITTER LA PARTIE ?', 42), { w: 560, h: 84, rot: -0.5 }) + plank(t(this.net ? 'Une IA prend ta place, les autres continuent' : 'La partie en cours sera abandonnée', '20px var(--ft)'), { w: 520, h: 58, rot: 0.4 }), { long: true, rw: 340, style: 'margin-top:16vh' })}
        <div class="row">${btn('OUI, QUITTER', 'quit', 0)}${btn('NON, REPRENDRE', 'resume', 1)}</div>`
      : `${hang(plank(hd('PAUSE', 54), { w: 380, h: 90, rot: -0.5 }) + plank(t(this.net ? 'La partie continue pour les autres' : 'Le saloon retient son souffle', '19px var(--ft)'), { w: 460, h: 56, rot: 0.5 }), { long: true, rw: 240, style: 'margin-top:14vh' })}
        ${btn('REPRENDRE', 'resume', 0)}${btn('MENU PRINCIPAL', 'ask', 1)}${hang(joined(this.settingsRows(), 560), { rope: 18, rw: 300, d: 0.3 })}${document.body.classList.contains('touch') ? this.touchSettings() : ''}`, 'pause');
    this.bind({ resume: () => this.resume(), ask: () => this.showPause(true), quit: () => { this.paused = false; if (this.net) this.leaveOnline(); else this.showMenu(); },
      kcon: () => { setKillcams(true); this.showPause(); }, kcoff: () => { setKillcams(false); this.showPause(); },
      tsmall: () => { setTouchPrefs({ size: Math.max(0.8, +(touchPrefs().size - 0.15).toFixed(2)) }); this.showPause(); }, tbig: () => { setTouchPrefs({ size: Math.min(1.4, +(touchPrefs().size + 0.15).toFixed(2)) }); this.showPause(); },
      thand: () => { setTouchPrefs({ lefty: !touchPrefs().lefty }); this.showPause(); } });
  }
  // réglages des commandes tactiles : taille des boutons et main (gaucher : joystick à droite, boutons à gauche)
  touchSettings() {
    const P = touchPrefs(), pct = Math.round(P.size * 100);
    return hang(joined([{ html: hd('BOUTONS', 18) + `<button class="tab pt" data-a="tsmall" style="font:26px var(--fh)">-</button>${t(pct + ' %', '22px var(--fh)', 'gold')}<button class="tab pt" data-a="tbig" style="font:26px var(--fh)">+</button>`, h: 62 },
      { html: hd('MAIN', 18) + `<button class="tab pt on" data-a="thand" style="font:20px var(--ft)">${P.lefty ? 'Gaucher (joystick à droite)' : 'Droitier (joystick à gauche)'}</button>`, h: 62 }], 520), { rope: 16, rw: 300, d: 0.3 });
  }
  resume() {
    if (this.state !== 'pause') return;
    this.state = this.pausedFrom || 'play'; this.paused = false; this.hide(); this.hud.style.display = this.hudWas || '';
    this.resuming = true; this.api.focus?.(); setTimeout(() => { this.resuming = false; }, 300);
  }
  // ----- écran d'accueil : le titre sur les planches, le saloon vit derrière -----
  showTitle() {
    this.state = 'title'; this.series = null; this.round = null; this.clearZones(); this.hud.style.display = 'none';
    this.api.startAttract?.();
    this.panel(`${hang(plank(t('LE SALOON PRÉSENTE', '28px var(--fh)', '') , { w: 680, h: 74, rot: -0.8 }) + plank(logo('clamp(84px,14vw,188px)'), { w: 980, h: 236, rot: 0.4, style: 'padding-top:20px' }) + plank(hd('BAFFES IVRES AU SALOON', 38), { w: 760, h: 88, rot: -0.5 }), { long: true, bat: true, rw: 520, style: 'margin-top:58px' })}
      ${hang(plank(t('ENTRER', '32px var(--fh)'), { a: 'enter', w: 300, h: 84, rot: 0.9 }), { rope: 40, rw: 180, d: 0.45 })}
      ${hang(plank(t('Entrée ou clic', '19px var(--ft)'), { w: 220, h: 58, rot: -1.2 }), { rope: 12, rw: 130, d: 0.55 })}`, 'title');
    const go = () => { removeEventListener('keydown', key); this.showMenu(); };
    const key = (e) => { if (this.state !== 'title') return removeEventListener('keydown', key); if (e.code === 'Enter' || e.code === 'Space') go(); };
    addEventListener('keydown', key);
    this.ui.onclick = () => { if (this.state === 'title') go(); };
    this.bind({ enter: go });
  }
  // ----- menu principal -----
  showMenu() {
    this.ui.onclick = null;
    const fresh = !['title', 'solo', 'custom', 'online'].includes(this.state);
    this.state = 'menu'; this.series = null; this.round = null; this.clearZones(); this.hud.style.display = 'none';
    if (fresh) this.api.startAttract?.();
    // une action principale bien visible (JOUER), les autres plus petites en dessous
    const sec = (lab, a, i) => hang(plank(t(lab), { a, w: 300, h: 58, rot: [0.6, -0.5, 0.4, -0.7][i], cls: 'sec' }), { rope: 14, rw: 190, d: 0.3 + 0.06 * i });
    this.panel(`<div class="stack" style="align-items:center">${hang(plank(logo('96px'), { w: 460, h: 140, rot: -0.7, style: 'padding-top:12px' }), { long: true, rw: 320, style: 'margin-top:24px' })}
      ${hang(plank(t('JOUER'), { a: 'solo', w: 420, h: 96, rot: -0.5, cls: 'cta' }) + plank(t('3 épreuves contre des IA', '18px var(--ft)'), { w: 330, h: 48, rot: 0.6 }), { rope: 26, rw: 260, d: 0.15 })}
      <div class="row" style="gap:10px">${sec('EN LIGNE', 'online', 0)}${sec('MON COWBOY', 'custom', 1)}</div>
      <div class="row" style="gap:10px">${sec('BAGARRE LIBRE', 'sandbox', 2)}${sec('RÉGLAGES', 'settings', 3)}</div></div>`, 'left');
    this.bind({ solo: () => this.showSolo(), online: () => this.showOnline(), custom: () => this.showCustom(() => this.showMenu()), sandbox: () => this.startSandbox(), settings: () => this.showSettings(() => this.showMenu()) });
  }
  // ----- réglages généraux (gardés d'une partie à l'autre) -----
  settingsRows() {
    const on = killcamsOn();
    return [{ html: hd('KILLCAMS', 20) + `<button class="tab pt ${on ? 'on' : 'off'}" data-a="kcon" style="font:21px var(--ft)">Activées</button>${t('·')}<button class="tab pt ${on ? 'off' : 'on'}" data-a="kcoff" style="font:21px var(--ft)">Désactivées</button>`, h: 64 },
      { html: t(on ? 'Ralenti et caméra sur les gros coups, chutes et crashs.' : 'Aucun ralenti : le jeu ne s’interrompt jamais.', '17px var(--ft)'), h: 50 }];
  }
  showSettings(back) {
    this.state = 'settings';
    this.panel(`${hang(plank(hd('RÉGLAGES', 46), { w: 440, h: 84, rot: -0.5 }), { long: true, rw: 280, style: 'margin-top:40px' })}
      ${hang(joined(this.settingsRows(), 620), { rope: 20, rw: 360, d: 0.15 })}
      ${document.body.classList.contains('touch') ? this.touchSettings() : ''}
      ${hang(plank(t('RETOUR'), { a: 'back', w: 240, h: 68, rot: 0.6 }), { rope: 20, rw: 150, d: 0.3 })}`);
    const re = () => this.showSettings(back);
    this.bind({ back, kcon: () => { setKillcams(true); re(); }, kcoff: () => { setKillcams(false); re(); },
      tsmall: () => { setTouchPrefs({ size: Math.max(0.8, +(touchPrefs().size - 0.15).toFixed(2)) }); re(); }, tbig: () => { setTouchPrefs({ size: Math.min(1.4, +(touchPrefs().size + 0.15).toFixed(2)) }); re(); },
      thand: () => { setTouchPrefs({ lefty: !touchPrefs().lefty }); re(); } });
  }
  bind(map) { for (const b of this.ui.querySelectorAll('[data-a]')) b.onclick = (e) => { e.stopPropagation(); map[b.dataset.a]?.(b); }; }

  startSandbox() { this.hide(); this.state = 'sandbox'; this.api.startSandbox(this.outfit); this.hud.style.display = 'none'; }

  // ----- personnalisation : aperçu 3D à gauche, une enseigne à onglets à droite -----
  // ----- personnalisation : affiche WANTED à gauche (aperçu 3D), options à droite -----
  showCustom(back) {
    this.state = 'custom'; this.customBack = back;
    const o = this.outfit = { ...this.outfit }; this.cat ||= 'chapeau';
    const CATS = [['chapeau', 'Chapeau'], ['haut', 'Haut'], ['bas', 'Bas'], ['bottes', 'Bottes'], ['bandana', 'Bandana'], ['visage', 'Visage'], ['photo', 'Photo']];
    const poster = wanted('<canvas id="pv" class="pv3d" style="width:100%;height:100%"></canvas>', `<input id="cname" maxlength="18" value="${esc(o.name)}" aria-label="Nom du cowboy" style="margin-top:8px">`, '<span style="font:17px var(--ft);margin-top:6px">Récompense : 500 $</span>', { w: 360, h: 490 });
    this.panel(`<div class="cols" style="align-items:flex-start;margin-top:10px">
      <div class="stack">${hang(plank(hd('MON COWBOY', 40), { w: 420, h: 74, rot: -0.6 }), { long: true, rw: 280 })}
        ${hang(`<div class="wall" style="width:min(440px,94vw)">${joined(Array(5).fill({ html: '', h: '20%' }), 440)}<div class="over">${poster}</div></div>`, { rope: 18, rw: 300, d: 0.1 })}</div>
      <div class="stack">${hang(plank(`<div style="display:flex;gap:16px">${CATS.map(([k, l]) => `<button class="tab pt ${this.cat === k ? 'on' : 'off'}" data-cat="${k}" style="font:19px var(--ft)">${l}</button>`).join('')}</div>`, { w: 680, h: 66, rot: 0.4 }), { long: true, rw: 460, style: 'margin-top:80px' })}
        ${hang('<div id="opts"></div>', { rope: 14, rw: 460, d: 0.1 })}
        <div class="row">${hang(plank(t('AU HASARD'), { a: 'rand', w: 240, h: 72, rot: -0.7 }), { rope: 22, rw: 150, d: 0.2 })}${hang(plank(t('VALIDER'), { a: 'ok', w: 240, h: 72, rot: 0.6 }), { rope: 22, rw: 150, d: 0.25 })}</div></div>
    </div>`, 'wide');
    this.preview = new Preview($('#pv')); this.preview.set(o);
    this.ui.querySelectorAll('[data-cat]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); this.cat = b.dataset.cat; this.ui.querySelectorAll('[data-cat]').forEach((x) => { x.classList.toggle('on', x === b); x.classList.toggle('off', x !== b); }); this.customOpts(); });
    $('#cname').oninput = (e) => { this.outfit.name = e.target.value; };
    $('#cname').onkeydown = (e) => e.stopPropagation();
    this.customOpts();
    this.bind({ rand: () => { const n = this.outfit.name, ph = this.outfit.photo; this.outfit = { ...randomOutfit(Math.random, n), photo: ph }; this.showCustom(back); }, ok: () => { this.outfit = cleanOutfit(this.outfit); saveOutfit(this.outfit); this.preview = null; back(); } });
  }
  customOpts() {
    const o = this.outfit, el = $('#opts'); if (!el) return;
    const opt = (k) => OUTFIT_OPTIONS[k].map(([id, lab]) => `<button class="tab pt ${o[k] === id ? 'on' : 'off'}" data-k="${k}" data-v="${id}" style="font:19px var(--ft)">${lab}</button>`).join('');
    const sw = (k, pal) => PALETTES[pal].map((c) => `<button class="sw${o[k] === c ? ' sel' : ''}" data-k="${k}" data-c="${c}" style="background:${hex(c)}" aria-label="couleur"></button>`).join('');
    const R = (lab, html) => ({ html: `<div class="grid" style="grid-template-columns:150px 1fr"><span class="pt hd" style="font:20px var(--fh);text-align:right;padding-right:14px">${lab}</span><span style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;white-space:normal">${html}</span></div>`, h: 64 });
    const C = {
      chapeau: [R('FORME', opt('hat')), R('COULEUR', sw('hatColor', 'hat'))],
      haut: [R('FORME', opt('top')), R('COULEUR', sw('topColor', 'top')), R('MOTIF', opt('pattern')), R('GILET, VESTE', sw('vestColor', 'vest'))],
      bas: [R('FORME', opt('bottom')), R('COULEUR', sw('bottomColor', 'bottom'))],
      bottes: [R('CUIR', sw('boots', 'boots'))],
      bandana: [R('BANDANA', opt('bandana')), R('COULEUR', sw('bandanaColor', 'bandana'))],
      visage: [R('PILOSITÉ', opt('face')), R('PEAU', sw('skin', 'skin')), R('CHEVEUX', sw('hair', 'hair'))].concat(o.photo ? [{ html: t('Ta photo remplace le visage dessiné (onglet Photo)', '18px var(--ft)'), h: 56 }] : []),
      photo: [{ html: t('Ta photo devient un visage', '21px var(--ft)') + hd('LOW POLY', 21), h: 62 },
        { html: '<div class="crop" id="crop"><canvas width="180" height="225"></canvas><div class="guide"></div></div><span class="arrow" aria-hidden="true">&gt;</span><canvas class="facepv" id="facepv" width="128" height="160"></canvas><input type="range" id="fzoom" min="0.25" max="2.2" step="0.01" value="1" aria-label="zoom">', h: 196 },
        { html: t('Yeux sur la ligne, visage dans l’ovale · glisser, molette = zoom', '18px var(--ft)'), h: 58 },
        { html: `<label class="tab pt on" style="font:19px var(--ft)">Choisir une photo<input type="file" accept="image/*" id="ffile" hidden></label>${t('·')}<button class="tab pt" id="fok" style="font:19px var(--ft)" disabled>Garder ce visage</button>${t('·')}<button class="tab pt off" id="fdel" style="font:19px var(--ft)"${o.photo ? '' : ' disabled'}>Visage dessiné</button>`, h: 64 }],
    };
    el.innerHTML = joined(C[this.cat], 680); this.tieRopes();
    if (this.cat === 'photo') photoEditor(el, o.photo, (r) => {
      if (r) { o.photo = r.photo; o.skin = r.skin; o.hair = r.hair; this.toast('Visage appliqué : peau et cheveux accordés à ta photo.'); } else o.photo = null;
      this.preview.set(o); this.customOpts();
    }, false);
    el.querySelectorAll('[data-k]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); const k = b.dataset.k; o[k] = b.dataset.c !== undefined ? +b.dataset.c : b.dataset.v;
      el.querySelectorAll(`[data-k="${k}"]`).forEach((x) => { const on = x === b; if (x.classList.contains('sw')) x.classList.toggle('sel', on); else { x.classList.toggle('on', on); x.classList.toggle('off', !on); } }); this.preview.set(o); });
  }
  // ----- solo : nombre d'adversaires, difficulté -----
  // tirage de 3 épreuves parmi 7 (mélange équitable) ; refait à chaque ouverture de l'écran ou sur « Nouveau tirage »
  drawModes() { return drawModes(3); }
  showSolo(keepDraw = false) {
    this.state = 'solo'; const p = this.prefs;
    if (!keepDraw || !this.soloDraw) this.soloDraw = this.drawModes();
    const D = this.soloDraw;
    // les 3 épreuves dans l'ordre où elles seront jouées : numéro + nom + une ligne, reliées par des flèches
    const card = (m, i) => hang(plank(`<span class="stepn">${i + 1}</span>` + hd(MODES[m].name.toUpperCase(), 20), { w: 270, h: 62, rot: [-0.6, 0.4, 0.7][i] }) + plank(t(MODES[m].card, '16px var(--ft)'), { w: 256, h: 50, rot: [0.5, -0.3, -0.5][i] }), { rope: 12, rw: 180, d: 0.1 + i * 0.05 });
    this.panel(`${hang(plank(hd('PARTIE SOLO', 44), { w: 440, h: 80, rot: 0.5 }) + plank(t('Une série de 3 épreuves, jouées dans cet ordre :', '19px var(--ft)'), { w: 500, h: 50, rot: -0.5 }), { long: true, rw: 280, style: 'margin-top:10px' })}
      <div class="steps">${D.map((m, i) => (i ? '<span class="sarr"></span>' : '') + card(m, i)).join('')}</div>
      ${hang(plank(t('LANCER LA SÉRIE'), { a: 'go', w: 460, h: 96, rot: -0.4, cls: 'cta' }), { rope: 20, rw: 280, d: 0.2 })}
      ${hang(joined([hd('ADVERSAIRES', 23) + `<button class="tab pt" data-n="-1" style="font:28px var(--fh);margin-left:14px">-</button>${t(p.bots, '34px var(--fh)', 'gold')}<button class="tab pt" data-n="1" style="font:28px var(--fh)">+</button>`.replace(`>${p.bots}<`, ` id="nbv">${p.bots}<`),
        hd('DIFFICULTÉ', 23) + Object.entries(DIFFICULTY).map(([k, d]) => `<button class="tab pt ${p.difficulty === k ? 'on' : 'off'}" data-d="${k}" style="font:22px var(--ft)">${d.name}</button>`).join('')], 560, { h: 58 }), { rope: 16, rw: 360, d: 0.3 })}
      <div class="row" style="gap:10px">${hang(plank(t('RETOUR', '20px var(--fh)'), { a: 'back', w: 190, h: 54, rot: 0.7, cls: 'sec' }), { rope: 12, rw: 120, d: 0.4 })}${hang(plank(t('AUTRE TIRAGE', '20px var(--fh)'), { a: 'reroll', w: 230, h: 54, rot: -0.5, cls: 'sec' }), { rope: 12, rw: 140, d: 0.42 })}</div>`);
    this.ui.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => { p.bots = Math.max(1, Math.min(7, p.bots + +b.dataset.n)); $('#nbv').textContent = p.bots; });
    this.ui.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => { p.difficulty = b.dataset.d; this.ui.querySelectorAll('[data-d]').forEach((x) => { x.classList.toggle('on', x === b); x.classList.toggle('off', x !== b); }); });
    this.bind({ back: () => this.showMenu(), reroll: () => this.showSolo(), go: () => { savePrefs(p); this.startSeries({ order: this.soloDraw }); } });
  }
  startSeries(same = null) {
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const parts = same?.parts || [{ id: 'moi', outfit: this.outfit, bot: false }, ...Array.from({ length: this.prefs.bots }, (_, i) => ({ id: 'ia' + i, bot: true, outfit: randomOutfit(Math.random, names[i % names.length]) }))];
    // trois épreuves tirées au hasard parmi les sept (ordre aléatoire)
    const order = this.drawModes();
    this.series = new Series(parts, this.prefs.difficulty, same?.order || order);
    this.showIntro();
  }

  // ----- écran de transition : prochaine épreuve et ses règles -----
  showIntro() {
    this.state = 'intro'; const S = this.series, M = S.M; this.clearZones(); this.hud.style.display = 'none';
    const camps = S.mode === 'pigeon' ? [{ html: t(S.participants.filter((p, i) => i % 2 === 0).map((p) => esc(p.name)).join(', '), '19px var(--ft)') + hd('CONTRE', 18) + t(S.participants.filter((p, i) => i % 2 === 1).map((p) => esc(p.name)).join(', '), '19px var(--ft)'), h: 62 }] : [];
    this.panel(`${hang(plank(t(`ÉPREUVE ${S.roundNo} / ${S.order?.length || 3}`, '23px var(--fh)'), { w: 400, h: 60, rot: -0.6 }) + plank(hd(M.name.toUpperCase(), 56), { w: 740, h: 108, rot: 0.4 }) + plank(t(M.goal, '23px var(--ft)'), { w: 620, h: 66, rot: -0.3 }), { long: true, bat: true, rw: 220, style: 'margin-top:34px' })}
      ${hang(joined(camps.concat(M.brief.map((r, i) => ({ html: t(i + 1 + '.', '24px var(--fh)', 'gold') + t(r, '22px var(--ft)'), h: 62 }))).concat(M.keys ? [{ html: hd('COMMANDES', 16) + t(document.body.classList.contains('touch') ? M.keys.touch : M.keys.pc, '17px var(--ft)'), h: 56 }] : []), 820), { rope: 18, rw: 220, d: 0.15 })}
      ${hang(this.net ? plank(t('Départ dans ', '22px var(--ft)') + t('<span id="cd"></span> s', '26px var(--fh)'), { w: 300, h: 70 }) : plank(t('C’EST PARTI ! <span id="cd"></span>'), { a: 'go', w: 300, h: 78, rot: -0.7 }), { rope: 26, rw: 180, d: 0.25 })}`, 'intro');
    if (this.net) { let n = Math.round(this.phaseDur || 8); const tick = () => { if (this.state !== 'intro') return; const e = $('#cd'); if (e) e.textContent = Math.max(0, n--); this.cdT = setTimeout(tick, 1000); }; tick(); return; }
    let n = 8; const tick = () => { if (this.state !== 'intro') return; $('#cd').textContent = n; if (n-- <= 0) return this.beginRound(); this.cdT = setTimeout(tick, 1000); }; tick();
    this.bind({ go: () => { clearTimeout(this.cdT); this.beginRound(); } });
  }
  beginRound() {
    clearTimeout(this.cdT); this.hide(); this.dropSkip(); this.out = false; this.outT = 0; this.ff = false;
    this.round = this.api.startRound(this.series.roundSpec());
    this.state = 'play'; this.t = 0; this.endT = null; this.buildZones();
    this.hud.style.display = 'block';
    this.api.focus?.();
  }

  // ----- chaque image -----
  update(dt) {
    this.preview?.render(dt);
    if (this.state === 'skip' && this.round) {
      const R = this.round; this.skipT += dt;
      if ((this.skipLiveT = (this.skipLiveT || 0) + dt) > 0.4) { this.skipLiveT = 0; const el = $('#skiplive'); if (el) el.innerHTML = this.skipTable(); const e2 = $('#skipt'); if (e2) e2.textContent = `(${fmtT(Math.max(0, (MODES[R.mode].duration || 60) - R.t))})`; }
      if (R.over) { this.ff = false; this.out = false; this.api.fastResolve?.(false); const res = this.series.finishTurn(R); if (res === 'nextTurn') this.showTurn(); else this.showResults(); }
      return;
    }
    if (this.state !== 'play' || !this.round) return;
    const R = this.round;
    { const me = this.myRec(R);
      // le joueur n'a plus rien à faire dans la manche (assommé, sans chaise, éjecté, arrivé) : on peut passer aux résultats
      const done = me && (R.mode === 'dm' ? me.h.ko : R.mode === 'chairs' ? !R.alive.has(me.pid) : R.mode === 'parkour' ? (me.stats.tried && R.pk?.A?.rec !== me) : R.mode === 'mine' ? !!me.stats.finished : false);
      if (!this.net && done && !R.over && !this.out) { this.outT = (this.outT || 0) + dt; if (this.outT > 1.6) this.offerSkip(R.mode === 'mine' ? `Arrivé ${me.stats.place === 1 ? '1er' : me.stats.place + 'e'} !` : R.mode === 'parkour' ? (me.stats.finished ? `Arrivé en ${me.stats.time.toFixed(1)} s !` : me.stats.falls ? 'Chute : essai terminé' : 'Temps écoulé') : R.mode === 'chairs' ? 'Éliminé : pas de chaise' : 'Éliminé !'); }
      // parcours : l'accéléré (touche F ou bouton) ne vaut que pour l'essai des autres
      if (R.mode === 'parkour' && !this.net) { const A = R.pk?.A; if ((!A || A.rec === me) && this.ff) this.ff = false; } }
    this.updateZones(dt);
    this.hud.innerHTML = this.hudHtml(R);
    if (R.over && !this.net) {
      this.endT ??= 0; this.endT += dt;
      // (Quilles : une quille a touché le lanceur -> tableau des scores presque aussitôt)
      if (this.endT > (R.instantEnd ? 0.7 : 2.8)) { const res = this.series.finishTurn(R); if (res === 'nextTurn') this.showTurn(); else this.showResults(); }
    }
  }
  // téléphone : une seule ligne discrète (temps restant + l'objectif du moment)
  hudCompact(R, me, M, tl) {
    let goal = '';
    if (me?.h.ko) goal = '<span class="warn">K.O.</span>';
    else if (R.mode === 'dm') goal = `Debout <b>${R.players.filter((r) => !r.h.ko).length}</b>/${R.players.length}`;
    else if (R.mode === 'koth') { const z = activeZone(R), o = R.players.find((r) => r.pid === z.owner);
      goal = `Zone : <b>${z.name}</b> · ${z.contested ? '<span class="warn">contestée</span>' : o ? (o === me ? '<b>à toi</b>' : `à ${esc(o.name)}`) : 'libre'}`; }
    else if (R.mode === 'pigeon') { const pg = R.players.filter((r) => !R.shooters.has(r.i));
      goal = (me && R.shooters.has(me.i) ? 'Tireur : <b>lance un meuble</b>' : 'Pigeon : <b>esquive</b>') + ` · ${pg.filter((r) => !r.h.ko).length}/${pg.length}`; }
    else if (R.mode === 'chairs') goal = this.chairsGoal(R, me);
    else if (R.mode === 'quilles') goal = me?.i === R.thrower ? 'Lanceur : <b>pousse les tonneaux</b>' : `Quille : <b>franchis la ligne</b> ·${Math.round((me?.stats.prog || 0) * 100)} %`;
    else if (R.mode === 'parkour') goal = this.parkourGoal(R, me, true);
    else if (R.mode === 'mine') goal = this.mineGoal(R, me);
    else if (R.mode === 'joute') goal = this.jouteGoal(me);
    else if (R.mode === 'lasso') goal = this.lassoGoal(me);
    else if (R.mode === 'diligence') goal = this.diligenceGoal(me, true);
    else if (R.mode === 'train') goal = this.trainGoal(me, true);
    if (R.over) goal = R.mode === 'pigeon' ? (R.winner === 'tireurs' ? 'Les tireurs gagnent !' : 'Les pigeons ont tenu !') : R.mode === 'quilles' ? (R.winner === 'lanceur' ? 'Le lanceur a tenu !' : `Le lanceur touché ${R.reaches} fois !`) : 'Fin de la manche !';
    const showT = !['chairs', 'parkour'].includes(R.mode);
    return `<div class="mt compact">${showT ? `<span class="time">${fmtT(tl)}</span> ` : ''}${goal}</div>${R.mode === 'parkour' ? this.parkourExtra(R, me) : R.mode === 'mine' ? this.mineExtra(R, me) : ''}`;
  }
  hudHtml(R) {
    const me = this.myRec(R), M = MODES[R.mode];
    const tl = R.mode === 'pigeon' || R.mode === 'quilles' ? M.turn - R.t : M.duration - R.t;
    if (document.body.classList.contains('touch')) return this.hudCompact(R, me, M, tl);
    let html = `<div class="mt">${M.name}${R.mode === 'pigeon' || R.mode === 'quilles' ? ` · tour ${R.turn + 1}/2` : ''}${['chairs', 'parkour', 'mine'].includes(R.mode) ? '' : ` <span class="time">${fmtT(tl)}</span>`}</div>`;
    if (R.mode === 'chairs') html += `<div class="sub">${this.chairsGoal(R, me)}</div>`;
    if (R.mode === 'quilles') { const th = R.players.find((r) => r.i === R.thrower);
      html += me?.i === R.thrower ? `<div class="sub role">Tu es le <b>lanceur</b> (vue subjective) : glisse de côté (Q / D) — tu te cales tout seul devant le tonneau le plus proche —, vise, puis clic gauche maintenu et relâché pour le pousser (clic droit : le soulever, puis clic gauche pour le lancer).</div>`
        : `<div class="sub role">Tu es une <b>quille</b> : remonte la piste et touche <b>${esc(th?.name || 'le lanceur')}</b> ; esquive les tonneaux (Maj : courir, Espace : sauter).</div>`;
      html += `<div class="sub">Tonneaux lancés : <b>${th?.stats.throws || 0}</b> · quilles renversées : <b>${th?.stats.downs || 0}</b> · touches : <b>${R.reaches || 0}</b>${me && me.i !== R.thrower ? ` · ta progression : <b>${Math.round((me.stats.prog || 0) * 100)} %</b>` : ''}</div>`;
      const rc = R.log?.filter((l) => l.type === 'reach' && R.t - l.t < 2.5).pop(); if (rc) html += `<div class="over">${esc(rc.who)} franchit la ligne d’arrivée !</div>`; }
    if (R.mode === 'parkour') html += `<div class="sub">${this.parkourGoal(R, me, false)}</div>${this.parkourExtra(R, me)}`;
    if (R.mode === 'mine') html += `<div class="sub">${this.mineGoal(R, me)}</div>${this.mineExtra(R, me)}`;
    if (R.mode === 'joute') html += `<div class="sub">${this.jouteGoal(me)}</div>`;
    if (R.mode === 'lasso') html += `<div class="sub">${this.lassoGoal(me)}</div>`;
    if (R.mode === 'diligence') html += `<div class="sub">${this.diligenceGoal(me, false)}</div>`;
    if (R.mode === 'train') html += this.trainGoal(me, false);
    if (R.mode === 'dm') { const up = R.players.filter((r) => !r.h.ko), guests = R.players.filter((r) => r.joined);
      html += `<div class="sub">Encore debout : <b>${up.length}</b> / ${R.players.length}${guests.length ? ` (dont ${guests.length} client${guests.length > 1 ? 's' : ''} entré${guests.length > 1 ? 's' : ''} dans la bagarre)` : ''} · tes éliminations : <b>${me?.stats.elims ?? 0}</b></div>`;
      const j = R.log?.filter((l) => l.type === 'join' && R.t - l.t < 4).pop(); if (j) html += `<div class="sub warn">${esc(j.who)} entre dans la bagarre !</div>`; }
    if (R.mode === 'koth') {
      const z = activeZone(R), zi = R.zones.indexOf(z), o = R.players.find((r) => r.pid === z.owner), zl = M.zoneTime * (zi + 1) - R.t;
      html += `<div class="zones">${R.zones.map((x, i) => `<span class="zn${x === z ? ' on' : ''}${x === z && x.contested ? ' cont' : ''}${i < zi ? ' done' : ''}">${i + 1}. ${x.name}</span>`).join('')}</div>`;
      html += `<div class="sub">Zone à prendre : <b>${z.name}</b> · encore <b>${fmtT(zl)}</b> · ${z.contested ? '<span class="warn">contestée !</span>' : o ? `tenue par <b style="color:${hex(o.h.outfit.topColor)}">${esc(o.name)}</b>` : 'libre'}${z.cap ? ` · capture ${Math.round(z.cap.prog * 100)} %` : ''}</div>`;
      if (R.t - zi * M.zoneTime < 3.5) html += `<div class="over">${zi ? 'Changement de zone : ' : 'Première zone : '}${z.name} !</div>`;
      html += `<div class="scores">${[...R.players].sort((a, b) => b.score - a.score).map((r) => `<span${r === me ? ' class="me"' : ''}><i style="background:${hex(r.h.outfit.topColor)}"></i>${esc(r.name)} <b>${Math.floor(r.score)}</b></span>`).join('')}</div>`;
    }
    if (R.mode === 'pigeon') {
      const sh = R.players.filter((r) => R.shooters.has(r.i)), pg = R.players.filter((r) => !R.shooters.has(r.i)), up = pg.filter((r) => !r.h.ko);
      const iShoot = me && R.shooters.has(me.i);
      html += iShoot ? `<div class="sub role">Tu es <b>tireur</b> : ${document.body.classList.contains('touch') ? 'tu vises en glissant le doigt, maintiens Lancer puis relâche. Le meuble suivant arrive tout seul dans tes mains.' : 'tu vises à la souris (la courbe montre où ça tombe), maintiens le clic gauche pour la puissance, relâche. Le meuble suivant arrive tout seul dans tes mains.'}</div>`
        : `<div class="sub role">Tu es <b>pigeon</b> : bouge, esquive, tiens ${fmtT(tl)} dans la zone.</div>`;
      html += `<div class="sub">Tireurs : ${sh.map((r) => esc(r.name)).join(', ')} · touches <b>${sh.reduce((a, r) => a + r.stats.thrHits, 0)}</b> / ${sh.reduce((a, r) => a + r.stats.throws, 0)} lancers</div>`;
      html += `<div class="sub">Pigeons encore debout : <b>${up.length}</b> / ${pg.length}</div>`;
    }
    if (me?.h.ko) html += `<div class="sub warn">${R.mode === 'koth' ? 'K.O. : retour en jeu dans un instant…' : 'K.O. : tu regardes la fin de la manche'}</div>`;
    if (R.over) html += `<div class="over">${R.mode === 'pigeon' ? (R.winner === 'tireurs' ? 'Les tireurs gagnent le tour !' : 'Les pigeons ont tenu !') : R.mode === 'quilles' ? (R.winner === 'lanceur' ? 'Le lanceur a tenu !' : (R.players.some((r) => !r.bot && r.name === R.reachedBy) ? 'Tu franchis la ligne et tu gagnes !' : `${R.reachedBy} franchit la ligne et gagne !`)) : 'Fin de la manche !'}</div>`;
    return html;
  }
  chairsGoal(R, me) {
    const alive = R.players.filter((r) => R.alive.has(r.pid)).length, chairs = R.chairs.filter((c) => !c.removed).length;
    const st = `En lice <b>${alive}</b> · chaises <b>${chairs}</b>`;
    if (me && !R.alive.has(me.pid)) return `<span class="warn">Éliminé</span> · ${st}`;
    if (R.phase === 'ready') return `Prépare-toi… · ${st}`;
    if (R.phase === 'music') return `La musique joue : <b>tourne autour des chaises</b> · ${st}`;
    if (R.phase === 'stop') { if (me?.validT != null) return '<b>Place validée !</b> Tu restes en lice';
      if (me?.h.seat) { const k = Math.min(1, (me.hold || 0) / 2); return `Tiens bon : <b>${(2 - 2 * k).toFixed(1)} s</b> <span class="resv"><i style="width:${Math.round(k * 100)}%"></i></span> (maintiens pour t’accrocher)`; }
      const left = R.chairs.filter((c) => !c.removed && !c.occupant).length;
      return left ? '<span class="warn big">ASSIEDS-TOI !</span>' : '<span class="warn big">DÉLOGE QUELQU’UN !</span>'; }
    if (R.phase === 'judge') return R.lastOut?.length ? `<span class="warn">Éliminé : ${R.lastOut.map(esc).join(', ')}</span>` : st;
    return `Une chaise de moins… · ${st}`;
  }
  // parcours : chrono de l'essai en cours, obstacle du moment (et comment le passer), chutes
  parkourGoal(R, me, short) {
    const A = R.pk?.A; if (!A) return 'Fin du parcours !';
    const mine = A.rec === me, who = mine ? '<b>Ton essai</b>' : `Essai de <b>${esc(A.rec.name)}</b>`, k = `essai ${A.try || 1}/3 · joueur ${R.pk.k + 1}/${R.order.length}`;
    if (R.t < A.t0) return `${who} (${k}) · départ dans <b class="big">${Math.ceil(A.t0 - R.t)}</b>`;
    const el = Math.min(PK_LIMIT, R.t - A.t0), x = A.rec.h.parts.trunk.rb.translation().x, oi = Math.max(0, pkObstacle(x)), o = PK_OBST[oi];
    if (A.phase === 'done') return `${who} : ${A.rec.stats.finished ? `<b>arrivé en ${A.rec.stats.time.toFixed(1)} s</b>` : A.why === 'chute' ? `<span class="warn">chute, essai ${A.try}/3 terminé</span>` : `<span class="warn">temps écoulé (essai ${A.try}/3)</span>`}${!A.last ? ' · on repart du début…' : ` · meilleur : ${Math.round(100 * (A.rec.stats.prog || 0))} %`}`;
    return `${who} · <span class="time">${el.toFixed(1)} s</span> · ${o.name}${short ? '' : ` <i class="hint">(${o.hint})</i>`}`;
  }
  // Joute (atelier) : allure et vitesse du cheval
  diligenceGoal(me, compact) {
    const R = this.round, L = R?.dil; if (!L || !me) return '';
    const W = L.W, wheels = W.wheels.filter((w) => !w.off).length, caisse = Math.round((1 - W.lost.planks / W.plankTotal) * 100);
    const horses = W.horses.filter((H) => !H.neutral).length, cav = R.players.filter((r) => r.team === 'cavalier'), up = cav.filter((r) => !r.out).length;
    const prog = Math.round(L.maxProgress * 100), drv = L.driver, onBench = drv && drv.h.seat;
    const bar = compact ? `arrivée <b>${prog} %</b>` : `<span class="bar" style="width:110px"><i style="width:${prog}%;background:#d9a441"></i></span> ${prog} %`;
    const st = `roues <b${wheels <= 3 ? ' class="warn"' : ''}>${wheels}</b>/4 · caisse <b${caisse < 55 ? ' class="warn"' : ''}>${caisse} %</b> · chevaux <b${horses < 2 ? ' class="warn"' : ''}>${horses}</b>/2${onBench ? '' : ' · <b class="warn">conducteur à terre</b>'}`;
    if (R.over) return `<b>${L.msg || 'Fin de la manche'}</b>`;
    if (me.team === 'cocher') return compact ? `${bar}<span class="tsep"> · </span>${st}` : `Tu conduis la <b>diligence</b> : atteins l’arrivée ! ${bar}<br>${st} · cavaliers en selle <b>${up}</b>/${cav.length}`;
    const lives = me.out ? '' : `vies <b>${'●'.repeat(Math.max(0, 3 - (me.falls || 0)))}${'○'.repeat(Math.min(3, me.falls || 0))}</b><span class="tsep"> · </span>`;
    const role = me.out ? '<b class="warn">Éliminé</b> (tu suis la diligence)' : 'Détruis la diligence, ses roues, ses chevaux ou son conducteur !';
    return compact ? `${me.out ? '<b class="warn">Éliminé</b><span class="tsep"> · </span>' : lives}${bar}<span class="tsep"> · </span>${st}` : `${role} ${lives}${bar}<br>${st} · cavaliers en selle <b>${up}</b>/${cav.length}`;
  }
  // Train fou : position dans le train, progression vers la locomotive, prochain détachement, tunnel en approche, classement
  trainGoal(me, compact) {
    const R = this.round, T = R?.train; if (!T || !me) return '';
    if (R.over) return compact ? `<b>${esc(T.msg || 'Fin de la manche')}</b>` : `<div class="over">${esc(T.msg || 'Fin de la manche')}</div>`;
    const nW = T.wagons.length, w = T.wagons[me.wagon], prog = Math.round((me.stats.prog || 0) * 100);
    const pos = me.out ? `<b class="warn">Éliminé</b> (${esc(me.why || '')})` : w ? `wagon <b>${me.wagon + 1}</b>/${nW} · ${w.name}` : 'entre deux wagons';
    const cut = T.cutIdx < T.nCut ? Math.max(0, T.cutT[T.cutIdx] - R.t) : null;
    const cutTxt = cut == null ? 'plus de détachement' : `détachement dans <b${cut < 3.5 ? ' class="warn"' : ''}>${cut.toFixed(0)} s</b>` + (me.wagon === T.cutIdx && !me.out ? ' <b class="warn">— TU ES SUR LE DERNIER WAGON !</b>' : '');
    const tn = T.tunnelNext, tunTxt = tn && tn.dt < 12 ? (tn.low ? `<b class="warn">tunnel BAS dans ${tn.dt.toFixed(0)} s : descends des toits !</b>` : `tunnel haut dans ${tn.dt.toFixed(0)} s`) : '';
    const alive = R.players.filter((r) => !r.out), order = [...alive].sort((a, b) => (b.stats.prog || 0) - (a.stats.prog || 0)), rank = order.indexOf(me) + 1;
    const bar = compact ? `loco <b>${prog} %</b>` : `<span class="bar" style="width:120px"><i style="width:${prog}%;background:#d9a441"></i></span> ${prog} % jusqu’à la locomotive`;
    if (compact) return `${pos}<span class="tsep"> · </span>${bar}${rank ? `<span class="tsep"> · </span>${rank}<sup>e</sup>` : ''}<span class="tsep"> · </span>${cutTxt}${tunTxt ? '<span class="tsep"> · </span>' + tunTxt : ''}`;
    let html = `<div class="sub">${pos} · ${bar}</div><div class="sub">${cutTxt}${tunTxt ? ' · ' + tunTxt : ''}</div>`;
    html += `<div class="scores">${order.map((r) => `<span${r === me ? ' class="me"' : ''}><i style="background:${hex(r.h.outfit.topColor)}"></i>${esc(r.name)} <b>${Math.round((r.stats.prog || 0) * 100)} %</b></span>`).join('')}${R.players.filter((r) => r.out).map((r) => `<span class="out"><s>${esc(r.name)}</s></span>`).join('')}</div>`;
    if (T.msg && R.t - (T.msgT ?? -9) < 2.5) html += `<div class="over">${esc(T.msg)}</div>`;
    return html;
  }
  lassoGoal(me) {
    const R = this.round, L = R?.lasso; if (!L || !me) return '';
    const cav = R.players.filter((r) => r.team === 'cav'), pied = R.players.filter((r) => r.team === 'pied');
    const actifs = cav.filter((r) => !r.out).length, libres = pied.filter((r) => !r.out).length, held = L.caps.find((c) => c.v === me);
    // en premier : le score des deux équipes (prisonniers validés, cavaliers encore actifs / KO)
    const enSelle = cav.filter((r) => !r.out && r.h.seat).length, head = `<b class="big">${L.valid}</b> capture${L.valid > 1 ? 's' : ''} · cavaliers en selle <b>${enSelle}</b>/${cav.length}${L.ko ? ` · <b class="warn">${L.ko} KO</b>` : ''}`;
    let line = '';
    if (me.team === 'cav') {
      const mine = L.caps.filter((c) => c.by === me).length, free = Math.max(0, 3 - mine - (me.loop ? 1 : 0));
      line = me.out ? '<span class="warn">KO : fin de ta partie</span>' : !me.h.seat ? `<span class="warn">À terre ! Remonte sur ton cheval</span> (santé ${Math.max(0, Math.round(me.h.hp))})` : `lassos <b>${'●'.repeat(free)}${'○'.repeat(3 - free)}</b>` + (mine ? ` · <b>${mine}</b> au bout de ta corde : <b>à l’enclos !</b>` : ' · capture le plus de piétons possible');
    } else line = held ? `<span class="warn">Attrapé par ${held.by.name} !</span> <b>${Math.round(Math.min(1, me.struggle) * 100)} %</b>` : me.respawnT ? 'Capturé… tu reviens en jeu' : 'Piéton : fais tomber les cavaliers, puis mets-les KO';
    const end = R.over && L.msg ? `<br><b>${L.msg}</b>` : '';
    return `${head}<span class="tsep"> · </span><br>${line}${end}`;
  }
  jouteGoal(me) {
    const R = this.round, JT = R?.joute; if (!JT) return '';
    const dots = (r) => (JT.results || []).map((x) => (x.winner === r ? '●' : x.winner ? '○' : '–')).join(' ') || '·';
    const duel = R.duel || [], score = duel.map((r) => `${r.name} <b>${r.stats.won}</b> <span class="dim">${dots(r)}</span>`).join(' &nbsp;·&nbsp; ');
    const H = me?.horse; let line = '';
    if (JT.phase === 'charge' && H) {
      if (H.fallen) line = '<span class="warn">Ton cheval est à terre !</span>';
      else if (!me.h.seat) line = '<span class="warn">Désarçonné !</span>';
      else { const pk = me.pk, bar = (pk?.ph === 'prepa' || pk?.ph === 'armé') ? ` · tension <b>${'▮'.repeat(Math.round(pk.c * 5))}${'▯'.repeat(5 - Math.round(pk.c * 5))}</b>` : '';
        const now = (pk?.ph === 'prepa' || pk?.ph === 'armé') ? ' · <b class="warn">ARMÉE</b>' : '';
        line = `<b>${H.gait.toUpperCase()}</b> · <b class="big">${Math.max(0, Math.round(H.speed * 3.6))}</b> km/h${bar}${now}${me.grip ? '' : ' · <span class="warn">tu as lâché le pommeau !</span>'}`; } }
    else line = `<b>${JT.msg || ''}</b>`;
    if (me?.spectator) { const k = (JT.pairs || []).findIndex((p, i) => i > (JT.duelIdx ?? 0) && p.includes(me.h.index)); line = `<b>${JT.msg || ''}</b> · <span class="dim">Tribunes : ${k > 0 ? `ton duel est le n° ${k + 1}` : 'tes duels sont finis'} · victoires <b>${me.stats.duelWon || 0}</b></span>`; }
    const mc = JT.maxCharges || 3;
    return `${line}<br><span class="small">${JT.final ? 'Finale · ' : (JT.pairs?.length > 1 ? `Duel ${(JT.duelIdx ?? 0) + 1} / ${JT.pairs.length} · ` : '')}Charge ${Math.min(mc, JT.n + (JT.phase === 'result' ? 0 : 1))} / ${mc} · ${score}</span>`;
  }
  // Train de la mine : place, vitesse, distance, état des roues
  minePlace(R, me) { const L = [...R.players].sort((a, b) => ((b.stats.finished || 0) - (a.stats.finished || 0)) || (a.stats.finished && b.stats.finished ? a.stats.place - b.stats.place : b.s - a.s)); return L.indexOf(me) + 1; }
  mineGoal(R, me) {
    if (!me) return 'Descente !';
    const MR = R.mine; if (R.t < MR.t0) return `Départ dans <b class="big">${Math.ceil(MR.t0 - R.t)}</b> · pousse (Z) au signal !`;
    if (me.stats.finished) return `<b>Arrivé ${me.stats.place === 1 ? '1er' : me.stats.place + 'e'}</b> en ${me.stats.time.toFixed(1)} s`;
    const pl = this.minePlace(R, me), sp = Math.max(0, Math.round((me.cart.speed || 0) * 3.6));
    return `<b class="big">${pl}${pl === 1 ? 'er' : 'e'}</b>/${R.players.length} · <span class="time">${sp} km/h</span> · ${me.h.seat ? 'tiens bon !' : '<span class="warn">éjecté !</span>'}`;
  }
  mineExtra(R, me) {
    if (!me || R.t < R.mine.t0) return '';
    const pc = Math.round(100 * (me.stats.prog || 0)), D = me.cart.dmg;
    const wl = (i) => `<i style="background:${D[i] < 0.05 ? '#6c6' : D[i] < 0.4 ? '#dc4' : D[i] < 0.75 ? '#e83' : '#d33'}"></i>`;
    return `<div class="bal pk"><i style="width:${pc}%;background:#c89a3a"></i><span>${pc} %</span></div><div class="wheels" title="état des roues">${wl(0)}${wl(1)}<br>${wl(2)}${wl(3)}</div>`;
  }
  parkourExtra(R, me) {
    const A = R.pk?.A; let h = '';
    if (A && A.phase === 'go' && R.t >= A.t0) {
      const pc = Math.round(100 * (A.rec.stats.prog || 0)); h += `<div class="bal pk"><i style="width:${pc}%;background:#c89a3a"></i><span>${pc} %</span></div>`;
      if (A.rec === me && A.hint) h += `<div class="grabhint${A.hint.can ? ' can' : ''}">✋ ${A.rec.h.hang ? 'Accroché : balance-toi, relâche pour t’élancer (et ré-appuie pour la suivante)' : A.hint.can ? 'À portée : maintiens S’agripper !' : (A.hint.kind === 'fil' ? 'Fil' : 'Barre') + ' en vue : saute et agrippe-toi'}</div>`;
      const cp = R.log?.filter((l) => l.type === 'cp' && R.t - l.t < 1.6).pop(); if (cp) h += `<div class="sub ok">Obstacle franchi !</div>`;
    }
    if (A && A.rec !== me && !this.out) h += `<div class="ffbtn${this.ff ? ' on' : ''}" data-a="pkff">${this.ff ? '▶▶ accéléré' : '▶▶ Accélérer'} <small>${document.body.classList.contains('touch') ? '' : '(F)'}</small></div>`;
    return h;
  }

  // ----- fin d'un tour du Tir au pigeon -----
  showTurn() {
    this.state = 'turn'; const L = this.series.lastTurn; this.clearZones(); this.hud.style.display = 'none';
    const G = 'grid-template-columns:40px 1fr 90px 70px 1.6fr';
    const row = (c, f, k = []) => `<div class="grid" style="${G}">${c.map((x, i) => t(x, f[i] || f[f.length - 1], k[i] || '')).join('')}</div>`;
    const Q = L.mode === 'quilles';
    const title = Q ? (L.winner === 'lanceur' ? 'LE LANCEUR A TENU' : (L.rk.some((r) => !r.bot && r.name === L.reachedBy) ? 'TU AS FRANCHI LA LIGNE !' : `${esc(L.reachedBy || 'UNE QUILLE').toUpperCase()} A FRANCHI LA LIGNE !`)) : L.winner === 'tireurs' ? 'LES TIREURS GAGNENT LE TOUR' : 'LES PIGEONS ONT TENU';
    const detail = (r) => Q ? (r.stats.role === 'lanceur' ? `${r.stats.throws || 0} tonneaux · ${r.stats.downs || 0} renversé(s)` : `${Math.round((r.stats.prog || 0) * 100)} % · ${r.stats.dodges || 0} esq.${r.stats.reached ? ` · ${r.stats.reached} touche(s)` : ''}`)
      : r.stats.role === 'tireur' ? `${r.stats.touched || 0} touché(s) · ${r.stats.thrHits}/${r.stats.throws} · ${r.stats.thrKos} K.O.` : `${r.stats.survived ? 'a tenu' : 'tombé'} · ${Math.round(r.stats.surviveT)} s · ${r.stats.dodges} esq.`;
    this.panel(`${hang(plank(t(`${Q ? 'Quilles humaines' : 'Tir au pigeon'} · tour ${this.series.turn} / 2`, '20px var(--ft)'), { w: 440, h: 54, rot: 0.5 }) + plank(hd(title, 34), { w: 820, h: 84, rot: -0.4 }) + plank(t(Q ? 'Au tour suivant, un autre lanceur' : 'Au tour suivant, on inverse les rôles', '21px var(--ft)'), { w: 560, h: 58, rot: 0.4 }), { long: true, bat: true, rw: 240, style: 'margin-top:12px' })}
      ${hang(joined([row(['#', 'JOUEUR', 'RÔLE', 'SCORE', 'DÉTAIL'], ['16px var(--fh)'], Array(5).fill('hd'))].concat(L.rk.map((r) => row([r.rank, esc(r.name), r.stats.role, r.score.toFixed(1), detail(r)], ['22px var(--fh)', '21px var(--ft)', '19px var(--ft)', '21px var(--fh)', '18px var(--ft)']))), 960, { h: 52 }), { rope: 18, rw: 300, d: 0.15 })}
      ${hang(this.net ? plank(t('Tour suivant dans un instant…', '20px var(--ft)'), { w: 380, h: 62 }) : plank(t('TOUR SUIVANT <span id="cd"></span>'), { a: 'go', w: 320, h: 74 }), { rope: 22, rw: 200, d: 0.25 })}`);
    if (this.net) return;
    let n = 6; const tick = () => { if (this.state !== 'turn') return; $('#cd').textContent = n; if (n-- <= 0) return this.beginRound(); this.cdT = setTimeout(tick, 1000); }; tick();
    this.bind({ go: () => this.beginRound() });
  }
  // ----- tableau des scores après une épreuve -----
  showResults() {
    this.state = 'results'; this.clearZones(); this.hud.style.display = 'none';
    const S = this.series, res = S.results[S.mi], mode = res.mode, totals = S.standings();
    // deux statistiques propres au mini-jeu, sous chaque affiche
    const sec = (v) => v == null ? '-' : (+v).toFixed(1) + ' s';
    const cols = { dm: [['élim.', (r) => r.stats.elims], ['dégâts', (r) => r.stats.dmg]],
      koth: [['contrôle', (r) => Math.round(r.stats.hold) + ' s'], ['captures', (r) => r.stats.captures]],
      pigeon: [['touches', (r) => `${r.stats.thrHits}/${r.stats.throws}`], ['esquives', (r) => r.stats.dodges]],
      chairs: [['manches', (r) => r.stats.survived || 0], ['réflexe', (r) => r.stats.reacts?.length ? sec(r.stats.reacts.reduce((a, b) => a + b, 0) / r.stats.reacts.length) : '-']],
      quilles: [['renversés', (r) => r.stats.downs || 0], ['montée', (r) => Math.round(50 * (r.stats.prog || 0)) + ' %'], ['esq.', (r) => r.stats.dodges || 0]],
      parkour: [['temps', (r) => r.stats.finished ? sec(r.stats.time) : r.stats.falls ? 'chute' : 'temps écoulé'], ['parcouru', (r) => Math.round(100 * (r.stats.prog || 0)) + ' %'], ['obstacles', (r) => Math.floor(r.stats.obstacles || 0) + '/7']] }[mode] || [];
    const ord = (n) => n === 1 ? '1er' : n + 'e';
    const list = res.list.filter((r) => !r.guest).slice(0, 8), n = list.length, W = n > 6 ? 118 : n > 4 ? 140 : 168, H = Math.round(W * 1.95);
    const outfitOf = (pid) => S.participants.find((p) => p.id === pid)?.outfit || null;
    const poster = (r, k) => { const o = outfitOf(r.pid), img = o ? `<img src="${portrait(o, () => { if (this.state === 'results') this.showResults(); })}" alt="" style="width:100%;height:100%;object-fit:cover;object-position:top">` : '';
      const fs = Math.round(W / 9);
      return wanted(img, `<span class="nm" style="font-size:${fs + 1}px;margin-top:3px">${ord(r.rank)} · ${esc(r.name).toUpperCase()}</span>`,
        `<span style="font:${fs - 2}px var(--ft);margin-top:2px">${cols.map(([h, f]) => `${h} ${f(r)}`).join(' · ')}</span>
         <span class="nm" style="font-size:${fs + 7}px;margin-top:4px">+${r.points} $</span><span style="font:${fs - 1}px var(--fh);letter-spacing:1px">TOTAL ${S.totals[r.pid].points} $</span>`,
        { w: W, h: H, ph: Math.round(W * 0.72), rot: [-1.4, 1.0, -0.6, 1.3, -1.1, 0.7, -1.2, 0.5][k % 8] }); };
    this.panel(`${hang(plank(t(`Épreuve ${S.roundNo} / ${S.order?.length || 3} terminée`, '20px var(--ft)'), { w: 420, h: 50, rot: 0.5 }) + plank(hd(MODES[mode].name.toUpperCase(), 40), { w: 520, h: 72, rot: -0.5 }) + plank(t('Vainqueur :', '21px var(--ft)') + hd(esc(res.list[0].name).toUpperCase(), 24), { w: 480, h: 54, rot: 0.6 }), { long: true, rw: 260, style: 'margin-top:8px' })}
      ${hang(`<div class="wall" style="width:${Math.min(1060, n * (W + 12) + 40)}px">${joined(Array(4).fill({ html: '', h: '25%' }), Math.min(1060, n * (W + 12) + 40))}<div class="over" style="flex-wrap:nowrap;gap:10px">${list.map(poster).join('')}</div></div>`, { rope: 16, rw: 300, d: 0.15 })}
      ${hang(plank(t('Général : ' + totals.slice(0, 3).map((x) => `${x.rank}. ${esc(x.name)} (${x.points} $)`).join(' · '), '18px var(--ft)'), { w: 760, h: 54, rot: -0.3 }), { rope: 10, rw: 300, d: 0.2 })}
      ${hang(this.net && !this.isHost() ? plank(t('L’hôte passe à la suite…', '20px var(--ft)'), { w: 360, h: 62 }) : plank(t(S.mi < 2 ? 'ÉPREUVE SUIVANTE' : 'CLASSEMENT FINAL'), { a: 'next', w: 320, h: 74, rot: 0.6 }), { rope: 22, rw: 200, d: 0.25 })}`, 'wide');
    this.bind({ next: () => { if (this.net) return this.net.send({ t: 'next' }); const r = S.next(); if (r === 'final') this.showFinal(); else this.showIntro(); } });
  }
  // ----- classement général et podium -----
  showFinal() {
    this.state = 'final'; const S = this.series, st = S.standings(); this.hud.style.display = 'none';
    const crate = (x, n, k) => x ? `<div class="crate">${plank(t(x.points + ' $', '17px var(--ft)'), { w: 106, h: 36, rot: 0.8 })}${plank(hd(esc(x.name).toUpperCase(), 19), { w: 210, h: 48, rot: -0.6 })}${joined(Array.from({ length: k }, (_, j) => ({ html: j === 0 ? t(n, '36px var(--fh)', 'gold') : '', h: 44 })), 190)}</div>` : '<div style="width:190px"></div>';
    const OR = S.order || ORDER, G = `grid-template-columns:34px minmax(140px,1.4fr) ${OR.map(() => 'minmax(100px,1fr)').join(' ')} 60px 70px`;
    const line = (c, f, k) => `<div class="grid" style="${G}">${c.map((x, i) => t(x, f(i), k(i))).join('')}</div>`;
    const ord = (n) => n === 1 ? '1er' : n + 'e';
    const host = !this.net || this.isHost();
    this.panel(`${hang(plank(t('Fin de la série', '20px var(--ft)'), { w: 420, h: 50, rot: 0.5 }) + plank(hd('GRAND VAINQUEUR : ' + esc(st[0].name).toUpperCase(), 34), { w: 820, h: 84, rot: -0.4 }), { long: true, rw: 280, style: 'margin-top:8px' })}
      <div class="row" style="align-items:flex-end;gap:24px;margin-top:10px">${crate(st[1], 2, 2)}${crate(st[0], 1, 3)}${crate(st[2], 3, 1)}</div>
      ${hang(joined([{ html: line(['#', 'JOUEUR', ...OR.map((m) => MODES[m].name.toUpperCase()), 'VICT.', 'PRIME'], () => '14px var(--fh)', () => 'hd'), h: 44 },
        ...st.map((x, k) => ({ html: line([x.rank, esc(x.name), ...OR.map((m, i) => x.rounds[i] ? `${ord(x.rounds[i].rank)} · +${x.rounds[i].points} $` : '-'), x.wins, x.points + ' $'], (i) => i === 0 || i === OR.length + 3 ? '21px var(--fh)' : '19px var(--ft)', (i) => k === 0 || i === OR.length + 3 ? 'hd' : ''), h: 44 }))], 980), { rope: 10, rw: 300, d: 0.2 })}
      <div class="row">${this.net ? (host ? hang(plank(t('NOUVELLE SÉRIE'), { a: 'again', w: 300, h: 70 }), { rope: 20, rw: 190, d: 0.3 }) + hang(plank(t('SALON D’ATTENTE'), { a: 'lobby', w: 300, h: 70 }), { rope: 20, rw: 190, d: 0.32 }) : hang(plank(t('L’hôte choisit la suite…', '20px var(--ft)'), { w: 360, h: 62 }), { rope: 20, rw: 220 })) + hang(plank(t('QUITTER'), { a: 'quit', w: 220, h: 70 }), { rope: 20, rw: 140, d: 0.35 })
        : hang(plank(t('REJOUER'), { a: 'again', w: 260, h: 70, rot: -0.6 }), { rope: 20, rw: 160, d: 0.3 }) + hang(plank(t('MENU PRINCIPAL'), { a: 'menu', w: 300, h: 70, rot: 0.5 }), { rope: 20, rw: 190, d: 0.33 })}</div>`, 'wide');
    this.bind({ again: () => this.net ? this.net.send({ t: 'again' }) : this.startSeries({ parts: S.participants.map((p) => ({ id: p.id, outfit: p.outfit, bot: p.bot })) }), menu: () => this.showMenu(),
      lobby: () => this.net?.send({ t: 'lobby' }), quit: () => this.leaveOnline() });
  }
  // ----- en ligne : partie privée entre amis (serveur de jeu) -----
  // le joueur de cet écran (en ligne : retrouvé par son identifiant, pas « le premier humain »)
  myRec(R = this.round) { return (this.net?.you?.id && R?.players.find((r) => r.pid === this.net.you.id)) || R?.players.find((r) => !r.bot); }
  isHost() { return this.net && this.lobby && this.lobby.host === this.net.you?.id; }
  showOnline(code = '') {
    this.state = 'online';
    const srv = defaultServer();
    const R = (lab, html) => `<div class="grid" style="grid-template-columns:120px 1fr"><span class="pt hd" style="font:20px var(--fh);text-align:right;padding-right:14px">${lab}</span><span style="display:flex;gap:12px;align-items:center">${html}</span></div>`;
    this.panel(`${hang(plank(t('Partie privée entre amis', '20px var(--ft)'), { w: 440, h: 54, rot: -0.6 }) + plank(hd('PARTIE EN LIGNE', 46), { w: 560, h: 84, rot: 0.5 }), { long: true, rw: 300, style: 'margin-top:40px' })}
      ${hang(joined([{ html: R('SERVEUR', `<input id="srv" class="field" placeholder="wss://mon-serveur/ws" value="${esc(srv)}" size="30">`), h: 66 },
        { html: R('CODE', `<input id="code" class="field" placeholder="CODE" value="${esc(code)}" size="7" maxlength="5"><button class="tab pt on" data-a="join" style="font:20px var(--ft)">Rejoindre</button>`), h: 66 },
        { html: `<span id="nerr" class="pt" style="font:18px var(--ft);white-space:normal;color:#ffb08a">${srv ? 'Crée une partie, ou entre le code d’un ami.' : 'Il faut l’adresse du serveur de jeu (voir le guide du serveur).'}</span>`, h: 56 }], 640), { rope: 18, rw: 400, d: 0.15 })}
      <div class="row">${hang(plank(t('RETOUR'), { a: 'back', w: 240, h: 72, rot: 0.7 }), { rope: 22, rw: 150, d: 0.25 })}${hang(plank(t('CRÉER UNE PARTIE'), { a: 'create', w: 320, h: 72, rot: -0.6 }), { rope: 22, rw: 200, d: 0.3 })}</div>`);
    for (const id of ['srv', 'code']) $('#' + id).onkeydown = (e) => e.stopPropagation();
    const url = () => { const u = $('#srv').value.trim(); saveServer(u); return u; };
    this.bind({ back: () => { history.replaceState(null, '', location.pathname); this.showMenu(); },
      create: () => this.connect(url(), null), join: () => this.connect(url(), $('#code').value.trim().toUpperCase()) });
    if (code && srv) this.connect(srv, code);
  }
  connect(url, code) {
    if (!url) { $('#nerr').textContent = 'Indique l’adresse du serveur de jeu.'; return; }
    this.net?.close();
    const G = this, api = this.api;
    this.net = new NetClient(url, {
      error: (e) => { const el = $('#nerr'); if (el) el.textContent = e; else this.toast(e); },
      welcome: (m) => { history.replaceState(null, '', location.pathname + '?room=' + m.code); },
      lobby: (m) => { G.lobby = m; if (m.state === 'lobby' && ['online', 'lobby'].includes(G.state)) G.showLobby(); },
      phase: (m) => G.netPhase(m),
      round: (m) => { G.series = netSeries(m.series) || G.series; G.round = api.netRound(m, G.net.you.id); G.state = 'play'; G.hide(); G.buildZones(); G.hud.style.display = 'block'; },
      state: (m) => api.netState(m, G.round), snap: (b) => api.netSnap(b),
      reconnecting: (n) => this.toast(`Connexion perdue… nouvelle tentative (${n})`),
      close: () => { this.toast('Déconnecté du serveur.'); this.net = null; this.showMenu(); },
    });
    if (code) this.net.join(code, this.outfit); else this.net.create(this.outfit);
  }
  leaveOnline() { this.net?.close(); this.net = null; this.lobby = null; history.replaceState(null, '', location.pathname); this.api.netLeave?.(); this.showMenu(); }
  toast(t) { let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'kM1'; document.body.appendChild(el); } el.textContent = t; el.style.opacity = 1; clearTimeout(this.toastT); this.toastT = setTimeout(() => { el.style.opacity = 0; }, 3500); }
  // salle d'attente : joueurs (et leurs tenues), prêts ou pas, réglages de l'hôte, lien d'invitation
  // salle d'attente : une affiche WANTED par joueur sur un mur de planches, réglages de l'hôte, lien d'invitation
  showLobby() {
    this.state = 'lobby'; this.clearZones(); this.hud.style.display = 'none';
    const L = this.lobby, me = this.net.you?.id, host = this.isHost(), mine = L.members.find((m) => m.id === me);
    const own = /^https?:$/.test(location.protocol) && this.net.url.replace(/^ws/, 'http').startsWith(location.origin);
    const link = location.origin + location.pathname + '?room=' + L.code + (own ? '' : '&server=' + encodeURIComponent(this.net.url));
    const allReady = L.members.filter((m) => m.connected && m.id !== L.host).every((m) => m.ready);
    const nb = Math.min(L.cfg.bots, 8 - L.members.length);
    const posters = L.members.map((m, i) => {
      const st = m.id === L.host ? ['HÔTE', '#7a4a14'] : !m.connected ? ['ABSENT', '#6a5a4a'] : m.ready ? ['PRÊT', '#2a6a1a'] : ['PAS PRÊT', '#6a5a4a'];
      return wanted(`<img src="${portrait(m.outfit, () => { if (this.state === 'lobby') this.showLobby(); })}" alt="Portrait de ${esc(m.name)}" style="width:100%;height:100%;object-fit:cover;object-position:top">`, `<span class="nm" style="font-size:17px;margin-top:6px">${esc(m.name).toUpperCase()}${m.id === me ? ' (TOI)' : ''}</span>`, `<span class="stamp" style="color:${st[1]}">${st[0]}</span>`, { w: 196, h: 292, ph: 150, rot: [-1.6, 1.1, -0.7, 1.4, -1.0, 0.8, -1.3, 0.6][i % 8] });
    }).join('');
    const rows = Math.max(5, Math.ceil(L.members.length / 5) * 5);
    this.panel(`${hang(plank(t('Salon d’attente', '21px var(--ft)') + hd('CODE ' + L.code, 40), { w: 620, h: 74, rot: -0.5 }), { long: true, rw: 400, style: 'margin-top:10px' })}
      <div class="row">${hang(plank(t('Copier le lien', '21px var(--ft)', 'on'), { a: 'copy', w: 300, h: 58, rot: 0.6 }), { rope: 14, rw: 190, d: 0.1 })}${hang(plank(t('MON COWBOY', '22px var(--fh)'), { a: 'custom', w: 260, h: 58, rot: -0.7 }), { rope: 14, rw: 160, d: 0.12 })}</div>
      ${hang(`<div class="wall" style="width:min(1180px,96vw)">${joined(Array(rows).fill({ html: '', h: (100 / rows) + '%' }), 1180)}<div class="over">${posters}</div></div>`, { rope: 16, rw: 700, d: 0.15 })}
      ${hang(joined([host ? hd('IA EN PLUS', 21) + `<button class="tab pt" data-n="-1" style="font:26px var(--fh);margin-left:8px">-</button>${t(nb, '30px var(--fh)', 'gold')}<button class="tab pt" data-n="1" style="font:26px var(--fh);margin-right:30px">+</button>` + Object.entries(DIFFICULTY).map(([k, d]) => `<button class="tab pt ${L.cfg.difficulty === k ? 'on' : 'off'}" data-d="${k}" style="font:21px var(--ft)">${d.name}</button>`).join('')
        : t(`IA en plus : ${L.cfg.bots} · difficulté : ${DIFFICULTY[L.cfg.difficulty].name}`, '20px var(--ft)'), `<span id="nerr" class="pt" style="font:18px var(--ft);color:#ffb08a">${host ? (allReady ? 'Tout le monde est prêt !' : 'En attente que chacun soit prêt…') : ''}</span>`], 900, { h: 60 }), { rope: 16, rw: 600, d: 0.2 })}
      <div class="row">${host ? hang(plank(t(allReady ? 'LANCER LA SÉRIE' : 'EN ATTENTE…'), { a: 'start', w: 320, h: 72, rot: -0.6, disabled: !allReady }), { rope: 20, rw: 200, d: 0.25 }) : hang(plank(t(mine?.ready ? 'PAS PRÊT' : 'JE SUIS PRÊT !'), { a: 'ready', w: 320, h: 72, rot: -0.6 }), { rope: 20, rw: 200, d: 0.25 })}
        ${hang(plank(t('QUITTER'), { a: 'quit', w: 190, h: 68, rot: 0.7 }), { rope: 20, rw: 120, d: 0.3 })}</div>`, 'wide');
    if (host) { this.ui.querySelectorAll('[data-n]').forEach((b) => b.onclick = () => this.net.send({ t: 'cfg', cfg: { ...L.cfg, bots: Math.max(0, Math.min(8 - L.members.length, nb + +b.dataset.n)) } }));
      this.ui.querySelectorAll('[data-d]').forEach((b) => b.onclick = () => this.net.send({ t: 'cfg', cfg: { ...L.cfg, difficulty: b.dataset.d } })); }
    this.bind({ copy: () => { navigator.clipboard?.writeText(link).then(() => this.toast('Lien copié : envoie-le à tes amis !'), () => this.toast(link)); },
      ready: () => this.net.send({ t: 'ready', ready: !mine?.ready }), start: () => { if (allReady) this.net.send({ t: 'start' }); }, quit: () => this.leaveOnline(),
      custom: () => this.showCustom(() => { this.net.send({ t: 'outfit', outfit: this.outfit }); this.state = 'lobby'; this.showLobby(); }) });
  }
  // la série en ligne : le serveur annonce chaque étape, la page affiche l'écran correspondant
  netPhase(m) {
    if (m.phase === 'lobby') { this.round = null; this.api.netLeaveRound?.(); return this.lobby ? this.showLobby() : null; }
    this.series = netSeries(m.series); this.phaseDur = m.dur; this.api.netLeaveRound?.(); this.round = null;
    if (m.phase === 'intro') this.showIntro(); else if (m.phase === 'turn') this.showTurn(); else if (m.phase === 'results') this.showResults(); else if (m.phase === 'final') this.showFinal();
  }

  // ----- zones au sol (Roi de la colline) et zone à tenir (Tir au pigeon) -----
  buildZones() {
    this.clearZones(); const R = this.round, scene = this.api.scene; if (!R || !scene) return;
    const g = new THREE.Group(); g.renderOrder = 5; this.zoneViews = { g, list: [] };
    if (R.mode === 'koth') for (const z of R.zones) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(z.r - 0.1, z.r, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
      const fill = new THREE.Mesh(new THREE.CircleGeometry(z.r - 0.1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
      const prog = new THREE.Mesh(new THREE.RingGeometry(z.r + 0.02, z.r + 0.16, 48, 1, 0, 0.001), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
      for (const m of [ring, fill, prog]) { m.rotation.x = -Math.PI / 2; m.position.set(z.x, z.y + 0.03, z.z); g.add(m); }
      // poteau-drapeau au centre
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x3a2410 })); pole.position.set(z.x + z.r * 0.75, z.y + 1.1, z.z); g.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); flag.position.set(z.x + z.r * 0.75 + 0.28, z.y + 2.0, z.z); g.add(flag);
      this.zoneViews.list.push({ z, ring, fill, prog, flag, pole });
    }
    if (R.mode === 'pigeon') {
      const Z = PIGEON.zone, w = Z.x1 - Z.x0, d = Z.z1 - Z.z0;
      const fill = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.1, depthWrite: false })); fill.rotation.x = -Math.PI / 2; fill.position.set((Z.x0 + Z.x1) / 2, 0.025, (Z.z0 + Z.z1) / 2); g.add(fill);
      const pts = [[Z.x0, Z.z0], [Z.x1, Z.z0], [Z.x1, Z.z1], [Z.x0, Z.z1], [Z.x0, Z.z0]].map(([x, z]) => new THREE.Vector3(x, 0.035, z));
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffd890 })));
      // les tireurs : un anneau rouge sous leurs pieds
      this.zoneViews.rings = [...R.shooters].map(() => { const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.55, 32), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; g.add(ring); return ring; });
    }
    scene.add(g);
  }
  updateZones() {
    const V = this.zoneViews, R = this.round; if (!V) return;
    for (const v of V.list) {
      // une seule zone à la fois : les autres sont éteintes (ou closes)
      const on = !!v.z.active || (R.zones && activeZone(R) === v.z && !v.z.closed);
      for (const m of [v.ring, v.fill, v.flag, v.pole]) m.visible = on;
      v.prog.visible = false; if (!on) continue;
      const o = R.players.find((r) => r.pid === v.z.owner), c = new THREE.Color(o ? o.h.outfit.topColor : 0xdddddd);
      v.ring.material.color.copy(v.z.contested ? new THREE.Color(0xff3030) : c); v.fill.material.color.copy(c); v.flag.material.color.copy(c);
      v.fill.material.opacity = v.z.contested ? 0.22 + 0.12 * Math.sin(performance.now() / 120) : o ? 0.18 : 0.1 + 0.06 * Math.sin(performance.now() / 300);
      const p = v.z.cap ? v.z.cap.prog : 0; v.prog.visible = p > 0;
      if (p > 0) { const cp = R.players.find((r) => r.pid === v.z.cap.pid); v.prog.geometry.dispose(); v.prog.geometry = new THREE.RingGeometry(v.z.r + 0.02, v.z.r + 0.16, 48, 1, 0, Math.PI * 2 * p); v.prog.material.color.set(cp ? cp.h.outfit.topColor : 0xffffff); }
    }
    if (V.rings) [...R.shooters].forEach((i, k) => { const r = R.players[i], ring = V.rings[k]; if (!r || !ring) return; const t = r.h.parts.trunk.rb.translation(); ring.position.set(t.x, (r.h.floorY ?? FLOOR_H) + 0.03, t.z); });
  }
  clearZones() { if (this.zoneViews) { this.api.scene?.remove(this.zoneViews.g); this.zoneViews = null; } }
}
