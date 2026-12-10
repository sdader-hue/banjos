import { buildCanyonRun } from './canyonrun.js';
import { buildDesert } from './desertmap.js';
// Décors extérieurs des nouveaux mini-jeux : le canyon des Quilles humaines et la ville du Parcours sur les toits.
// Même principe que le saloon : du physique (terrain, rochers, bâtiments, caisses) et du décor purement visuel (sim.decor).
import { CFG, GROUP, groups } from './config.js';
import * as M from './math.js';
import { buildTrack } from './minetrack.js';

const box = (x, y, z, hx, hy, hz, color, more = {}) => ({ shape: 'box', size: [hx, hy, hz], pos: [x, y, z], color, ...more });
const rng0 = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const smooth = (a, b, x) => { const t = M.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ========================================================================================================
// QUILLES HUMAINES : une piste naturelle au fond d'un canyon désertique (le lanceur en haut, sur un replat)
// ========================================================================================================
export const BOWL = { len: 56, half: 3.4, platZ0: 56, platZ1: 61, startZ: 1.6, throwerZ: 58.5, rackZ: 57.3, returnZ: -1.6, finishZ: 54.6 };
const L_ = BOWL.len;
// tracé : la piste serpente un peu (changements subtils de direction)
export const laneX = (z) => 0.7 * Math.sin(z / 8) * smooth(3, 8, z) * (1 - smooth(L_ - 6, L_ - 1, z));
// profil le long de l'axe : intégrale d'une pente toujours positive (un tonneau ne reste jamais coincé dans un creux) :
// pente de base nettement plus forte, qui se raidit vers le haut, ondulations ; trois ruptures de pente (un replat puis
// une marche raide mais franchissable à pied) où les tonneaux lancés décollent
const LIPS = [14, 29, 43], LIP_H = 0.3, LIP_W = 1.0;
const slopeAt = (z) => { let k = 0.11 + 0.045 * Math.sin(z * 0.62) * smooth(2, 6, z) + 0.0022 * Math.max(0, z - 18);
  for (const z0 of LIPS) { if (z > z0 && z < z0 + 2.4) k = 0.03; if (z > z0 - LIP_W && z <= z0) k += LIP_H / LIP_W; } return k; };
const PROF = (() => { const a = [0], n = Math.round(L_ / 0.05); for (let i = 1; i <= n; i++) a.push(a[i - 1] + slopeAt(i * 0.05 - 0.025) * 0.05); return a; })();
const profY = (z) => { const f = M.clamp(z, 0, L_) / 0.05, i = Math.min(PROF.length - 2, Math.floor(f)); return M.lerp(PROF[i], PROF[i + 1], f - i); };
export function bowlY(x, z) {
  if (globalThis.FLAT_BOWL) return 0;
  const zc = M.clamp(z, -8, BOWL.platZ0);
  let y = profY(zc);
  y += 0.07 * Math.exp(-(((zc - 7) / 0.8) ** 2)) - 0.08 * Math.exp(-(((zc - 22) / 1.1) ** 2)) + 0.06 * Math.exp(-(((zc - 36) / 0.8) ** 2));   // bosses et creux
  // zone de retour sous le départ : une cuvette
  if (z < 0) y = Math.max(-0.9, z * 0.18);
  // bords : la piste est une gouttière douce qui remonte vers les rochers
  const dx = Math.abs(x - laneX(zc)); y += 0.016 * dx * dx + (dx > 2.6 ? (dx - 2.6) ** 2 * 0.35 : 0);
  return y + 0.035 * Math.sin(x * 1.7 + z * 0.9) * Math.cos(z * 1.3) * smooth(1.5, 3, dx);
}
// Sol naturel physique. Là où l'on court (près de l'axe de la piste) : une colonne convexe pleine par case, sinon un pied
// poussé fort dans une surface sans épaisseur (heightfield, maillage) finit par passer dessous et le personnage s'écroule.
// Plus loin (bords, rochers) : un simple maillage de triangles suffit.
function heightfield(sim, fn, x0, x1, z0, z1, step, solidHalf = globalThis.SOLID_HALF ?? 6.5) {
  const R = sim.R, nc = Math.round((x1 - x0) / step), nr = Math.round((z1 - z0) / step), H = new Float32Array((nr + 1) * (nc + 1));
  const V = new Float32Array((nr + 1) * (nc + 1) * 3), I = [];
  for (let i = 0; i <= nr; i++) for (let j = 0; j <= nc; j++) { const x = x0 + j * step, z = z0 + i * step, y = fn(x, z), k = i * (nc + 1) + j; H[i + j * (nr + 1)] = y; V.set([x, y, z], k * 3); }
  // Sur la piste, deux surfaces superposées : des colonnes pleines pour les personnages seulement, et un maillage lisse
  // pour tout le reste (tonneaux, objets, rayons des capteurs) : un tonneau roule sans perdre d'élan aux joints des colonnes.
  const rb = sim.world.createRigidBody(R.RigidBodyDesc.fixed()), G = groups(GROUP.STATIC, 0xffff), GH = groups(GROUP.STATIC, 0xffff & ~GROUP.STATIC & ~GROUP.BALL), GO = groups(GROUP.STATIC, GROUP.STATIC | GROUP.BALL);
  const vy = (i, j) => H[i + j * (nr + 1)], Iin = [], cols = [];
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
    const xa = x0 + j * step, xb = xa + step, za = z0 + i * step, zb = za + step, xm = (xa + xb) / 2;
    const a = i * (nc + 1) + j, b = a + 1, dd = a + nc + 1, e = dd + 1;
    if (Math.abs(xm - laneX(Math.min(BOWL.platZ0, Math.max(0, (za + zb) / 2)))) < solidHalf && za > -8) {
      // (colonnes aux arêtes arrondies : un pied qui glisse d'une case à l'autre ne bute pas sur le joint)
      const rr = 0.04, ys = [vy(i, j), vy(i, j + 1), vy(i + 1, j), vy(i + 1, j + 1)].map((y) => y - rr), lo = Math.min(...ys) - 1.2;
      const pts = new Float32Array([xa + rr, ys[0], za + rr, xb - rr, ys[1], za + rr, xa + rr, ys[2], zb - rr, xb - rr, ys[3], zb - rr, xa + rr, lo, za + rr, xb - rr, lo, za + rr, xa + rr, lo, zb - rr, xb - rr, lo, zb - rr]);
      const d = R.ColliderDesc.roundConvexHull(pts, rr); if (d) { cols.push(sim.world.createCollider(d.setFriction(0.9).setRestitution(0).setCollisionGroups(GH), rb)); Iin.push(a, dd, b, b, dd, e); continue; }
    }
    I.push(a, dd, b, b, dd, e);
  }
  const flags = R.TriMeshFlags?.FIX_INTERNAL_EDGES ?? 0;
  const collider = sim.world.createCollider(R.ColliderDesc.trimesh(V, new Uint32Array(I), flags).setFriction(0.9).setRestitution(0).setCollisionGroups(G), rb);
  if (Iin.length) sim.world.createCollider(R.ColliderDesc.trimesh(V, new Uint32Array(Iin), flags).setFriction(0.8).setRestitution(0.05).setCollisionGroups(GO), rb);
  sim.statics.push({ rb, collider, size: [(x1 - x0) / 2, 1, (z1 - z0) / 2], kind: 'terrain' });
  sim.terrain = { nr, nc, H, x0, z0, step };
}
function rock(sim, x, y, z, hx, hy, hz, yaw, tilt, color) {
  return sim.addBody({ fixed: true, kind: 'rocher', pos: { x, y, z }, q: M.qmul(M.qaxis(0, 1, 0, yaw), M.qaxis(1, 0, 0, tilt)), friction: 0.8, restitution: 0.3, cols: [{ shape: 'box', size: [hx, hy, hz], color, look: 'rock' }] });
}
function canyonFlora(sim, B, Z1) {
  const D = sim.decor, r = rng0(907);
  // au bord de la piste (entre la piste et les parois) : buissons, touffes d'herbe, figuiers, crânes, arbres morts
  for (let i = 0; i < 70; i++) { const z = -6 + r() * (B.platZ0 + 4), sd = r() < 0.5 ? -1 : 1, x = laneX(Math.min(z, B.platZ0)) + sd * (3.25 + r() * 0.7), y = bowlY(x, z) - 0.05, k = r(), yaw = r() * 6;
    if (k < 0.4) D.push({ kind: 'shrub', pos: [x, y, z], size: 0.3 + r() * 0.25, seed: i, yaw });
    else if (k < 0.7) D.push({ kind: 'grass', pos: [x, y, z], size: 0.3 + r() * 0.2, seed: i, yaw });
    else if (k < 0.8) D.push({ kind: 'prickly', pos: [x, y, z], s0: 0.35 + r() * 0.2, seed: i, yaw });
    else if (k < 0.88) D.push({ kind: 'skull', pos: [x, y + 0.02, z], seed: i, yaw });
    else if (k < 0.95) D.push({ kind: 'rocks', pos: [x, y, z], size: 0.25, n: 3, color: 0xa86a48, seed: i, yaw });
    else D.push({ kind: 'deadtree', pos: [x, y, z], h: 2.2 + r(), seed: i, yaw }); }
  // sur les crêtes et au-delà des parois : saguaros, arbres morts, rochers, virevoltants
  for (let i = 0; i < 90; i++) { const z = -14 + r() * (Z1 + 30), sd = r() < 0.5 ? -1 : 1, x = laneX(Math.min(Math.max(z, 0), B.platZ0)) + sd * (9 + r() * 30), y = z > Z1 + 4 ? 6 : 0.2, k = r(), yaw = r() * 6;
    if (k < 0.45) D.push({ kind: 'cactus', pos: [x, y - 0.2, z], h: 2 + r() * 2.4, seed: i, yaw });
    else if (k < 0.6) D.push({ kind: 'deadtree', pos: [x, y - 0.2, z], h: 2.5 + r() * 2, seed: i, yaw });
    else if (k < 0.85) D.push({ kind: 'shrub', pos: [x, y - 0.1, z], size: 0.5 + r() * 0.4, dense: true, seed: i, yaw });
    else D.push({ kind: 'rock', pos: [x, y + 0.3, z], size: [0.8 + r() * 1.4, 0.6 + r(), 0.8 + r()], color: [0xa65a36, 0xb86a40, 0x9a4e2e][i % 3], seed: i, yaw }); }
  // près du départ : clôture, roue de chariot abandonnée, tonneaux, panneau ; virevoltants sur la piste de retour
  D.push({ kind: 'fence', ends: [[-3.6, bowlY(-3.6, -4), -4], [-3.6, bowlY(-3.6, 2), 2]], h: 1.0 }, { kind: 'fence', ends: [[3.8, bowlY(3.8, -4), -4], [3.8, bowlY(3.8, 2), 2]], h: 1.0 });
  D.push({ kind: 'wheel', r: 0.5, pos: [-3.5, bowlY(-3.5, 3.2) + 0.45, 3.2], rot: [0.25, 1.3, 0] }, { kind: 'barrel', pos: [3.6, bowlY(3.6, -2.6), -2.6] }, { kind: 'barrel', pos: [3.4, bowlY(3.4, -1.8), -1.8], seed: 2 }, { kind: 'crate', pos: [-3.3, bowlY(-3.3, -2.8), -2.8], yaw: 0.4 });
  for (let i = 0; i < 6; i++) { const z = -5 + r() * 4, x = (r() - 0.5) * 5; D.push({ kind: 'tumbleweed', pos: [x, bowlY(x, z), z], size: 0.3 + r() * 0.2, seed: i }); }
  // sur le replat du lanceur : caisses de dynamite et lanterne sur poteau
  D.push({ kind: 'crate', pos: [3.0, bowlY(3, B.platZ0 + 3.5), B.platZ0 + 3.5], size: 0.55, yaw: 0.3 }, { kind: 'crate', pos: [3.1, bowlY(3, B.platZ0 + 3.5) + 0.55, B.platZ0 + 3.5], size: 0.45, yaw: 0.9, seed: 3 }, { kind: 'lamppost', pos: [-3.2, bowlY(-3.2, B.platZ0 + 4), B.platZ0 + 4], h: 2.6, yaw: 0.2 });
}
function buildBowling(sim) {
  const B = BOWL, r = rng0(7), D = sim.decor, Z1 = B.platZ1 + 3;
  sim.bounds = { x0: -60, x1: 60, z0: -40, z1: Z1 + 40, y0: -4, y1: 50 };
  if (globalThis.BOX_FLOOR) sim.addStatic(30, 1, 40, 0, -1, 20, 'floor'); else heightfield(sim, bowlY, -16, 16, -9, Z1 + 2, 0.5, globalThis.SOLID_HALF ?? 4.6);
  // parois du canyon : de gros blocs de roche irréguliers qui bordent la piste (et font dévier les tonneaux)
  const cols = [0xa65a36, 0x9a4e2e, 0xb86a40, 0x8e4a2c, 0xc07448];
  for (let z = -8; z < Z1; z += 1.9) for (const sd of [-1, 1]) {
    const hx = 0.9 + r() * 1.1, hy = 1.2 + r() * 2.6 + (z > B.platZ0 - 2 ? 1.5 : 0), hz = 0.9 + r() * 0.9, x = laneX(Math.min(z, B.platZ0)) + sd * (3.9 + hx * 0.7 + r() * 0.4);
    rock(sim, x, bowlY(x, z) + hy * 0.55, z, hx, hy, hz, r() * 3, (r() - 0.5) * 0.3, cols[Math.floor(r() * cols.length)]);
    if (r() < 0.5) { const x2 = x + sd * (hx + 1.2); rock(sim, x2, bowlY(x2, z) + hy, z + (r() - 0.5), hx * 1.2, hy * 1.4, hz * 1.2, r() * 3, 0, cols[Math.floor(r() * cols.length)]); }
    if (r() < 0.35) { const x3 = x + sd * (hx + 3.2); rock(sim, x3, bowlY(x3, z) + hy * 1.6, z, hx * 1.6, hy * 2.2, hz * 1.5, r() * 3, 0, cols[Math.floor(r() * cols.length)]); }
  }
  // fond : falaise derrière le lanceur, rochers derrière la zone de retour
  for (let x = -9; x <= 9; x += 2.4) { rock(sim, x, bowlY(x, Z1 - 1) + 2.6, Z1 - 0.8 + r() * 0.6, 1.4, 3.2 + r() * 1.6, 1.2, r() * 0.5, 0, cols[Math.floor(r() * 5)]); rock(sim, x, -0.4, -9.5, 1.4, 1.2 + r(), 1.0, r(), 0, cols[Math.floor(r() * 5)]); }
  // décor : montagnes et mesas au loin, buissons secs, arbres morts, panneaux
  for (const [k, [x, z, w, h, c]] of [[-60, 86, 30, 26, 0x9a5a52], [-20, 126, 40, 34, 0x8a5250], [35, 111, 34, 30, 0x9e5e58], [75, 70, 26, 20, 0xa86a5a], [-80, 20, 30, 22, 0x9a5a4a], [80, -10, 30, 18, 0xa86450], [0, -70, 50, 16, 0x9e5e4e], [-70, 50, 24, 18, 0xaa6a58]].entries())
    D.push({ kind: 'mesa', pos: [x, -1, z], size: [w, h + 3, w / 1.25], color: c, seed: 200 + k });
  // (décor seul : son propre tirage aléatoire, la physique du niveau ne change pas)
  canyonFlora(sim, B, Z1);
  D.push({ kind: 'sign', pos: [laneX(1) - 4.3, bowlY(-4.3, 1) + 1.8, 0.2], rot: [0, Math.PI / 2, 0], size: [1.6, 0.6], text: 'DÉPART', sub: 'cap sur la ligne d’arrivée', bg: '#5a2a12', fg: '#f0c860' });
  D.push({ kind: 'sign', pos: [-3.4, bowlY(-3.4, B.platZ0 + 2) + 1.6, B.platZ0 + 2], rot: [0, Math.PI / 2, 0], size: [1.6, 0.6], text: 'LANCEUR', bg: '#5a2a12', fg: '#f0c860' });
  // ligne d'arrivée (décor seul ; la règle est dans tickQuilles) : damier au sol qui épouse la gouttière, deux poteaux et une banderole
  { const z = B.finishZ, lx = laneX(z), pts = []; for (let x = lx - 3.3; x <= lx + 3.31; x += 0.3) pts.push([x, bowlY(x, z), z]);
    D.push({ kind: 'finishline', pts });
    const y0 = bowlY(lx, z); D.push({ kind: 'sign', pos: [lx, y0 + 3.0, z], rot: [0, Math.PI, 0], size: [3.2, 0.7], text: 'ARRIVÉE', sub: 'franchis la ligne pour gagner', bg: '#7a1a10', fg: '#f6e6b8' }); }
  sim.outdoor = { sky: 0xeab07a, ground: 0xc08050, fog: [60, 190], terrainColors: { lane: 0xd09a62, bank: 0xa8643c, pit: 0x9a6a44 } };
}

