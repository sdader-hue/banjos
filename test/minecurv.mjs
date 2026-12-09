import { buildTrack } from '../shared/sim/minetrack.js';
const T = buildTrack(); const r = [];
for (let i = 0; i < T.n; i++) r.push([i, 1 / Math.max(1e-4, Math.abs(T.K[i]))]);
r.sort((a, b) => a[1] - b[1]); console.log('rayons min', r.slice(0, 12).map(([i, R]) => `${i}:${R.toFixed(1)}`).join(' '));
let wmin = 99; for (let i = 0; i < T.n; i++) wmin = Math.min(wmin, T.W[i]); console.log('largeur min', wmin.toFixed(1), 'L', T.L);
