// Commandes tactiles (téléphone, tablette) : un joystick qui apparaît sous le pouce (côté gauche), on glisse de l'autre
// côté pour tourner la caméra, et quelques gros boutons en bois sous l'autre pouce. Les boutons changent selon le
// mini-jeu et la situation (Frapper, S'asseoir, Freiner, Pousser...) ; ceux qui ne servent pas sont cachés, ceux qui
// sont momentanément impossibles sont grisés. Taille réglable, disposition inversée pour les gauchers.

export const isTouch = (() => {
  try { const q = new URLSearchParams(location.search); if (q.get('mobile') === '1') return true; if (q.get('mobile') === '0') return false; } catch (_) {}
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;
})();

export const touch = { active: false, mx: 0, mz: 0, mag: 0, attack: false, grab: false, kick: false, jump: false, looking: false, attackTap: false, grabTap: false, kickTap: false, run: false, attackSeq: 0 };

const I = (p) => `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="${p}" fill="currentColor"/></svg>`;
export const ICON = {
  fist: I('M9 17 q0-5 5-5 h3 v-3 q0-3 3-3 t3 3 v3 h2 q4 0 4 4 v3 h1 q3 0 3 3 v7 q0 8-9 8 h-6 q-9 0-9-8 z'),
  hand: I('M12 22 v-12 q0-2 2-2 t2 2 v9 v-13 q0-2 2-2 t2 2 v13 v-11 q0-2 2-2 t2 2 v12 v-8 q0-2 2-2 t2 2 v13 q0 11-10 11 q-6 0-9-6 l-4-7 q-1-2 1-3 t3 1 z'),
  run: I('M5 9 l14 11 -14 11 z M20 9 l14 11 -14 11 z'),
  boot: I('M12 5 h11 v17 l9 4 q4 2 4 6 v3 h-28 v-6 l4-4 z M6 35 h30 v3 h-30 z'),
  jump: I('M20 5 l11 12 h-7 v12 h-8 v-12 h-7 z M10 32 h20 v3 h-20 z'),
  pause: I('M11 9 h6 v22 h-6 z M23 9 h6 v22 h-6 z'),
  chair: I('M11 4 h4 v15 h12 v-15 h4 v32 h-4 v-10 h-12 v10 h-4 z M11 19 h20 v4 h-20 z'),
  brake: I('M20 3 a17 17 0 1 0 0.01 0 z M20 8 a12 12 0 1 1 -0.01 0 z M11 18 h18 v5 h-18 z'),
  down: I('M20 35 l-12-13 h7 v-16 h10 v16 h7 z'),
  barrel: I('M12 6 h16 q4 7 4 14 t-4 14 h-16 q-4-7-4-14 t4-14 z M9 13 h22 v3 h-22 z M9 24 h22 v3 h-22 z'),
  up: I('M20 5 l12 13 h-7 v16 h-10 v-16 h-7 z'),
};

const PREF_KEY = 'banjos.touch';
export function touchPrefs() { try { return { size: 1, lefty: false, ...(JSON.parse(localStorage.getItem(PREF_KEY) || '{}')) }; } catch (_) { return { size: 1, lefty: false }; } }
export function setTouchPrefs(p) { const q = { ...touchPrefs(), ...p }; try { localStorage.setItem(PREF_KEY, JSON.stringify(q)); } catch (_) {} applyPrefs(q); return q; }
function applyPrefs(p = touchPrefs()) { if (!root) return; root.style.setProperty('--tk', p.size); root.classList.toggle('lefty', !!p.lefty); }

