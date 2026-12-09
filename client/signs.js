// Enseignes des menus : planches sombres low poly (bouts cassés), suspendues par des cordes, texte clair.
// Les images des planches sont des classes CSS injectées à la construction (kL0..kT2 séparées, kj0..kj5 jointives).

const KAR = { L: 8.2, M: 6.0, S: 4.7, T: 3.5 };
let N = 0;
const kind = (w, h) => { const a = w / h; let best = 'L', bd = 1e9; for (const k in KAR) { const d = Math.abs(KAR[k] - a); if (d < bd) { bd = d; best = k; } } return 'k' + best + (N++ % 3); };
const tilt = () => (((N * 37) % 13) / 13 - 0.5) * 1.8;

// une planche (w x h en px, largeur bornée par l'écran) ; o.a = bouton (data-a), o.rot, o.cls, o.style, o.disabled, o.id
export function plank(html, o = {}) {
  const w = o.w || 380, h = o.h || 64, tag = o.a ? 'button' : (o.tag || 'div');
  const rot = (o.rot ?? tilt()).toFixed(2);
  return `<${tag} class="pk ${kind(w, h)} ${o.cls || ''}"${o.a ? ` data-a="${o.a}"` : ''}${o.id ? ` id="${o.id}"` : ''}${o.disabled ? ' disabled' : ''} style="width:min(${w}px,94vw);height:${h}px;--r:${rot}deg;${o.style || ''}">${html}</${tag}>`;
}
// planches jointives (tableaux, listes) : même largeur, aucun interstice
export function joined(rows, w, o = {}) {
  return `<div class="jn ${o.cls || ''}" style="width:min(${w}px,96vw);${o.style || ''}">${rows.map((r) => {
    const x = typeof r === 'string' ? { html: r } : r;
    const tag = x.a ? 'button' : 'div';
    return `<${tag} class="pk kj${N++ % 6} ${x.cls || ''}"${x.a ? ` data-a="${x.a}"` : ''} style="height:${(v => typeof v === 'number' ? v + 'px' : v)(x.h || o.h || 56)};${x.style || ''}">${x.html}</${tag}>`;
  }).join('')}</div>`;
}
// groupe suspendu : cordes (longues jusqu'au plafond, ou courtes), apparition en chute + balancement
// o.long, o.rope (longueur des cordes courtes), o.rw (écart des cordes), o.d (retard), o.bat (tasseaux derrière)
export function hang(inner, o = {}) {
  return `<div class="hang${o.long ? ' long' : ''}${o.cls ? ' ' + o.cls : ''}" style="--d:${o.d || 0}s;--rl:${o.rope ?? 26}px;--rw:${o.rw || 200}px;${o.style || ''}"><div class="sway${o.bat ? ' bat' : ''}"><i class="rp l"></i><i class="rp r"></i>${inner}</div></div>`;
}
// texte sur planche : classes pt (clair), hd (titre doré), on (choisi), off (non choisi)
export const t = (txt, font = '', cls = '') => `<span class="pt ${cls}"${font ? ` style="font:${font}"` : ''}>${txt}</span>`;
export const hd = (txt, size = 24) => t(txt, `${size}px var(--fh)`, 'hd');
export const logo = (size) => `<span class="logo" style="font-size:${size}">BANJOS</span>`;
// affiche WANTED : portrait (html libre), nom, ligne en bas
export function wanted(portrait, name, bottom, o = {}) {
  const W = o.w || 360, H = o.h || 490, k = W / 360;
  return `<div class="wp" style="width:${W}px;height:${H}px;padding:${Math.round(30 * k)}px ${Math.round(24 * k)}px ${Math.round(16 * k)}px;rotate:${o.rot ?? -1.2}deg">
    <span class="w" style="font-size:${Math.round(66 * k)}px;letter-spacing:${Math.round(5 * k)}px">WANTED</span>
    ${k > 0.8 ? `<span style="font:${Math.round(16 * k)}px var(--fh);letter-spacing:5px;margin:4px 0 8px">MORT OU VIF</span>` : '<span style="height:6px"></span>'}
    <div class="frame" style="width:${Math.round(200 * k)}px;height:${Math.round(o.ph || 248 * k)}px">${portrait}</div>
    ${name}${bottom || ''}</div>`;
}
export function installSignStyles() {}
