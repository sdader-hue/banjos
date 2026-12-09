import { buildTrack } from '../shared/sim/minetrack.js';
const T = buildTrack(); let out = [];
for (let s = 0; s < T.L; s += 5) { const A = T.at(s); out.push(`${s}:${(1 / Math.max(1e-3, Math.abs(A.k))).toFixed(0)}m/w${A.w.toFixed(1)}`); }
console.log(out.join(' '));