let root, stick, knob, btns = {}, hint;
export function initTouch({ onLook, onPause, getContext }) {
  if (!isTouch) return;
  document.body.classList.add('touch');
  root = document.createElement('div'); root.id = 'touch';
  root.innerHTML = `<div class="stick"><div class="knob"></div></div>
    <button class="tb kS1 big" data-b="attack">${ICON.fist}<span>Frapper</span></button>
    <button class="tb kS2 mid" data-b="grab">${ICON.hand}<span>Saisir</span></button>
    <button class="tb kS0 mid" data-b="kick">${ICON.boot}<span>Pied</span></button>
    <button class="tb kT1 small" data-b="jump">${ICON.jump}<span>Saut</span></button>
    <button class="tb kT0 run" data-b="run">${ICON.run}<span>Courir</span></button>
    <button class="tb kT2 pause" data-b="pause" aria-label="Pause">${ICON.pause}</button>
    <div class="thint kL2"></div>`;
  document.body.appendChild(root);
  stick = root.querySelector('.stick'); knob = root.querySelector('.knob'); hint = root.querySelector('.thint');
  for (const b of root.querySelectorAll('[data-b]')) btns[b.dataset.b] = b;
  applyPrefs();
  const R = () => 64 * (touchPrefs().size || 1);   // rayon du joystick (px)
  let sId = null, s0 = null, lId = null, l0 = null, aimId = null, aimKey = 'attack', a0 = null, ctx = null;
  const stickSide = (x) => touchPrefs().lefty ? x > innerWidth * 0.55 : x < innerWidth * 0.45;
  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-b]');
    if (b) { e.preventDefault(); const k = b.dataset.b; if (b.classList.contains('off')) { b.classList.add('nope'); setTimeout(() => b.classList.remove('nope'), 260); navigator.vibrate?.(4); return; }
      b.classList.add('down'); b.classList.remove('fire'); void b.offsetWidth; b.classList.add('fire'); try { b.setPointerCapture(e.pointerId); } catch (_) {}
      if (k === 'pause') { onPause?.(); return; }
      if (k === 'run') { touch.run = !touch.run; b.classList.toggle('lit', touch.run); navigator.vibrate?.(10); return; }
      if (k === 'attack') { touch.attackSeq++; if (ctx?.aimDrag) { aimId = e.pointerId; aimKey = 'attack'; a0 = { x: e.clientX, y: e.clientY }; } }
      if (k === 'grab' && ctx?.aimDragGrab) { aimId = e.pointerId; aimKey = 'grab'; a0 = { x: e.clientX, y: e.clientY }; }   // chaque appui = une action, même très bref
      touch[k] = true; touch[k + 'Tap'] = true; navigator.vibrate?.(12); return; }
    // côté du pouce qui bouge : joystick flottant ; de l'autre côté : regarder
    if (stickSide(e.clientX) && sId === null) { sId = e.pointerId; s0 = { x: e.clientX, y: e.clientY }; stick.style.left = s0.x + 'px'; stick.style.top = s0.y + 'px'; stick.classList.add('on'); hint.classList.add('gone'); }
    else if (lId === null) { lId = e.pointerId; l0 = { x: e.clientX, y: e.clientY }; touch.looking = true; }
    try { root.setPointerCapture(e.pointerId); } catch (_) {}
  });
  const move = (e) => {
    if (e.pointerId === sId) { const r = R(); let dx = e.clientX - s0.x, dy = e.clientY - s0.y; const l = Math.hypot(dx, dy);
      // la base suit le pouce s'il dépasse beaucoup (on ne perd jamais le joystick, pas besoin de reposer le pouce)
      if (l > r * 1.5) { s0.x += dx * (1 - r * 1.5 / l); s0.y += dy * (1 - r * 1.5 / l); stick.style.left = s0.x + 'px'; stick.style.top = s0.y + 'px'; dx = e.clientX - s0.x; dy = e.clientY - s0.y; }
      const ll = Math.min(r, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      knob.style.transform = `translate(${Math.cos(a) * ll}px,${Math.sin(a) * ll}px)`;
      // courbe douce : précis pour les petits pas, pleine vitesse au bord (la course reste sur le bouton Courir)
      const m = ll / r, dead = 0.1, k0 = m < dead ? 0 : (m - dead) / (1 - dead), k = Math.pow(k0, 1.4);
      touch.mx = Math.cos(a) * k; touch.mz = -Math.sin(a) * k; touch.mag = k; }
    else if (e.pointerId === lId) { onLook?.(e.clientX - l0.x, e.clientY - l0.y); l0 = { x: e.clientX, y: e.clientY }; }
    // viser en glissant le doigt sur le bouton d'action (lancer, pousser un tonneau)
    else if (e.pointerId === aimId && a0) { onLook?.((e.clientX - a0.x) * 0.9, (e.clientY - a0.y) * 0.9); a0 = { x: e.clientX, y: e.clientY }; }
  };
  root.addEventListener('pointermove', move);
  const up = (e) => {
    const b = e.target.closest?.('[data-b]');
    if (b && b.dataset.b !== 'pause' && b.dataset.b !== 'run') { b.classList.remove('down'); touch[b.dataset.b] = false; }
    for (const [k, el] of Object.entries(btns)) if (k !== 'run' && k !== 'pause' && el.hasPointerCapture?.(e.pointerId)) { el.classList.remove('down'); touch[k] = false; }
    if (e.pointerId === aimId) { aimId = null; a0 = null; touch[aimKey] = false; btns[aimKey].classList.remove('down'); }
    if (e.pointerId === sId) { sId = null; touch.mx = touch.mz = touch.mag = 0; knob.style.transform = ''; stick.classList.remove('on'); touch.run = false; btns.run.classList.remove('lit'); }
    if (e.pointerId === lId) { lId = null; touch.looking = false; }
  };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  for (const b of Object.values(btns)) { b.addEventListener('pointermove', move); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', (e) => e.preventDefault()); }
  // plein écran + paysage au premier toucher (si le navigateur le permet)
  const fs = () => { removeEventListener('pointerdown', fs, true); try { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch?.(() => {}); } catch (_) {} };
  addEventListener('pointerdown', fs, true);
  // boutons selon le mini-jeu et la situation : étiquette, icône, visible, grisé
  setInterval(() => {
    const c = getContext?.(); if (!c) return; ctx = c;
    root.classList.toggle('on', c.playing);
    for (const k of ['attack', 'grab', 'kick', 'jump', 'run']) {
      const d = c.buttons?.[k], b = btns[k]; b.style.display = d ? '' : 'none'; if (!d) { if (touch[k]) { touch[k] = false; b.classList.remove('down'); } continue; }
      const sp = b.querySelector('span'); if (sp.textContent !== d.label) sp.textContent = d.label;
      if (d.icon && b.dataset.icon !== d.icon && ICON[d.icon]) { b.querySelector('svg').outerHTML = ICON[d.icon]; b.dataset.icon = d.icon; }
      b.classList.toggle('off', !!d.off); b.classList.toggle('hot', !!d.hot); b.classList.toggle('xl', !!d.big);
    }
    // placement par emplacements : le bouton principal (Frapper/Pioche/Lasso…) dans le coin, les autres de même taille en arc
    // régulier autour, dans l'ordre d'importance ; s'il n'y a pas de bouton principal, le premier prend le coin
    { const lefty = root.classList.contains('lefty'), side = lefty ? 'left' : 'right', other = lefty ? 'right' : 'left';
      const vis = ['attack', 'jump', 'grab', 'kick', 'run'].filter((k) => c.buttons?.[k]), main = vis[0] === 'attack';
      const SL = [[116, 12], [86, 86], [12, 116], [178, 76]];
      vis.forEach((k, i) => { const b = btns[k]; b.style[other] = 'auto';
        if (main && i === 0) { b.style[side] = '14px'; b.style.bottom = '14px'; return; }
        const [x, y] = main ? SL[i - 1] : i === 0 ? [12, 12] : SL[i - 1];
        b.style[side] = `calc(14px + ${x}px*var(--tk))`; b.style.bottom = `calc(14px + ${y}px*var(--tk))`; }); }
    if (hint.textContent !== (c.hint || '')) hint.textContent = c.hint || '';
  }, 120);
}
export function touchTick() { touch.attackTap = touch.grabTap = touch.kickTap = touch.jumpTap = false; }
