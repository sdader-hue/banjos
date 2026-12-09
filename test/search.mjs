import { metrics, fmt } from './metrics.mjs';
const R = { walkSpeed: [0.5, 0.8], inputLag: [0.6, 1.4], moveForce: [0.6, 1.4], brakeForce: [0.2, 0.6], headingNoise: [0.5, 1.2], leanNoise: [0.08, 0.2],
  staggerRate: [0.15, 0.5], staggerForce: [0.4, 1.0], stepNoise: [0.06, 0.16], turnRate: [0.8, 1.6], assistPush: [0.8, 1.6] };
let seed = +(process.argv[2] || 7); const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function score(ms) {
  let s = 0;
  for (const [d, m] of ms) {
    s -= 8 * (m.idleFalls + m.walkFalls + m.stopFalls);
    s -= Math.abs(m.dev - (d > 0.7 ? 0.75 : 0.45)) * 3;
    s -= Math.abs(m.speed - 0.6) * 4;
    s -= Math.abs(m.t80 - 2.0);
    s -= Math.abs(m.stopDist - 1.4) * 2;
    s -= Math.max(0, 12 - m.idleSteps) * 0.1;
  }
  return s;
}
const N = +(process.argv[3] || 24); let best = null;
for (let i = 0; i < N; i++) {
  const p = {}; for (const [k, [a, b]] of Object.entries(R)) p[k] = +(a + (b - a) * rnd()).toFixed(3);
  const ms = [[0.5, metrics({ ...p, drunk: 0.5 }, 2)], [0.85, metrics({ ...p, drunk: 0.85 }, 2)]];
  const sc = score(ms);
  if (!best || sc > best.sc) { best = { sc, p, ms }; console.log(`#${i} score ${sc.toFixed(2)} ${JSON.stringify(p)}`); for (const [d, m] of ms) console.log('   ivresse', d, fmt(m)); }
}
console.log('BEST', JSON.stringify(best.p));
