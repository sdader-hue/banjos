import { duel } from './slap.mjs';
for (const dist of [0.75, 0.85]) for (const c of [0.1, 0.3, 0.5, 0.75, 1]) {
  let hits = 0, falls = 0, dmg = 0, self = 0;
  for (let s = 0; s < 6; s++) { const r = await duel(c, dist, s % 2 ? 'L' : 'R', s + 1); if (r.ev) { hits++; dmg += r.ev.dmg; } if (r.bFell) falls++; if (r.aFell) self++; }
  console.log(`dist ${dist} charge ${c}: touchés ${hits}/6, cible tombe ${falls}/6, dégâts moy ${(dmg / Math.max(1, hits)).toFixed(0)}, frappeur tombe ${self}/6`);
}