// ========================================================================================================
// PARCOURS SUR LES TOITS : une ville western, un seul enchaînement d'obstacles d'un toit à l'autre
// ========================================================================================================
export const TOWN = {
  // bâtiments du parcours : [x0, x1, z0, z1, hauteur, couleur]
  course: [[-5, 4, -3.5, 3.5, 6, 0xb07a4a], [12.4, 17.4, -3, 3, 6, 0x9a6a48], [20, 25.4, -3, 3, 5.4, 0xc0905a], [31.0, 35.0, -3, 3, 5.0, 0xa87a50], [41.0, 45.2, -3, 3, 4.6, 0xb88a58], [51.2, 56, -3.5, 3.5, 4.0, 0x9a7050]],
  // passage d'équilibre A→B : poutres fixes et planches en balancier (elles basculent de côté sous le poids)
  beams: [{ x0: 3.9, x1: 5.6 }, { x0: 8.4, x1: 9.0 }, { x0: 11.8, x1: 12.5 }], beamY: 6, beamW: 0.11,
  rollers: [{ x0: 5.6, x1: 8.4 }, { x0: 9.0, x1: 11.8 }],
  // fin du parcours : barres (D→E) puis fils (E→F) : 6 m de vide, trop pour un saut. Trois supports en escalier descendant :
  // on s'agrippe, on se balance, on lâche vers le suivant (un peu plus bas, il se rattrape au vol), puis vers le toit
  bars: [{ x: 36.6, y: 7.0, z0: -1.3, z1: 1.3, r: 0.035, kind: 'barre', set: 0 }, { x: 38.1, y: 6.8, z0: -1.3, z1: 1.3, r: 0.035, kind: 'barre', set: 0 }, { x: 39.6, y: 6.6, z0: -1.3, z1: 1.3, r: 0.035, kind: 'barre', set: 0 },
    { x: 46.7, y: 6.6, z0: -1.3, z1: 1.3, r: 0.02, kind: 'fil', set: 1 }, { x: 48.2, y: 6.4, z0: -1.3, z1: 1.3, r: 0.02, kind: 'fil', set: 1 }, { x: 49.7, y: 6.2, z0: -1.3, z1: 1.3, r: 0.02, kind: 'fil', set: 1 }],
  // passerelle à bascule C→D : longue planche sur un pivot central, elle bascule quand on passe le milieu
  seesaw: { x: 28.2, half: 3.0, w: 0.32, py: 5.65, yA: 5.4, yB: 5.0 },
  // saut final depuis le toit F dans la charrette de foin, puis la ligne d'arrivée dans la rue
  hay: { x0: 57.6, x1: 61.8, z0: -1.3, z1: 1.3, bed: 0.75, top: 1.55 },
  finishX: 64.2, startX: -2.6, fallY: 2.6,
};
// (l'habillage — bardage, fenêtres, porche, fronton — est fait par le client à partir de l'élément « house » du décor ;
// le volume de collision reste une simple boîte)
let houseSeed = 0;
function building(sim, x0, x1, z0, z1, h, color, r, course, extra = {}) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  sim.addBody({ fixed: true, kind: 'bâtiment', pos: { x: cx, y: h / 2, z: cz }, friction: 0.9, cols: [{ shape: 'box', size: [hx, h / 2, hz], color, look: 'skip' }] });
  const awning = !course || r() < 0.6;   // (tirage gardé : la suite des tirages aléatoires du niveau ne change pas)
  sim.decor.push({ kind: 'house', x0, x1, z0, z1, h, color, front: extra.front ?? (cz > 8 ? -1 : 1), course, awning, seed: 101 + houseSeed++, ...extra });
}
function townProps(sim, T) {
  const D = sim.decor, r = rng0(919);
  // lampadaires et poteaux d'attache le long des trottoirs, bancs sur les porches
  for (let x = -10; x < 76; x += 11) { if (x > 52 && x < 67) continue; D.push({ kind: 'lamppost', pos: [x + 0.5, 0, 4.9], yaw: Math.PI / 2 }, { kind: 'lamppost', pos: [x + 6, 0, 13.0], yaw: -Math.PI / 2 }); }
  for (const [x, z, yaw] of [[-9, 6.2, 0], [17.5, 12.4, 0], [36.5, 12.2, 0], [70, 6.0, 0], [-6, 12.3, 0]]) D.push({ kind: 'hitch', pos: [x, 0, z], yaw, len: 2.4 });
  for (const [x, z, yaw] of [[-1.5, 3.4, Math.PI], [23, 3.4, Math.PI], [44, 3.4, Math.PI], [4, 14.6, 0], [33, 13.6, 0], [55, 13.6, 0]]) D.push({ kind: 'bench', pos: [x, 0.08, z], yaw: yaw === 0 ? Math.PI : 0, len: 1.5 });
  for (const [x, z] of [[11.5, 13.2], [29.5, 13.6], [41, 13.4], [62, 13.4], [-11, 5.0], [19.6, 4.2]]) { D.push({ kind: 'crate', pos: [x, 0, z], yaw: r() }); if (r() < 0.5) D.push({ kind: 'sack', pos: [x + 0.6, 0, z + 0.2], yaw: r() * 3 }); }
  // poteaux télégraphiques derrière les maisons du parcours, avec leurs fils
  const poles = []; for (let x = -24; x < 104; x += 14) poles.push([x, 0, -7.5]);
  for (const p of poles) D.push({ kind: 'pole', pos: p, h: 6.5, yaw: Math.PI / 2 });
  for (let i = 0; i + 1 < poles.length; i++) for (const dz of [-0.55, -0.2, 0.2, 0.55]) D.push({ kind: 'wire', ends: [[poles[i][0], 6.25, -7.5 + dz], [poles[i + 1][0], 6.25, -7.5 + dz]], sag: 0.45 });
  // dehors de la ville : château d'eau, éoliennes, cimetière, enclos, cactus, buissons, arbres morts
  D.push({ kind: 'watertower', pos: [8, 0, -13], h: 6.5 }, { kind: 'windmill', pos: [58, 0, -17], h: 8.5, yaw: 0.6 }, { kind: 'windmill', pos: [-22, 0, 26], h: 7.5, yaw: 2.2, seed: 2 });
  for (let i = 0; i < 7; i++) D.push({ kind: 'grave', pos: [86 + (i % 4) * 1.4, 0, -13 + Math.floor(i / 4) * 2.4], yaw: Math.PI + (r() - 0.5) * 0.2, seed: i });
  D.push({ kind: 'fence', ends: [[84.5, 0, -14.5], [92, 0, -14.5]] }, { kind: 'fence', ends: [[84.5, 0, -14.5], [84.5, 0, -8]] }, { kind: 'fence', ends: [[92, 0, -14.5], [92, 0, -8]] });
  D.push({ kind: 'fence', ends: [[38, 0, -19], [52, 0, -19]] }, { kind: 'fence', ends: [[38, 0, -19], [38, 0, -10]] }, { kind: 'fence', ends: [[52, 0, -19], [52, 0, -10]] }, { kind: 'trough', pos: [44, 0, -16], len: 2.4, yaw: 0.1 });
  for (let i = 0; i < 110; i++) { let x = -34 + r() * 140, z = (r() < 0.5 ? -1 : 1) * (9 + r() * 34); if (z > 0 && z < 24) z += 24; if (z < 0 && z > -9) z -= 9;
    if (x > 80 && x < 95 && z > -16 && z < -6) continue; const k = r(), yaw = r() * 6;
    if (k < 0.3) D.push({ kind: 'cactus', pos: [x, 0, z], h: 1.8 + r() * 2.4, seed: i, yaw }); else if (k < 0.6) D.push({ kind: 'shrub', pos: [x, 0, z], size: 0.35 + r() * 0.35, seed: i, yaw });
    else if (k < 0.75) D.push({ kind: 'grass', pos: [x, 0, z], size: 0.35, seed: i, yaw }); else if (k < 0.83) D.push({ kind: 'deadtree', pos: [x, 0, z], h: 2.4 + r() * 2, seed: i, yaw });
    else if (k < 0.92) D.push({ kind: 'rocks', pos: [x, 0, z], size: 0.5 + r() * 0.6, n: 4, color: 0xa87a5a, seed: i, yaw }); else D.push({ kind: 'prickly', pos: [x, 0, z], s0: 0.45, seed: i, yaw }); }
  // dans la rue : virevoltants, touffes d'herbe le long des trottoirs, roue appuyée, sacs
  for (let i = 0; i < 8; i++) { const x = -10 + r() * 62, z = 6.5 + r() * 5.5; D.push({ kind: 'tumbleweed', pos: [x, 0, z], size: 0.3 + r() * 0.15, seed: i }); }
  for (let i = 0; i < 30; i++) { const x = -14 + r() * 90, z = r() < 0.5 ? 4.8 + r() * 0.4 : 13.4 - r() * 0.3; D.push({ kind: 'grass', pos: [x, 0, z], size: 0.22, seed: i }); }
  D.push({ kind: 'wheel', r: 0.48, pos: [26.5, 0.5, 14.5], rot: [0.2, 0, 0] }, { kind: 'wheel', r: 0.48, pos: [-12.7, 0.47, 4.8], rot: [-0.25, 0.3, 0], seed: 3 });
}
function buildTown(sim) {
  houseSeed = 0;
  const T = TOWN, D = sim.decor, r = rng0(11), R = sim.R;
  sim.bounds = { x0: -40, x1: 110, z0: -50, z1: 50, y0: -3, y1: 40 };
  sim.addStatic(80, 1, 50, 30, -1, 0, 'floor');
  for (const b of T.course) building(sim, ...b, r, true);
  // autres maisons et commerces le long de la rue (toits variés, plus hauts ou plus bas)
  for (const [x0, x1, z0, z1, h, c] of [[-14, -6, -4, 4, 4.5, 0x7a5a3a], [6.0, 10.5, -4.5, -2.0, 3.2, 0x8a6a4a], [68, 76, -4, 4, 5.2, 0x8a5a3a],
    [-12, -2, 14, 22, 5.5, 0x7a4a2e], [0, 9, 15, 22, 4.2, 0x8a6a40], [11, 19, 14, 22, 6.5, 0x6a4a34], [21, 29, 15, 22, 4.8, 0x9a6a44], [31, 40, 14, 22, 5.8, 0x7a5236], [42, 50, 15, 22, 4.4, 0x8a5a3a], [52, 61, 14, 22, 6.0, 0x6e4a32], [63, 72, 15, 22, 4.6, 0x8a6240]])
    building(sim, x0, x1, z0, z1, h, c, r, false);
  for (const [k, [x, z, w, h]] of [[-8, -14, 6, 7], [20, -14, 8, 9], [45, -13, 7, 8], [70, -14, 9, 7]].entries()) D.push({ kind: 'shack', pos: [x, 0, z], size: [w, 6], h: h - 0.9, color: [0x6a4a34, 0x7a4a2e, 0x5e4430, 0x8a5a3a][k], seed: 300 + k });
  // enseignes des commerces
  for (const [x, y, z, t, sub] of [[0, 4.6, 3.56, 'SALOON', 'whisky · poker'], [14.9, 4.6, 3.06, 'BANQUE', 'coffre-fort'], [22.7, 4.2, 3.06, 'BARBIER', 'rasage 10 cents'], [33.0, 3.8, 3.06, 'ÉPICERIE', 'farine · café'], [43.1, 3.4, 3.06, 'SHÉRIF', ''], [53.6, 3.0, 3.56, 'HÔTEL', 'chambres']])
    D.push({ kind: 'sign', pos: [x, y, z], size: [2.6, 0.7], text: t, sub, bg: '#3a2010', fg: '#f0c860' });
  // passage d'équilibre : poutres fixes étroites et planches en balancier. Une planche tourne autour de son axe (dans le
  // sens de la marche) : le poids du coureur la fait pencher dès qu'il s'écarte du milieu ; lourde, elle continue d'osciller
  sim.narrows = []; sim.rollers = [];
  const Y = T.beamY;
  for (const B of T.beams) { const cx = (B.x0 + B.x1) / 2, L = (B.x1 - B.x0) / 2;
    sim.addBody({ fixed: true, kind: 'poutre', pos: { x: cx, y: Y - 0.08, z: 0 }, friction: 1.0, cols: [{ shape: 'box', size: [L, 0.08, T.beamW], color: 0x8a6038 }] });
    if (B.x1 - B.x0 < 1) D.push(box(cx, (Y - 0.16) / 2, 0, 0.09, (Y - 0.16) / 2, 0.09, 0x4a3020));   // poteau sous les petits paliers
    sim.narrows.push({ p: { x: B.x0, z: 0 }, u: { x: 1, z: 0 }, x0: B.x0, x1: B.x1, y: Y }); }
  for (const P of T.rollers) { const cx = (P.x0 + P.x1) / 2, L = (P.x1 - P.x0) / 2 - 0.02;
    const o = sim.addBody({ kind: 'planche', pos: { x: cx, y: Y - 0.05, z: 0 }, mass: 48, friction: 1.1, damping: 0.05, cols: [{ shape: 'box', size: [L, 0.05, 0.24], color: 0xa07a4a },
      { shape: 'box', size: [L, 0.06, 0.06], off: [0, -0.12, 0.19], color: 0x3a2a1a, hidden: true }, { shape: 'box', size: [L, 0.06, 0.06], off: [0, -0.12, -0.19], color: 0x3a2a1a, hidden: true }] });
    o.rb.setAngularDamping(0.04); o.noGrab = true;   // (lestée sur les bords, sous la planche : beaucoup d'inertie)
    const piv = sim.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, Y - 0.17, 0));
    const j = sim.world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: -0.12, z: 0 }, { x: 1, y: 0, z: 0 }), piv, o.rb, true); j.setContactsEnabled(false); j.setLimits?.(-0.5, 0.5);
    sim.rollers.push({ o, x0: P.x0, x1: P.x1 }); sim.narrows.push({ p: { x: P.x0, z: 0 }, u: { x: 1, z: 0 }, x0: P.x0, x1: P.x1, y: Y, roll: o });
    D.push(box(cx, Y - 0.2, 0, L, 0.03, 0.05, 0x4a3020));                                               // axe
    for (const ex of [P.x0 + 0.1, P.x1 - 0.1]) D.push(box(ex, (Y - 0.2) / 2, 0, 0.08, (Y - 0.2) / 2, 0.08, 0x4a3020)); }
  // barre et fil : portique (poteaux, traverse), la barre tenue par deux cordes (décor : seule la main s'y accroche)
  sim.bars = [];
  for (const [k, b] of T.bars.entries()) {
    const top = b.y + 0.9;
    for (const sd of [-1, 1]) D.push(box(b.x, b.y + 0.45, sd * 1.25, 0.015, 0.45, 0.015, 0xc8b080));
    if (k === 0 || T.bars[k - 1].set !== b.set) { const b2 = T.bars.filter((x) => x.set === b.set).pop(), xa = b.x - 1.6, xb = b2.x + 1.6, xm = (xa + xb) / 2;
      for (const sd of [-1, 1]) D.push(box(xm, top, sd * 1.6, (xb - xa) / 2 + 0.1, 0.07, 0.07, 0x4a3020));
      for (const x of [xa, xb]) for (const sd of [-1, 1]) { const g = T.course.find((c) => x >= c[0] - 0.4 && x <= c[1] + 0.4); const y0 = g ? g[4] : 0; D.push(box(x, (y0 + top) / 2, sd * 1.6, 0.08, (top - y0) / 2, 0.08, 0x4a3020)); } }
    D.push({ shape: 'cyl', size: [(b.z1 - b.z0) / 2, b.r], pos: [b.x, b.y, (b.z0 + b.z1) / 2], rot: [Math.PI / 2, 0, 0], color: b.kind === 'fil' ? 0x2a2a2a : 0x9a9a9a, metal: true });
    sim.bars.push({ p0: { x: b.x, y: b.y, z: b.z0 }, p1: { x: b.x, y: b.y, z: b.z1 }, kind: b.kind });
  }
  // passerelle à bascule (vraie planche lourde sur un pivot ; au départ elle repose sur le toit D)
  { const S = T.seesaw, py = S.py, aA = Math.asin((py - S.yA - 0.06) / S.half), aB = -Math.asin((py - S.yB - 0.06) / S.half);
    const o = sim.addBody({ kind: 'bascule', pos: { x: S.x, y: py, z: 0 }, q: M.qaxis(0, 0, 1, aA), mass: 70, friction: 1.1, damping: 0.05, cols: [{ shape: 'box', size: [S.half, 0.06, S.w], color: 0x9a7448 }] });
    o.rb.setAngularDamping(0.2); o.noGrab = true;
    const piv = sim.world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(S.x, py, 0));
    const j = sim.world.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), piv, o.rb, true); j.setContactsEnabled(false); j.setLimits?.(aB - 0.03, aA + 0.03);
    sim.seesaw = { o, ...S, tilt: aA };
    sim.narrows.push({ p: { x: S.x - S.half, z: 0 }, u: { x: 1, z: 0 }, x0: S.x - S.half, x1: S.x + S.half, y: null, plank: o });
    D.push(box(S.x, py / 2, 0, 0.12, py / 2 - 0.05, 0.5, 0x4a3020), box(S.x, py - 0.1, 0, 0.1, 0.1, S.w + 0.1, 0x2a2a2a)); }
  // charrette de foin : le plateau est physique, la paille amortit (zone qui freine ce qui tombe dedans)
  { const H = T.hay, cx = (H.x0 + H.x1) / 2, hx = (H.x1 - H.x0) / 2, hz = (H.z1 - H.z0) / 2;
    sim.addBody({ fixed: true, kind: 'charrette', pos: { x: cx, y: H.bed / 2, z: 0 }, friction: 1.2, cols: [{ shape: 'box', size: [hx, H.bed / 2, hz], color: 0x6a4426 }] });
    for (const sd of [-1, 1]) sim.addBody({ fixed: true, kind: 'ridelle', pos: { x: cx, y: H.bed + 0.25, z: sd * (hz + 0.04) }, cols: [{ shape: 'box', size: [hx, 0.25, 0.04], color: 0x5a3a20 }] });
    for (const [dx, dz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) D.push({ shape: 'cyl', size: [0.08, 0.42], pos: [cx + dx * (hx - 0.5), 0.42, dz * (hz + 0.12)], rot: [Math.PI / 2, 0, 0], color: 0x3a2a1a });
    for (let i = 0; i < 9; i++) D.push(box(H.x0 + 0.6 + (i % 3) * 1.5 + r() * 0.15, H.bed + 0.32 + Math.floor(i / 3) * 0.04, -0.7 + Math.floor(i / 3) * 0.7, 0.55, 0.3 + r() * 0.08, 0.34, i % 2 ? 0xe0c060 : 0xd8b450, { rot: [0, (r() - 0.5) * 0.4, 0] }));
    sim.hay = H; }
  // la rue : charrettes, tonneaux, bottes de paille, abreuvoir, poteaux d'attache
  for (const [k, [x, z]] of [[6, 10.5], [27, 11], [47, 10.2]].entries()) D.push({ kind: 'wagon', pos: [x, 0, z], yaw: 0.1 * (k - 1), cover: k === 1, hay: k === 2, seed: k });
  for (const [k, [x, z]] of [[-3, 5], [9.5, 4.6], [16, 5.2], [34, 4.4], [66, 5], [70, 4.6]].entries()) D.push({ kind: 'barrel', pos: [x, 0, z], seed: k });
  for (const [k, [x, z]] of [[2, 5.6], [24, 5.4], [39, 6], [56, 6.4]].entries()) D.push({ kind: 'hay', pos: [x, 0, z], yaw: k * 0.4, seed: k });
  D.push({ kind: 'trough', pos: [14, 0, 5.4], len: 2.2 });
  // arrivée : une banderole au-dessus de la rue, juste après la charrette
  D.push({ kind: 'sign', pos: [T.finishX, 3.0, 0], rot: [0, -Math.PI / 2, 0], size: [3.2, 0.8], text: 'ARRIVÉE', bg: '#3a2010', fg: '#f0c860' });
  for (const sd of [-1, 1]) D.push(box(T.finishX, 1.6, sd * 1.9, 0.07, 1.6, 0.07, 0x4a3020));
  D.push(box(T.finishX, 0.01, 0, 0.06, 0.01, 1.9, 0xf0e0b0));
  D.push({ kind: 'sign', pos: [T.startX - 1.6, 6 + 1.5, 0], rot: [0, Math.PI / 2, 0], size: [2.0, 0.6], text: 'DÉPART', bg: '#3a2010', fg: '#f0c860' });
  // collines au loin
  for (const [k, [x, z, w, h, c]] of [[30, -62, 60, 18, 0xa8705a], [-50, 30, 36, 14, 0x9a6a56], [110, 20, 36, 16, 0xa87460], [30, 72, 70, 20, 0x9e6a58], [-20, -55, 30, 12, 0xa06a54], [85, 60, 34, 15, 0xa0705c]].entries()) D.push({ kind: 'mesa', pos: [x, -0.5, z], size: [w, h, w / 2.2], color: c, seed: 400 + k });
  townProps(sim, T);
  sim.outdoor = { sky: 0xe8c08a, ground: 0xc8955a, fog: [55, 160] };
}

