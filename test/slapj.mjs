import { duel } from './slap.mjs';
import { CFG } from '../shared/sim/config.js';
for (let s = 1; s <= 6; s++) { CFG.drunk = 0.3; const r = await duel(1, 0.72, s % 2 ? 'L' : 'R', s); console.log(s, r.ev ? `J ${Math.round(r.ev.J)} puissance ${r.ev.power.toFixed(2)} ${r.ev.head ? 'tête' : 'corps'} dégâts ${r.ev.dmg}` : 'raté', 'tombe', r.bFell); }
