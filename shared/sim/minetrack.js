// Train de la mine : le tracé de la descente (d'après le plan vu du dessus fourni : la D43 qui descend vers La Malène),
// son profil (pentes variées, jamais de plat), sa largeur (départ large, sections étroites et zones de dépassement),
// et la hauteur du sol en tout point (piste, talus, flancs de montagne). Tout ici est de la géométrie pure.
import * as M from './math.js';

const sm = (a, b, x) => { const t = M.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
// plan (pixels de l'image, vu du dessus, de haut en bas) ; une ligne droite ajoutée au départ pour la grille des 8 wagonnets
const PLAN = [[82, -80], [82, -40], [83, 0], [88, 60], [100, 105], [117, 150], [116, 185], [100, 200], [82, 212], [78, 230], [95, 246], [108, 260], [110, 285], [104, 300],
  [112, 316], [140, 323], [153, 336], [155, 362], [151, 388], [140, 402], [140, 418], [160, 425], [185, 437], [215, 438], [235, 450], [242, 468], [239, 495], [231, 522],
  [225, 548], [228, 575], [234, 594], [253, 602], [268, 624], [277, 665], [274, 700], [264, 725], [263, 770], [263, 800]];
const SCALE = 0.55;

function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t;
  return [0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]; }

export function buildTrack() {
  const P = PLAN.map(([x, y]) => [(x - 160) * SCALE, y * SCALE]);
  // courbe lissée, puis rééchantillonnée tous les mètres
  const dense = [];
  for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < 20; k++) dense.push(catmull(p0, p1, p2, p3, k / 20)); }
  dense.push(P[P.length - 1]);
  const resample = (src) => { const out = [src[0]]; let acc = 0;
    for (let i = 1; i < src.length; i++) { const a = src[i - 1], b = src[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += d;
      while (acc >= 1) { acc -= 1; const k = 1 - acc / d; out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); } }
    return out; };
  let pts = resample(dense);
  // virages adoucis : là où le rayon descend sous RMIN, on lisse le tracé localement (passes successives), puis on rééchantillonne.
  // Les virages restent exigeants, mais plus aucun changement de direction n'est infaisable.
  const RMIN = 19;
  for (let pass = 0; pass < 260; pass++) {
    let any = false; const q = pts.map((p) => [...p]);
    for (let i = 3; i < pts.length - 3; i++) {
      const a = pts[i - 3], b = pts[i], c = pts[i + 3], ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const area2 = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), R = area2 > 1e-6 ? ab * bc * ac / (2 * area2) : 1e9;
      if (R < RMIN) { any = true; for (let j = -3; j <= 3; j++) { const k = i + j, w = 0.25 * (1 - Math.abs(j) / 4); q[k][0] += w * ((pts[k - 1][0] + pts[k + 1][0]) / 2 - pts[k][0]); q[k][1] += w * ((pts[k - 1][1] + pts[k + 1][1]) / 2 - pts[k][1]); } }
    }
    pts = q; if (!any) break;
  }
  pts = resample(pts);
  const n = pts.length, L = n - 1;
  const X = new Float32Array(n), Z = new Float32Array(n), TX = new Float32Array(n), TZ = new Float32Array(n), K = new Float32Array(n), Y = new Float32Array(n), W = new Float32Array(n), BANK = new Float32Array(n);
  for (let i = 0; i < n; i++) { X[i] = pts[i][0]; Z[i] = pts[i][1]; }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1; TX[i] = dx / l; TZ[i] = dz / l; }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4); const ang = Math.atan2(TX[b] * TZ[a] - TZ[b] * TX[a], TX[b] * TX[a] + TZ[b] * TZ[a]); K[i] = ang / Math.max(1, b - a); }
  // courbure lissée (pour le dévers et l'IA)
  const Ks = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i - 5; j <= i + 5; j++) if (j >= 0 && j < n) { s += K[j]; c++; } Ks[i] = s / c; }
  // profil : pente toujours descendante, des passages très raides et d'autres plus doux ; ligne de départ presque plate
  const slope = (s) => { let k = 0.085 + 0.03 * Math.sin(s / 23) + 0.12 * bump(s, 95, 22) + 0.1 * bump(s, 262, 20) + 0.13 * bump(s, 395, 18) - 0.04 * bump(s, 200, 25) - 0.035 * bump(s, 330, 18);
    return Math.max(0.035, k) * sm(25, 50, s) + 0.02 * (1 - sm(25, 50, s)); };
  Y[0] = 0; for (let i = 1; i < n; i++) Y[i] = Y[i - 1] - slope(i - 0.5);
  const y0 = -Y[n - 1]; for (let i = 0; i < n; i++) Y[i] += y0 + 2;
  // bosses de franchissement (petits tremplins) sur la piste
  // (profil de tremplin : montée douce sur ~w*1.8 m, lèvre, puis retombée courte : à vitesse modérée on passe la bosse,
  //  lancé on décolle - plus ou moins loin selon la vitesse)
  const BUMPS = [{ s: 118, h: 0.38, w: 2.4 }, { s: 232, h: 0.32, w: 2.2 }, { s: 352, h: 0.24, w: 2.6 }, { s: 455, h: 0.2, w: 2.2 }];
  const ramp = (x, b) => { const a = b.s - b.w * 1.8, e = b.w * 1.3; if (x <= a || x >= b.s + e) return 0; if (x <= b.s) { const t = (x - a) / (b.s - a); return b.h * t * t * (1.6 - 0.6 * t); } const t = (x - b.s) / e; return b.h * (1 - t * t * (3 - 2 * t)); };
  // largeur : départ large (8 de front), en général ~4 de front, des goulets et des zones de dépassement
  // (au plus étroit, ~8,5 m : quatre wagonnets de front passent encore sans se bloquer)
  const width = (s) => { let w = 10; w += (15 - 10) * (1 - sm(32, 55, s)); w -= 1.5 * (bump(s, 140, 14) + bump(s, 308, 12) + bump(s, 420, 10)); w += 2.4 * (bump(s, 205, 18) + bump(s, 370, 16) + bump(s, 480, 14)); return Math.max(8.5, w); };
  for (let i = 0; i < n; i++) { W[i] = width(i); BANK[i] = M.clamp(-Ks[i] * 9, -0.12, 0.12); }
  const startS = 14, finishS = L - 18;
  // grille d'accélération pour retrouver le point de la piste le plus proche
  const cell = 8, grid = new Map(), key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < n; i++) { const k = key(X[i], Z[i]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  function nearest(x, z, rad = 3) {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell); let bi = -1, bd = 1e9;
    for (let r = 0; r <= rad && (bi < 0 || r <= 2); r++) for (let i = cx - r; i <= cx + r; i++) for (let j = cz - r; j <= cz + r; j++) { if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== r) continue;
      const L2 = grid.get(`${i},${j}`); if (!L2) continue; for (const k of L2) { const d = (X[k] - x) ** 2 + (Z[k] - z) ** 2; if (d < bd) { bd = d; bi = k; } } }
    if (bi < 0) return null;
    // projection sur le segment voisin (abscisse continue)
    const i = bi, tx = TX[i], tz = TZ[i], u = (x - X[i]) * tx + (z - Z[i]) * tz, lat = -(x - X[i]) * tz + (z - Z[i]) * tx;
    const s = M.clamp(i + u, 0, L);
    return { s, i, lat, d: Math.sqrt(bd) };
  }
  const at = (s) => { const i = M.clamp(Math.floor(s), 0, n - 2), f = M.clamp(s - i, 0, 1);
    return { x: X[i] + (X[i + 1] - X[i]) * f, z: Z[i] + (Z[i + 1] - Z[i]) * f, y: Y[i] + (Y[i + 1] - Y[i]) * f, tx: TX[i], tz: TZ[i], k: Ks[i], w: W[i] + (W[i + 1] - W[i]) * f, bank: BANK[i] }; };
  // hauteur de la piste (avec dévers et bosses) à une abscisse et un écart latéral donnés
  const roadY = (s, lat) => { const A = at(s); let y = A.y + A.bank * lat; for (const b of BUMPS) y += ramp(s, b); return y; };
  // hauteur du sol partout : piste, talus qui la bordent, flancs de la montagne
  function groundY(x, z) {
    const N = nearest(x, z); if (!N) return 40;
    const A = at(N.s), hw = A.w / 2, lat = N.lat, u = Math.abs(lat) - hw;
    let y = roadY(N.s, M.clamp(lat, -hw, hw));
    if (u > 0) y += 1.5 * (1 - Math.exp(-u / 0.9)) + 0.35 * u + 0.5 * Math.max(0, u - 5) + 0.05 * Math.sin(x * 0.7 + z * 0.4) * u;
    // (au-delà de la fin et avant le départ : la montagne)
    if (N.s <= 0.01) y += Math.max(0, -((x - X[0]) * TX[0] + (z - Z[0]) * TZ[0])) * 0.6;
    return y;
  }
  const kindAt = (x, z) => { const N = nearest(x, z); if (!N) return 1; return Math.abs(N.lat) < at(N.s).w / 2 ? 0 : 1; };
  return { n, L, X, Z, Y, TX, TZ, K: Ks, W, startS, finishS, at, nearest, roadY, groundY, kindAt, BUMPS };
}