// ========================================================================================================
// TRAIN DE LA MINE : une route de montagne qui descend en lacets (tracé : minetrack.js). Le sol est un ruban qui suit la
// piste (chaussée + talus des deux côtés), en un seul maillage de triangles ; quelques obstacles physiques sur la piste.
// ========================================================================================================
// ruban du sol (chaussée + talus) : sommets, triangles, nature de chaque sommet (0 chaussée, 1 talus), nombre de colonnes
export const MINE_BANK = [0.4, 1.1, 2.2, 4, 6.5, 10, 14];
export const mineBankY = (u) => 1.5 * (1 - Math.exp(-u / 0.9)) + 0.35 * u + 0.5 * Math.max(0, u - 5);
export function mineRibbon(T) {
  // talus : profil latéral (au-delà du bord de la chaussée)
  const BANK = MINE_BANK, bankY = mineBankY;
  const S0 = -6, S1 = T.L + 6, step = 1, NR = 8;
  const pos = [], kind = [], idx = [];
  let cols = 0;
  for (let s = S0; s <= S1; s += step) {
    const sc = M.clamp(s, 0, T.L), A = T.at(sc), hw = A.w / 2, nx = -A.tz, nz = A.tx;
    // centre prolongé tout droit au-delà des extrémités
    const ext = s - sc, cx = A.x + A.tx * ext, cz = A.z + A.tz * ext;
    // (côté intérieur d'un virage serré : talus raccourci pour que les sections ne se croisent pas)
    const rad = Math.abs(A.k) > 1e-4 ? 1 / Math.abs(A.k) : 999, inner = A.k > 0 ? 1 : -1;
    const lats = [];
    for (let j = BANK.length - 1; j >= 0; j--) lats.push([-(hw + BANK[j]), BANK[j]]);
    for (let j = 0; j <= NR; j++) lats.push([-hw + (2 * hw * j) / NR, 0]);
    for (let j = 0; j < BANK.length; j++) lats.push([hw + BANK[j], BANK[j]]);
    cols = lats.length;
    for (const [lat0, u] of lats) {
      let lat = lat0;
      const lim = Math.max(hw + 0.4, (rad - 0.5) * 0.9);
      if (Math.sign(lat) === inner && Math.abs(lat) > lim) lat = inner * lim;
      const uu = Math.max(0, Math.abs(lat) - hw);
      let y = T.roadY(sc, M.clamp(lat, -hw, hw)) - (ext < 0 ? ext * 0.03 : ext * 0.06) + (uu > 0 ? bankY(uu) + 0.04 * Math.sin(cx * 0.7 + cz * 0.4) * uu : 0);
      if (ext < 0) y += 0; 
      pos.push(cx + nx * lat, y, cz + nz * lat); kind.push(u > 0 ? 1 : 0);
    }
  }
  const rows = pos.length / 3 / cols;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols - 1; j++) { const a = i * cols + j, b = a + 1, d = a + cols, e = d + 1; idx.push(a, b, d, b, e, d); }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx), kind: new Uint8Array(kind), cols };
}
export const MINE_TRACK = buildTrack();
function mineProps(sim, T, onRoad) {
  const D = sim.decor, r = rng0(933), bankY = mineBankY;
  const side = (s, u, sd) => { const A = T.at(s), lat = sd * (A.w / 2 + u), rad = Math.abs(A.k) > 1e-4 ? 1 / Math.abs(A.k) : 999;
    if (Math.sign(lat) === (A.k > 0 ? 1 : -1) && Math.abs(lat) > rad * 0.8) return null;
    return { x: A.x - A.tz * lat, y: T.roadY(s, sd * A.w / 2) + bankY(u), z: A.z + A.tx * lat, yaw: Math.atan2(A.tx, A.tz) }; };
  // le carreau de la mine au départ : chevalement, cabanes, rails, wagonnets de minerai, tas de bois
  { const a = side(10, 7, 1), b = side(22, 6, -1), c = side(30, 8, 1), d2 = side(6, 5, -1);
    if (a) D.push({ kind: 'headframe', pos: [a.x, a.y - 0.3, a.z], yaw: a.yaw, h: 9 });
    if (b) D.push({ kind: 'shack', pos: [b.x, b.y - 0.2, b.z], yaw: b.yaw + Math.PI / 2, size: [4.5, 3.5], h: 2.6, seed: 1 });
    if (c) D.push({ kind: 'shack', pos: [c.x, c.y - 0.2, c.z], yaw: c.yaw - Math.PI / 2, size: [3.6, 3], h: 2.4, color: 0x7a5a3a, seed: 2 });
    if (d2) { D.push({ kind: 'rails', pos: [d2.x, d2.y - 0.1, d2.z], yaw: d2.yaw, len: 8 }, { kind: 'orecart', pos: [d2.x, d2.y, d2.z], yaw: d2.yaw }); } }
  for (const [s0, u, sd] of [[16, 4.5, 1], [40, 4, -1], [44, 4.2, -1]]) { const p = side(s0, u, sd); if (p) D.push({ kind: 'orecart', pos: [p.x, p.y - 0.05, p.z], yaw: p.yaw + r() }); }
  // le long de la descente : cadres de soutènement avec lanterne, troncs couchés, sapins, herbes, fleurs, rochers
  for (let s = 24; s < T.L - 10; s += 38 + r() * 20) { const A = T.at(s), sd = r() < 0.5 ? -1 : 1, p = side(s, 1.4, sd); if (p) D.push({ kind: 'timber', pos: [p.x, p.y - 0.4, p.z], yaw: p.yaw + Math.PI / 2, w: 1.6, h: 3 }); }
  for (let s = 3; s < T.L; s += 2.2) for (const sd of [-1, 1]) { if (r() < 0.35) continue; const u = 0.8 + r() * 12, p = side(s + r() * 2, u, sd); if (!p) continue; const k = r(), yaw = r() * 6;
    if (k < 0.45) D.push({ kind: 'grass', pos: [p.x, p.y - 0.05, p.z], size: 0.35 + r() * 0.25, color: 0x8a9a4a, seed: Math.round(s * 3), yaw });
    else if (k < 0.62) D.push({ kind: 'shrub', pos: [p.x, p.y - 0.05, p.z], size: 0.35 + r() * 0.35, color: 0x5a7a3a, seed: Math.round(s * 3), yaw });
    else if (k < 0.7) D.push({ kind: 'log', pos: [p.x, p.y - 0.08, p.z], len: 2 + r() * 2, yaw, seed: Math.round(s) });
    else if (k < 0.85 && u > 4) D.push({ kind: 'pine', pos: [p.x, p.y - 0.1, p.z], h: 3.5 + r() * 4, seed: Math.round(s * 5 + sd), snow: r() < 0.15 });
    else if (u > 2) D.push({ kind: 'rocks', pos: [p.x, p.y - 0.1, p.z], size: 0.4 + r() * 0.5, n: 3, color: 0x8a8278, seed: Math.round(s * 3), yaw }); }
  // forêt plus dense sur les pentes lointaines
  for (let s = 0; s < T.L; s += 3) for (const sd of [-1, 1]) { if (r() < 0.4) continue; const p = side(s, 13 + r() * 10, sd); if (p) D.push({ kind: 'pine', pos: [p.x, p.y - 0.3, p.z], h: 4 + r() * 5, seed: Math.round(s * 11 + sd), color: [0x2e4a2a, 0x3a5a30, 0x28402a, 0x34503a][Math.floor(r() * 4)] }); }
}
function buildMine(sim) {
  const T = MINE_TRACK, D = sim.decor, r = rng0(43), R = sim.R; sim.track = T;
  const bankY = mineBankY, RB = mineRibbon(T);
  const V = RB.pos, I = RB.idx;
  const rb = sim.world.createRigidBody(R.RigidBodyDesc.fixed());
  const collider = sim.world.createCollider(R.ColliderDesc.trimesh(V, I, R.TriMeshFlags?.FIX_INTERNAL_EDGES ?? 0).setFriction(0.9).setRestitution(0.05).setCollisionGroups(groups(GROUP.STATIC, 0xffff)), rb);
  sim.statics.push({ rb, collider, size: [1, 1, 1], kind: 'ribbon' });
  sim.ribbon = RB;
  // fond de vallée sous tout le tracé (si l'on passe par-dessus un talus)
  sim.addStatic(140, 1, 280, 0, -1.2, 240, 'floor');
  // obstacles physiques sur la chaussée : rochers tombés (fixes), tonneaux et caisses (mobiles), à des endroits variés
  const onRoad = (s, lat, y = 0) => { const A = T.at(s); return { x: A.x - A.tz * lat, y: T.roadY(s, lat) + y, z: A.z + A.tx * lat, yaw: Math.atan2(A.tx, A.tz) }; };
  const ROCK = [0x8a8278, 0x7a7268, 0x968e82, 0x6e665c];
  for (const [s, side, sz] of [[96, 1, 0.7], [168, -1, 0.9], [226, 1, 0.6], [286, -1, 0.8], [334, 1, 0.7], [398, -1, 0.9], [444, 1, 0.6], [505, -1, 0.75]]) {
    const A = T.at(s), p = onRoad(s, side * (A.w / 2 - 0.9));
    rock(sim, p.x, p.y + sz * 0.5, p.z, sz, sz * 0.75, sz * 0.9, r() * 3, (r() - 0.5) * 0.4, ROCK[Math.floor(r() * 4)]);
  }
  for (const [s, lat] of [[132, -1.4], [133.5, -0.6], [252, 1.6], [318, -0.8], [319, 0.4], [362, 2], [430, -1.8], [470, 0.6], [471.5, 1.3]]) {
    const p = onRoad(s, lat); sim.addBody({ kind: 'tonneau', pos: { x: p.x, y: p.y + 0.42, z: p.z }, mass: 28, friction: 0.6, restitution: 0.2, cols: [{ shape: 'cyl', size: [0.42, 0.3], color: 0x7a5030 }, { shape: 'cyl', size: [0.03, 0.31], off: [0, 0.25, 0], color: 0x3a3a40, vis: true }, { shape: 'cyl', size: [0.03, 0.31], off: [0, -0.25, 0], color: 0x3a3a40, vis: true }] });
  }
  for (const [s, lat] of [[190, 1.2], [214, -2], [390, 0.9], [492, -1.1]]) {
    const p = onRoad(s, lat); for (let k = 0; k < 2; k++) sim.addBody({ kind: 'caisse', rotY: p.yaw + r() * 0.5, pos: { x: p.x, y: p.y + 0.3 + k * 0.58, z: p.z }, mass: 14, friction: 0.7, cols: [{ shape: 'box', size: [0.3, 0.28, 0.3], color: 0xa07840 }] });
  }
  sim.mineObstacles = true;
  // bords : poteaux de bois et rochers sur les talus, sapins plus loin, entrée de mine au départ, arrivée
  for (let s = 4; s < T.L - 2; s += 9) for (const sd of [-1, 1]) { const A = T.at(s), p = onRoad(s, sd * (A.w / 2 + 0.25));
    if (r() < 0.75) D.push(box(p.x, p.y + 0.45 + 0.15, p.z, 0.06, 0.45, 0.06, 0x5a3a20)); }
  for (let s = 0; s < T.L; s += 6) for (const sd of [-1, 1]) { if (r() < 0.45) continue; const A = T.at(s), u = 3 + r() * 9, lat = sd * (A.w / 2 + u);
    const rad = Math.abs(A.k) > 1e-4 ? 1 / Math.abs(A.k) : 999; if (Math.sign(lat) === (A.k > 0 ? 1 : -1) && Math.abs(lat) > rad * 0.8) continue;
    const x = A.x - A.tz * lat, z = A.z + A.tx * lat, y = T.roadY(s, sd * A.w / 2) + bankY(u);
    if (r() < 0.55) { const h = 2.2 + r() * 2.5; D.push({ kind: 'pine', pos: [x, y - 0.1, z], h: h * 1.3, color: [0x2e4a2a, 0x3a5a30, 0x28402a][Math.floor(r() * 3)], seed: Math.round(s * 7 + sd) }); }
    else D.push({ kind: 'rock', pos: [x, y + 0.2, z], size: [0.5 + r() * 0.6, 0.4 + r() * 0.4, 0.5 + r() * 0.5], color: ROCK[Math.floor(r() * 4)], yaw: r() * 3, seed: Math.round(s * 7 + sd) }); }
  { const A = T.at(2), p = onRoad(2, 0), yaw = Math.atan2(A.tx, A.tz), hw = A.w / 2 + 0.6;
    for (const sd of [-1, 1]) { const q = onRoad(2, sd * hw); D.push(box(q.x, q.y + 2, q.z, 0.18, 2, 0.18, 0x4a3020)); }
    D.push(box(p.x, p.y + 4.1, p.z, hw + 0.3, 0.2, 0.22, 0x4a3020, { rot: [0, yaw, 0] }));
    D.push({ kind: 'sign', pos: [p.x, p.y + 4.75, p.z], rot: [0, yaw + Math.PI, 0], size: [3.4, 0.8], text: 'MINE DE LA MALÈNE', sub: 'départ', bg: '#3a2010', fg: '#f0c860' }); }
  { const s = T.finishS, A = T.at(s), p = onRoad(s, 0), yaw = Math.atan2(A.tx, A.tz), hw = A.w / 2 + 0.5;
    for (const sd of [-1, 1]) { const q = onRoad(s, sd * hw); D.push(box(q.x, q.y + 1.9, q.z, 0.09, 1.9, 0.09, 0x4a3020)); }
    D.push({ kind: 'sign', pos: [p.x, p.y + 3.4, p.z], rot: [0, yaw + Math.PI, 0], size: [Math.min(5, hw * 2), 0.9], text: 'ARRIVÉE', bg: '#3a2010', fg: '#f0c860' });
    for (let k = -4; k <= 4; k++) { const q = onRoad(s, k * A.w / 9); D.push(box(q.x, q.y + 0.012, q.z, 0.2, 0.012, 0.05, (k & 1) ? 0x202020 : 0xf0f0e0, { rot: [0, yaw, 0] })); } }
  // bottes de paille au bout de la piste (après l'arrivée) : on s'arrête dedans
  { const s = T.L - 2, A = T.at(s); for (let k = -3; k <= 3; k++) { const p = onRoad(s, k * A.w / 7); sim.addBody({ fixed: true, kind: 'paille', rotY: Math.atan2(A.tx, A.tz), pos: { x: p.x, y: p.y + 0.5, z: p.z }, friction: 0.9, restitution: 0, cols: [{ shape: 'box', size: [A.w / 14, 0.5, 0.5], color: 0xd8b450 }] }); } }
  // montagnes au loin
  for (const [k, [x, z, w, h, c]] of [[-120, 120, 90, 70, 0x7a8a9a], [120, 60, 80, 60, 0x84909c], [-80, 360, 100, 55, 0x7a8696], [140, 330, 90, 65, 0x808c9a], [0, -90, 140, 70, 0x76828e], [40, 520, 130, 40, 0x8a96a0], [-150, 230, 90, 60, 0x7e8a98], [160, 180, 80, 55, 0x86929e]].entries()) D.push({ kind: 'mountain', pos: [x, -8, z], size: [w * 0.55, h + 6], color: c, snow: h > 50, seed: 500 + k });
  mineProps(sim, T, onRoad);
  sim.bounds = { x0: -200, x1: 200, z0: -200, z1: 700, y0: -30, y1: 200 };
  sim.outdoor = { sky: 0x9cc0dc, ground: 0x6a7a4a, fog: [70, 230] };
}

