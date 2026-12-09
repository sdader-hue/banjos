// Réglages généraux du joueur (gardés d'une partie à l'autre, dans le navigateur)
// killcams : ralentis de caméra sur les gros coups (activés par défaut). Désactivées : plus rien n'interrompt le jeu.
const KEY = 'baffes.killcams';
let kc = (() => { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } })();
export const killcamsOn = () => kc;
export function setKillcams(on) { kc = !!on; try { localStorage.setItem(KEY, kc ? '1' : '0'); } catch (_) {} return kc; }