// ========================================================================================================
// JOUTE À LA PIOCHE : la grande rue de la ville, large et dégagée, une zone de départ à chaque bout (le long de X)
// ========================================================================================================
export const JOUTE = { half: 42, width: 11, startX: 34, lice: 26, liceH: 1.15, lane: 0.75 };   // lice : barrière centrale (demi-longueur, hauteur) ; lane : écart de chaque couloir à la lice
function jouteFair(sim, J) {
  const D = sim.decor, r = rng0(941), W = J.width;
  // guirlandes de fanions en travers de la rue, d'un fronton à l'autre
  for (let x = -J.half + 6; x < J.half - 4; x += 7) D.push({ kind: 'bunting', ends: [[x, 5.6, -W - 0.6], [x + 2.5, 5.6, W + 0.6]], sag: 1.1, seed: x | 0 });
  // les deux zones de départ : sol de sciure, poteaux à oriflammes (rouge d'un côté, bleu de l'autre), tonneaux, bottes de paille
  for (const sd of [-1, 1]) { const x = sd * J.startX, col = sd < 0 ? 0xb83028 : 0x2a5a9a;
    D.push({ shape: 'box', size: [3.2, 0.008, 4.2], pos: [x, 0.008, 0], color: sd < 0 ? 0xc8a070 : 0xc0a078 });
    for (const z of [-4.6, 4.6]) D.push({ kind: 'flagpole', pos: [x, 0, z], h: 6, color: col, seed: z > 0 ? 1 : 2, yaw: sd < 0 ? 0 : Math.PI });
    D.push({ kind: 'bunting', ends: [[x, 5.3, -4.6], [x, 5.3, 4.6]], sag: 0.6, colors: [col, 0xe8c040, 0xe8e0d0] });
    for (const [dz, k] of [[-7.5, 0], [7.5, 1]]) { D.push({ kind: 'hay', pos: [x + sd * 1.5, 0, dz], yaw: 0.2 * k }, { kind: 'barrel', pos: [x - sd * 1.2, 0, dz * 1.1], seed: k }); }
    // tribunes au bout de la rue, face à la lice
    D.push({ kind: 'stand', pos: [sd * (J.half + 5), 0, 0], yaw: sd < 0 ? Math.PI / 2 : -Math.PI / 2, len: 16, rows: 5, roof: col });
  }
  // stands et tentes de foire entre les maisons, tonneaux, caisses, poteaux d'attache, bancs
  for (const [x, sd, c] of [[-26, 1, 0xc03028], [-6, -1, 0x2a6a3a], [14, 1, 0x2a5a9a], [-18, -1, 0xd08a20], [26, -1, 0x8a2a5a]]) D.push({ kind: 'tent', pos: [x, 0, sd * (W - 0.8)], yaw: sd > 0 ? Math.PI : 0, size: [2.8, 2.2], color: c, seed: x | 0 });
  for (let i = 0; i < 24; i++) { const x = -J.half + 4 + r() * (2 * J.half - 8), sd = r() < 0.5 ? -1 : 1, z = sd * (W - 0.2 - r() * 0.8), k = r();
    if (k < 0.3) D.push({ kind: 'barrel', pos: [x, 0, z], seed: i }); else if (k < 0.5) D.push({ kind: 'crate', pos: [x, 0, z], yaw: r() * 3 }); else if (k < 0.65) D.push({ kind: 'hay', pos: [x, 0, z], yaw: r() * 3 });
    else if (k < 0.8) D.push({ kind: 'bench', pos: [x, 0, z], yaw: sd > 0 ? Math.PI : 0 }); else if (k < 0.9) D.push({ kind: 'lamppost', pos: [x, 0, z], yaw: sd > 0 ? -Math.PI / 2 : Math.PI / 2 }); else D.push({ kind: 'hitch', pos: [x, 0, z], len: 2.2 }); }
  // dehors : château d'eau, éolienne, cactus et collines
  D.push({ kind: 'watertower', pos: [-12, 0, -26], h: 7 }, { kind: 'windmill', pos: [22, 0, 28], h: 8, yaw: 1.2 });
  for (let i = 0; i < 70; i++) { const x = -70 + r() * 140, z = (r() < 0.5 ? -1 : 1) * (22 + r() * 30), k = r(), yaw = r() * 6;
    if (k < 0.35) D.push({ kind: 'cactus', pos: [x, 0, z], h: 1.8 + r() * 2.4, seed: i, yaw }); else if (k < 0.7) D.push({ kind: 'shrub', pos: [x, 0, z], size: 0.4 + r() * 0.3, seed: i, yaw }); else if (k < 0.85) D.push({ kind: 'deadtree', pos: [x, 0, z], h: 2.5 + r() * 2, seed: i, yaw }); else D.push({ kind: 'rocks', pos: [x, 0, z], size: 0.6, n: 4, color: 0xa87a5a, seed: i, yaw }); }
  for (const [k, [x, z, w, h, c]] of [[0, -75, 70, 18, 0xa8705a], [-80, 20, 40, 16, 0x9a6a56], [80, -20, 40, 15, 0xa87460], [10, 80, 70, 20, 0x9e6a58]].entries()) D.push({ kind: 'mesa', pos: [x, -0.5, z], size: [w, h, w / 2.2], color: c, seed: 600 + k });
}
// Attrape-moi au lasso : la rue de la joute sans lice, avec l'enclos de validation au centre (visuel : on y entre au galop)
export const CORRAL = { x: 0, z: 0, r: 3.4 };
// Attrape-moi au lasso : un grand enclos à bétail en plein désert (clôture de piquets et de lisses, vraie collision),
// l'enclos de validation marqué au sol au centre ; dehors : rochers, saguaros, figuiers, buissons, arbres morts, ranch, éolienne, mesas.
export const RANCH = { hx: 38, hz: 24 };
export const FENCE_BIT = 1 << 13;   // clôtures « à sauter » (8 joueurs au plus dans le ranch : bits 2..9 pris, le 13 est libre)
function buildRodeo(sim) {
  const D = sim.decor, r = rng0(4242), { hx, hz } = RANCH;
  sim.bounds = { x0: -110, x1: 110, z0: -90, z1: 90, y0: -3, y1: 40 };
  sim.addStatic(110, 1, 90, 0, -1, 0, 'floor');
  // sol : terre battue du parc (une seule dalle, bien au-dessus du sol pour éviter le scintillement)
  D.push({ shape: 'box', size: [hx * 2, 0.04, hz * 2], pos: [0, 0.0, 0], color: 0xd2b080 });
  // la clôture : piquets et deux lisses (décor) + un mur invisible de 1,25 m (collision : chevaux et cordes s'y arrêtent)
  const post = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / 7);
    for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; D.push({ kind: 'fence', ends: [[ax + (bx - ax) * t0, 0, az + (bz - az) * t0], [ax + (bx - ax) * t1, 0, az + (bz - az) * t1]], h: 1.3, seed: 300 + i + ((ax * 7 + az) | 0) }); }
    const cx = (ax + bx) / 2, cz = (az + bz) / 2, alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const f = sim.addBody({ fixed: true, kind: 'clôture', pos: { x: cx, y: 0.62, z: cz }, friction: 0.5, cols: [{ shape: 'box', size: alongX ? [L / 2, 0.62, 0.07] : [0.07, 0.62, L / 2], color: 0x6a4a30, look: 'skip' }] });
    // (bit à part : un cheval qui saute la franchit jambes repliées, dans les deux sens — voir setJumpPass dans horse.js)
    for (const c of f.colliders) c.setCollisionGroups(groups(FENCE_BIT, 0xffff));
  };
  sim.horsePassBit = FENCE_BIT; sim.fences = { hx, hz };
  post(-hx, -hz, hx, -hz); post(-hx, hz, hx, hz); post(-hx, -hz, -hx, hz); post(hx, -hz, hx, hz);
  // l'enclos de validation : un simple marquage au sol (rien qui gêne la course)
  sim.decor.push({ kind: 'corral', pos: [CORRAL.x, 0, CORRAL.z], r: CORRAL.r },
    { kind: 'sign', text: 'ENCLOS', sub: 'Ramène tes prises ici', size: [4.4, 1.5], pos: [CORRAL.x, 0.1, CORRAL.z], rot: [-Math.PI / 2, 0, Math.PI / 2], bg: '#d8b878', fg: '#7a3018' });
  // le long de la clôture, côté dehors : abreuvoirs, bottes de paille, tonneaux, sacs, une charrette, le panneau du ranch
  for (let i = 0; i < 14; i++) { const sd = i % 2 ? 1 : -1, x = -hx + 4 + r() * (2 * hx - 8), z = sd * (hz + 1.2 + r() * 0.8), k = r();
    if (k < 0.3) D.push({ kind: 'trough', pos: [x, 0, z], len: 2.2, yaw: 0 }); else if (k < 0.6) D.push({ kind: 'hay', pos: [x, 0, z], yaw: r() * 3 }); else if (k < 0.8) D.push({ kind: 'barrel', pos: [x, 0, z], seed: i }); else D.push({ kind: 'sack', pos: [x, 0, z], yaw: r() * 3 }); }
  D.push({ kind: 'wagon', pos: [hx + 5, 0, -hz + 6], yaw: 1.2 }, { kind: 'sign', text: 'RANCH DU LASSO', sub: 'Bétail · Chevaux', size: [3.4, 1.0], pos: [-hx - 0.4, 2.2, 0], rot: [0, Math.PI / 2, 0], bg: '#5a3a22', fg: '#f0d8a8' },
    { shape: 'box', size: [0.14, 2.9, 0.14], pos: [-hx - 0.4, 1.45, -1.8], color: 0x5a4030 }, { shape: 'box', size: [0.14, 2.9, 0.14], pos: [-hx - 0.4, 1.45, 1.8], color: 0x5a4030 });
  // le ranch : maison, grange (cabanes), château d'eau, éolienne
  D.push({ kind: 'house', x0: -hx - 22, x1: -hx - 12, z0: -hz - 15, z1: -hz - 8, h: 4.4, front: 1, color: 0x8a6a4a, seed: 11 }, { kind: 'shack', pos: [hx + 14, 0, hz + 9], yaw: -0.6, seed: 4 },
    { kind: 'watertower', pos: [-hx - 8, 0, hz + 10], h: 7 }, { kind: 'windmill', pos: [hx + 10, 0, -hz - 12], h: 9, yaw: 2.1 });
  // désert tout autour : rochers (amas et blocs), saguaros, figuiers de Barbarie, buissons, herbe sèche, arbres morts, crânes, virevoltants
  const outside = (m) => { for (let k = 0; k < 40; k++) { const x = (r() - 0.5) * 200, z = (r() - 0.5) * 170; if (Math.abs(x) > hx + m || Math.abs(z) > hz + m) return [x, z]; } return [hx + 30, hz + 30]; };
  for (let i = 0; i < 46; i++) { const [x, z] = outside(4), yaw = r() * 6, k = r();
    if (k < 0.55) D.push({ kind: 'rocks', pos: [x, 0, z], size: 0.6 + r() * 1.6, n: 3 + Math.floor(r() * 4), color: [0xa86a48, 0x9a7a62, 0xb88058][i % 3], seed: 700 + i, yaw });
    else D.push({ kind: 'rock', pos: [x, -0.1, z], size: [0.8 + r() * 1.8, 0.6 + r() * 1.4, 0.8 + r() * 1.6], color: [0xa86a48, 0x9a7a62, 0x8a6650][i % 3], seed: 760 + i, yaw }); }
  for (let i = 0; i < 70; i++) { const [x, z] = outside(2.5), yaw = r() * 6, k = r();
    if (k < 0.3) D.push({ kind: 'cactus', pos: [x, 0, z], h: 2 + r() * 2.8, seed: i, yaw });
    else if (k < 0.45) D.push({ kind: 'prickly', pos: [x, 0, z], s0: 0.35 + r() * 0.25, seed: i, yaw });
    else if (k < 0.7) D.push({ kind: 'shrub', pos: [x, 0, z], size: 0.35 + r() * 0.35, seed: i, yaw });
    else if (k < 0.85) D.push({ kind: 'grass', pos: [x, 0, z], size: 0.3 + r() * 0.25, seed: i, yaw });
    else if (k < 0.93) D.push({ kind: 'deadtree', pos: [x, 0, z], h: 2.4 + r() * 1.8, seed: i, yaw });
    else if (k < 0.97) D.push({ kind: 'skull', pos: [x, 0.02, z], seed: i, yaw });
    else D.push({ kind: 'tumbleweed', pos: [x, 0.3, z], seed: i, yaw }); }
  // quelques touffes d'herbe sèche dans le parc (au ras du sol : on passe dessus)
  for (let i = 0; i < 18; i++) D.push({ kind: 'grass', pos: [(r() - 0.5) * hx * 1.8, 0.02, (r() - 0.5) * hz * 1.8], size: 0.2 + r() * 0.15, seed: 900 + i, yaw: r() * 6 });
  // l'horizon : mesas et buttes
  for (const [k, [x, z, w, h, c]] of [[-20, -85, 60, 18, 0xa8705a], [-95, 15, 40, 16, 0x9a6a56], [95, -25, 44, 15, 0xa87460], [25, 88, 70, 20, 0x9e6a58], [80, 70, 30, 12, 0xb07a5e]].entries()) D.push({ kind: 'mesa', pos: [x, -0.5, z], size: [w, h, w / 2.2], color: c, seed: 650 + k });
}
function buildJoute(sim, withLice = true) {
  const J = JOUTE, D = sim.decor, r = rng0(23); houseSeed = 0;
  sim.bounds = { x0: -80, x1: 80, z0: -60, z1: 60, y0: -3, y1: 40 };
  sim.addStatic(70, 1, 50, 0, -1, 0, 'floor');
  for (let x = -J.half; x < J.half - 4; x += 9 + r() * 2) for (const sd of [-1, 1]) {
    const w = 6 + r() * 2.5, z0 = sd > 0 ? J.width + 1 : -J.width - 8, h = 3.8 + r() * 2.6;
    building(sim, x, x + w, z0, z0 + 7, h, [0x7a5a3a, 0x8a6a4a, 0x9a6a44, 0x6e4a32][Math.floor(r() * 4)], r, false);
  }
  // la lice : barrière de bois au milieu de la rue ; chaque cavalier galope de son côté, on se frappe par-dessus
  // la lice : barrière de bois au milieu de la rue ; chaque cavalier galope de son côté, on se frappe par-dessus.
  // Physiquement, elle est prolongée (invisible, sous une palissade basse de décor) jusqu'aux zones de départ : on ne peut plus passer
  // dans le couloir de l'adversaire en contournant son bout. UN SEUL collisionneur sur toute la longueur : deux boîtes bout à bout
  // laissent une jointure où un cheval qui frotte la lice accroche et part en crash.
  if (withLice) sim.addBody({ fixed: true, kind: 'lice', pos: { x: 0, y: J.liceH / 2, z: 0 }, friction: 0.6, cols: [{ shape: 'box', size: [J.half + 2, J.liceH / 2, 0.06], color: 0x8a5a30, look: 'skip' }] });
  if (withLice) { D.push({ kind: 'lice', len: J.lice * 2, h: J.liceH });
    for (const sd of [-1, 1]) D.push({ kind: 'fence', ends: [[sd * J.lice, 0, 0], [sd * (J.half + 2), 0, 0]], h: 1.0, seed: 410 + sd }); }
  jouteFair(sim, J);
  sim.outdoor = { sky: 0xe8c08a, ground: 0xc8955a, fog: [60, 170] };
}
export const ARENAS = { bowling: buildBowling, town: buildTown, mine: buildMine, joute: buildJoute, rodeo: buildRodeo, canyon: buildCanyonRun, desert: buildDesert,
  // Train fou : la même carte du désert, purement visuelle (la simulation se fait dans le repère du train)
  train: (sim) => { sim.noTerrainPhysics = true; buildDesert(sim); } };
