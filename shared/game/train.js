// TRAIN FOU — la course vers la locomotive.
// Tout le monde part du dernier wagon d'un train lancé à pleine vitesse dans le canyon (carte « Desert Map » de Blender,
// voie « Tracé locomotive ») ; le premier qui atteint la cabine de la locomotive gagne aussitôt. Les wagons se détachent
// un à un par l'arrière ; les tunnels bas balaient le toit ; on se bat, on pousse, on se fait éjecter.
//
// Physique : la simulation se fait dans le REPÈRE DU TRAIN. Le train est immobile (wagons = corps cinématiques, avant en +Z,
// rails à y = 0, l'avant de la locomotive à z = 0) ; c'est le monde qui défile : les tunnels sont des corps cinématiques qui
// arrivent par l'avant à la vitesse du train, un wagon détaché recule de plus en plus vite. La courbure de la voie se sent
// par une force d'inertie latérale (v²·κ, atténuée), et les joints de rail par de petites secousses des planchers.
// Affichage : chaque objet est replacé sur la vraie voie du désert (trainFrame / mapPoint) — l'abscisse curviligne d'un
// point du train vaut S + z, où S est la position de l'avant de la locomotive sur la voie. Le terrain est purement visuel.
import { CFG, GROUP, groups } from '../sim/config.js';
import * as M from '../sim/math.js';
import { RAIL } from '../sim/desertmap.js';

export const TRAIN = {
  v: 11,               // vitesse du train (m/s, ≈ 40 km/h)
  sFront0: 390,        // position de départ de l'avant de la locomotive sur la voie (m)
  gap: 0.6,            // jeu entre deux wagons (attelage)
  deck: 1.25,          // hauteur du plancher au-dessus des rails
  roof: 3.95,          // dessus des toits
  hw: 1.45,            // demi-largeur des caisses
  firstCut: 13,        // premier détachement (s)
  cutDt0: 8, cutDt1: 5.5,   // intervalle entre deux détachements : du premier au dernier
  cutAcc: 1.5,         // un wagon détaché ralentit de 1.5 m/s² (dans le repère du train : il recule de plus en plus vite)
  warn: 3,             // grincements d'avertissement avant le détachement (s)
  duration: 128,       // au-delà, la voie s'achève : le plus avancé gagne
  latK: 0.35, latMax: 2.0,   // force d'inertie dans les courbes : part de v²κ, plafond (m/s²)
  sway: 0.35,          // roulis du train (m/s², oscillation lente)
  shake: 0.006,        // secousses des joints de rail (m)
  lowCeil: 4.75, highCeil: 7.4,   // plafond des tunnels bas / hauts (au-dessus des rails)
  outY: 0.3,           // tronc sous ce niveau (sous les planchers) : tombé du train
  behind: 1.2,         // en arrière du dernier wagon attaché depuis plus de 1.2 s : emporté
};

export const TRAIN_MODE = { id: 'train', name: 'Train fou', duration: TRAIN.duration, card: 'Remonte le train jusqu’à la locomotive', len: '~2 min',
  goal: 'Remonte le train lancé à pleine vitesse jusqu’à la cabine de la locomotive : le premier arrivé gagne.',
  brief: ['Tout le monde part du dernier wagon. Les wagons se détachent un à un par l’arrière : ne reste pas dessus !',
    'Passe par l’intérieur (portes, banquettes, tables) ou par les toits (plus direct, mais gare aux tunnels bas qui balaient tout).',
    'Espace devant un rebord : on s’y agrippe et on se hisse (toits, caisses, citerne, tender).',
    'Coups de poing, poussées, saisies : envoie tes rivaux par-dessus bord.'],
  keys: { pc: 'ZQSD bouger · Maj courir · Espace sauter / se hisser · Clic frapper · Clic droit saisir · F pied', touch: 'Joystick · Courir · Saut (devant un rebord : se hisser) · Frapper · Saisir' },
  rules: ['Le premier dans la cabine de la locomotive gagne, tout de suite.', 'Tombé du train, resté sur un wagon détaché ou assommé : éliminé (on regarde la suite).', 'Au bout de la voie, le plus avancé gagne.'] };

// ---------- couleurs ----------
const COL = { wood: 0x8a3a24, wood2: 0x6e2c1c, dark: 0x3a2418, floor: 0x6b4a2e, roof: 0x4a3c34, metal: 0x2e2e32, iron: 0x45454a, brass: 0xb8923e,
  seat: 0x7a3420, green: 0x2f5a3a, cream: 0xd8c8a0, crate: 0xa07840, crate2: 0x8a6430, black: 0x1c1c1e, red: 0x9a2a1a, coal: 0x18181a, ore: 0x7a4a32, hay: 0xc8a050, tank: 0x3a3a40, glass: 0x1a1e26, lamp: 0xfff0c8 };
const B = (x, y, z, hx, hy, hz, color, more) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color, ...more });
const V = (x, y, z, hx, hy, hz, color, more) => ({ shape: 'box', size: [hx, hy, hz], off: [x, y, z], color, vis: true, ...more });
const CY = (x, y, z, hh, r, color, more) => ({ shape: 'cyl', size: [hh, r], off: [x, y, z], color, ...more });
const D = TRAIN.deck, HW = TRAIN.hw, RF = TRAIN.roof, P = 0.6, O = 0.3;

// ---------- les wagons (repère local : centre en z = 0, rails à y = 0, avant en +Z) ----------
// chaque constructeur renvoie { cols, path } : path = points de passage au niveau du plancher (IA), de l'arrière vers l'avant
function chassis(L, cols, { plate = true } = {}) {
  cols.push(B(0, D - 0.12, 0, HW, 0.12, L / 2, COL.floor));
  cols.push(V(0, 0.78, 0, 1.05, 0.22, L / 2 - 0.5, COL.metal));
  for (const zb of [-(L / 2 - 1.9), L / 2 - 1.9]) {
    cols.push(V(0, 0.55, zb, 0.95, 0.16, 1.05, COL.iron));
    for (const dz of [-0.75, 0.75]) for (const sx of [-0.78, 0.78]) cols.push({ shape: 'cyl', size: [0.06, 0.45], off: [sx, 0.45, zb + dz], rotZ: Math.PI / 2, color: COL.metal, vis: true });
  }
  for (const sz of [-1, 1]) cols.push(V(0, 0.95, sz * (L / 2 + 0.12), 0.12, 0.09, 0.14, COL.iron));
  // passerelle d'intercirculation (portée par l'avant du wagon, jusqu'au wagon suivant : elle part avec lui s'il se détache)
  if (plate) cols.push(B(0, D - 0.03, L / 2 + TRAIN.gap / 2 + 0.02, 0.62, 0.03, TRAIN.gap / 2 + 0.08, COL.iron));
}
// caisse fermée : parois (avec ou sans fenêtres), cloisons d'extrémité avec porte, toit qui déborde un peu, plates-formes
function body(L, cols, { windows = true, color = COL.wood, sideDoor = false, slats = false, roofExtra = null } = {}) {
  const zA = -L / 2 + P, zB = L / 2 - P, bl = zB - zA;
  for (const sx of [-1, 1]) {
    const x = sx * (HW - 0.05);
    if (slats) { for (let k = 0; k < 4; k++) cols.push(B(x, D + 0.2 + k * 0.62, 0, 0.05, 0.13, bl / 2, color)); for (let z = zA; z <= zB + 0.01; z += bl / 5) cols.push(V(x, D + 1.27, z, 0.06, 1.27, 0.06, COL.dark)); }
    else if (sideDoor) { const half = (bl - 2.0) / 2; for (const sz of [-1, 1]) cols.push(B(x, D + 1.27, sz * (1.0 + half / 2), 0.05, 1.27, half / 2, color)); cols.push(B(x, D + 2.4, 0, 0.05, 0.15, 1.0, color)); cols.push(V(x + sx * 0.06, D + 1.2, 1.9, 0.02, 1.2, 0.9, COL.wood2)); }
    else if (windows) {
      cols.push(B(x, D + 0.5, 0, 0.05, 0.5, bl / 2, color));
      cols.push(B(x, D + 2.28, 0, 0.05, 0.27, bl / 2, color));
      const n = Math.floor(bl / 1.6), p0 = -n * 1.6 / 2;
      for (let k = 0; k <= n; k++) { const z = M.clamp(p0 + k * 1.6, zA + 0.2, zB - 0.2); cols.push(B(x, D + 1.5, z, 0.05, 0.5, k === 0 || k === n ? 0.25 : 0.35, color)); }
      cols.push(V(x + sx * 0.055, D + 1.02, 0, 0.012, 0.03, bl / 2, COL.cream));
    } else cols.push(B(x, D + 1.27, 0, 0.05, 1.27, bl / 2, color));
  }
  // cloisons d'extrémité : porte centrale (1 m × 2.1 m)
  for (const ze of [zA, zB]) {
    for (const sx of [-1, 1]) cols.push(B(sx * (0.5 + (HW - 0.5) / 2), D + 1.27, ze, (HW - 0.5) / 2, 1.27, 0.05, color));
    cols.push(B(0, D + 2.32, ze, 0.5, 0.22, 0.05, color));
    // échelle (décor) contre la cloison, côté gauche
    const zo = ze + (ze > 0 ? 0.07 : -0.07);
    for (const sx of [0.85, 1.25]) cols.push(V(sx, (D + RF) / 2, zo, 0.025, (RF - D) / 2, 0.025, COL.iron));
    for (let y = D + 0.35; y < RF - 0.1; y += 0.32) cols.push(V(1.05, y, zo, 0.2, 0.018, 0.018, COL.iron));
  }
  // toit (avec les bords « agrippables »)
  cols.push(B(0, RF - 0.08, 0, HW + 0.08, 0.08, bl / 2 + O, COL.roof, { ledge: 1 }));
  if (roofExtra) roofExtra(cols, zA, zB);
  // plates-formes : garde-corps latéraux et d'extrémité (le passage central reste libre)
  for (const sz of [-1, 1]) {
    const zm = sz * (L / 2 - P / 2);
    for (const sx of [-1, 1]) {
      cols.push(B(sx * (HW - 0.03), D + 0.5, zm, 0.03, 0.5, P / 2, COL.iron));
      cols.push(B(sx * (0.5 + (HW - 0.5) / 2), D + 0.95, sz * (L / 2 - 0.03), (HW - 0.5) / 2, 0.035, 0.03, COL.iron));
      cols.push(V(sx * 0.52, D + 0.5, sz * (L / 2 - 0.03), 0.025, 0.5, 0.025, COL.iron));
    }
  }
  // lanterne au-dessus de chaque porte
  for (const ze of [zA, zB]) cols.push(V(0, D + 2.48, ze + (ze > 0 ? 0.1 : -0.1), 0.08, 0.1, 0.06, COL.lamp));
  return { zA, zB };
}

const WAGONS = {
  // plate-forme d'observation (départ) : plancher, garde-corps, bancs, drapeau
  queue(L) { const cols = []; chassis(L, cols);
    for (const sx of [-1, 1]) cols.push(B(sx * (HW - 0.03), D + 0.58, 0, 0.03, 0.58, L / 2, COL.iron));
    for (const sx of [-1, 1]) cols.push(B(sx * 0.95, D + 0.5, -L / 2 + 0.03, 0.5, 0.5, 0.03, COL.iron), B(sx * (0.55 + (HW - 0.55) / 2), D + 0.5, L / 2 - 0.03, (HW - 0.55) / 2, 0.5, 0.03, COL.iron));
    cols.push(V(0, D + 0.97, -L / 2 + 0.03, 0.45, 0.03, 0.03, COL.iron));
    for (const sx of [-1, 1]) cols.push(B(sx * 1.05, D + 0.22, 1.2, 0.3, 0.22, 1.2, COL.seat));
    cols.push(V(-HW + 0.1, D + 2.2, -L / 2 + 0.3, 0.025, 1.1, 0.025, COL.dark), V(-HW + 0.1, D + 2.95, -L / 2 + 0.62, 0.012, 0.22, 0.3, COL.red));
    return { cols, path: [[0, -L / 2], [0, L / 2]] }; },
  voyageurs(L) { const cols = []; chassis(L, cols); const { zA, zB } = body(L, cols, { color: COL.green });
    for (let z = zA + 0.9; z < zB - 0.6; z += 1.6) for (const sx of [-1, 1]) { cols.push(B(sx * 1.0, D + 0.22, z, 0.42, 0.22, 0.24, COL.seat)); cols.push(B(sx * 1.0, D + 0.62, z - 0.22, 0.42, 0.4, 0.04, COL.seat)); cols.push(V(sx * 1.15, D + 1.95, z, 0.22, 0.02, 0.6, COL.brass)); }
    return { cols, path: [[0, -L / 2], [0, L / 2]] }; },
  salon(L) { const cols = []; chassis(L, cols); const { zA, zB } = body(L, cols, { color: COL.wood, roofExtra: (c, a, b) => c.push(B(0, RF + 0.13, 0, 0.62, 0.13, (b - a) / 2 - 0.7, COL.roof, { ledge: 1 })) });
    const path = [[0, -L / 2]]; let k = 0;
    for (let z = zA + 1.4; z < zB - 1.0; z += 2.3, k++) { const tx = k % 2 ? 0.55 : -0.55;
      cols.push(B(tx, D + 0.38, z, 0.06, 0.38, 0.06, COL.dark), B(tx, D + 0.78, z, 0.42, 0.03, 0.42, COL.cream));
      cols.push(B(tx * 1.75 > 0 ? 1.1 : -1.1, D + 0.3, z, 0.3, 0.3, 0.32, COL.red));
      path.push([-tx * 0.95, z]); }
    path.push([0, L / 2]);
    return { cols, path }; },
  restaurant(L) { const cols = []; chassis(L, cols); const { zA, zB } = body(L, cols, { color: COL.wood2, roofExtra: (c, a, b) => { c.push(B(0.7, RF + 0.4, a + 1.6, 0.18, 0.4, 0.18, COL.black, { ledge: 1 })); c.push(B(-0.6, RF + 0.18, 0.5, 0.35, 0.18, 0.5, COL.iron)); } });
    for (let z = zA + 1.2; z < zB - 1.0; z += 2.0) for (const sx of [-1, 1]) { cols.push(B(sx * 1.0, D + 0.4, z, 0.06, 0.4, 0.06, COL.dark), B(sx * 1.0, D + 0.78, z, 0.38, 0.03, 0.42, COL.cream)); cols.push(B(sx * 1.05, D + 0.22, z - 0.62, 0.36, 0.22, 0.16, COL.seat), B(sx * 1.05, D + 0.22, z + 0.62, 0.36, 0.22, 0.16, COL.seat)); }
    cols.push(B(0.95, D + 0.55, zA + 1.6 - 0.1 - 0.9, 0.35, 0.55, 0.3, COL.black));   // fourneau
    return { cols, path: [[0, -L / 2], [0, L / 2]] }; },
  fourgon(L) { const cols = []; chassis(L, cols); const { zA, zB } = body(L, cols, { windows: false, sideDoor: true, color: COL.wood2 });
    // caisses en chicane
    const cr = (x, z, s, h = s) => cols.push(B(x, D + h, z, s, h, s, COL.crate, { ledge: 1 }), V(x, D + h, z, s + 0.01, 0.04, s + 0.01, COL.crate2));
    cr(0.75, zA + 1.3, 0.55); cr(-0.8, zA + 2.6, 0.5); cr(-0.85, zA + 3.7, 0.45, 0.7); cr(0.8, zB - 2.2, 0.55); cr(0.85, zB - 1.1, 0.45);
    return { cols, path: [[0, -L / 2], [-0.35, zA + 1.3], [0.35, zA + 2.6], [0.35, zA + 3.7], [-0.3, zB - 2.2], [-0.3, zB - 1.1], [0, L / 2]] }; },
  betail(L) { const cols = []; chassis(L, cols); const { zA, zB } = body(L, cols, { slats: true, color: 0x9a6a3a });
    cols.push(B(0.85, D + 0.3, zA + 1.5, 0.45, 0.3, 0.7, COL.hay, { ledge: 1 }), B(-0.8, D + 0.3, zB - 2.0, 0.5, 0.3, 0.7, COL.hay, { ledge: 1 }), B(-0.8, D + 0.85, zB - 2.0, 0.45, 0.25, 0.6, COL.hay));
    return { cols, path: [[0, -L / 2], [-0.3, zA + 1.5], [0.3, zB - 2.0], [0, L / 2]] }; },
  plateforme(L, k) { const cols = []; chassis(L, cols);
    for (let z = -L / 2 + 0.6; z <= L / 2 - 0.5; z += 1.3) for (const sx of [-1, 1]) cols.push(B(sx * (HW - 0.04), D + 0.45, z, 0.04, 0.45, 0.04, COL.dark));
    for (const sx of [-1, 1]) cols.push(V(sx * (HW - 0.04), D + 0.86, 0, 0.02, 0.02, L / 2 - 0.4, COL.dark));
    const cr = (x, z, s, h = s, y0 = D) => cols.push(B(x, y0 + h, z, s, h, s, COL.crate, { ledge: 1 }), V(x, y0 + h, z, s + 0.01, 0.04, s + 0.01, COL.crate2));
    const path = [[0, -L / 2]];
    if (k % 2 === 0) { cr(0.65, -3.4, 0.6); cr(-0.7, -0.9, 0.55); cr(-0.7, -0.9, 0.4, 0.4, D + 1.1); cr(0.75, 2.2, 0.55); cols.push(B(-0.55, D + 0.3, 4.3, 0.75, 0.3, 1.0, COL.wood2, { ledge: 1 }));
      path.push([-0.5, -3.4], [0.55, -0.9], [-0.45, 2.2], [0.8, 4.3]); }
    else { // chariot bâché arrimé + tonneaux
      cols.push(B(-0.1, D + 0.65, -1.0, 0.7, 0.4, 1.6, 0x7a5a3a, { ledge: 1 }), V(-0.1, D + 1.55, -1.0, 0.66, 0.5, 1.5, COL.cream), V(0, D + 0.4, -2.4, 0.06, 0.4, 0.06, COL.dark));
      for (const z of [2.3, 3.4]) cols.push(CY(0.8, D + 0.45, z, 0.45, 0.33, 0x7a4a26));
      path.push([1.0, -2.6], [1.0, 0.6], [-0.35, 2.3], [-0.35, 3.6]); }
    path.push([0, L / 2]);
    return { cols, path }; },
  citerne(L) { const cols = []; chassis(L, cols); const len = L - 2.2;
    cols.push(CY(0, D + 1.0, 0, len / 2, 0.85, COL.tank, { rotX: Math.PI / 2 }));
    cols.push(B(0, D + 1.88, 0, 0.28, 0.03, len / 2, COL.iron, { ledge: 1 }));
    for (const sx of [-1, 1]) cols.push(B(sx * (HW - 0.03), D + 0.5, 0, 0.03, 0.5, len / 2, COL.iron));
    cols.push(CY(0, D + 2.2, 0.4, 0.22, 0.32, COL.tank));
    for (const sx of [-1, 1]) { cols.push(V(sx * 0.9, D + 1.0, 0, 0.02, 0.02, len / 2, COL.brass)); for (const sz of [-1, 1]) cols.push(V(sx * 0.72, D + 0.3, sz * len / 3, 0.06, 0.3, 0.06, COL.metal)); }
    return { cols, path: [[0, -L / 2], [1.12, -len / 2 + 0.1], [1.12, len / 2 - 0.1], [0, L / 2]] }; },
  tombereau(L) { const cols = []; chassis(L, cols); const zA = -L / 2 + 0.35, zB = L / 2 - 0.35;
    for (const sx of [-1, 1]) cols.push(B(sx * (HW - 0.05), D + 0.55, 0, 0.05, 0.55, (zB - zA) / 2, COL.ore, { ledge: 1 }));
    for (const ze of [zA, zB]) for (const sx of [-1, 1]) cols.push(B(sx * (0.48 + (HW - 0.48) / 2), D + 0.55, ze, (HW - 0.48) / 2, 0.55, 0.05, COL.ore, { ledge: 1 }));
    for (const sx of [-1, 1]) for (let z = zA + 1.2; z < zB - 0.8; z += 2.2) cols.push(B(sx * 0.85, D + 0.3, z, 0.42, 0.3, 0.9, 0x5a3a2a), V(sx * 0.8, D + 0.62, z, 0.3, 0.14, 0.7, 0x6a4030));
    return { cols, path: [[0, -L / 2], [0, L / 2]] }; },
  // tender : réserve d'eau à l'arrière (on l'escalade), tas de charbon à l'avant, passerelles latérales étroites
  tender(L) { const cols = []; chassis(L, cols);
    cols.push(B(0, D + 0.8, -L / 2 + 1.8, 0.88, 0.8, 1.2, COL.black, { ledge: 1 }));
    cols.push(B(0, D + 0.55, 1.35, 0.88, 0.55, 1.45, COL.black), B(0, D + 1.2, 1.2, 0.7, 0.2, 1.2, COL.coal, { ledge: 1 }), V(0, D + 1.45, 1.0, 0.55, 0.15, 0.9, COL.coal));
    for (const sx of [-1, 1]) cols.push(B(sx * (HW - 0.03), D + 0.45, 0, 0.03, 0.45, L / 2 - 0.3, COL.iron));
    return { cols, path: [[0, -L / 2], [1.16, -L / 2 + 0.45], [1.16, L / 2 - 0.4], [0, L / 2]] }; },
  // locomotive : cabine à l'arrière (ouverte vers le tender : c'est l'arrivée), chaudière, cheminée, chasse-buffles
  loco(L) { const cols = []; chassis(L, cols, { plate: false }); const zc0 = -L / 2, zc1 = -L / 2 + 3.4;
    for (const sx of [-1, 1]) { cols.push(B(sx * (HW - 0.05), D + 0.55, (zc0 + zc1) / 2, 0.05, 0.55, 1.7, COL.black)); cols.push(B(sx * (HW - 0.05), D + 2.35, (zc0 + zc1) / 2, 0.05, 0.3, 1.7, COL.black));
      cols.push(B(sx * (HW - 0.05), D + 1.5, zc1 - 0.25, 0.05, 0.45, 0.25, COL.black), B(sx * (HW - 0.05), D + 1.5, zc0 + 0.2, 0.05, 0.45, 0.2, COL.black)); cols.push(V(sx * (HW - 0.03), D + 0.9, (zc0 + zc1) / 2, 0.03, 0.08, 1.6, COL.red)); }
    cols.push(B(0, RF - 0.08, (zc0 + zc1) / 2, HW + 0.12, 0.08, 1.85, COL.black, { ledge: 1 }));
    cols.push(B(0, D + 1.3, zc1, HW - 0.1, 1.3, 0.08, COL.black));   // plaque de la chaudière (fond de la cabine)
    cols.push(V(0, D + 1.1, zc1 - 0.12, 0.3, 0.25, 0.04, COL.brass), V(-0.5, D + 1.7, zc1 - 0.12, 0.08, 0.08, 0.03, COL.lamp));
    const bl = L / 2 - 0.9 - zc1;
    cols.push(CY(0, D + 1.15, zc1 + bl / 2, bl / 2, 0.86, COL.black, { rotX: Math.PI / 2 }));
    cols.push(V(0, D + 1.15, zc1 + bl / 2, 0.88, 0.04, bl / 2 + 0.02, COL.brass));
    cols.push(CY(0, D + 2.45, L / 2 - 2.0, 0.45, 0.24, COL.black), CY(0, D + 2.95, L / 2 - 2.0, 0.08, 0.36, COL.black));   // cheminée (sommet sous le plafond des tunnels bas)
    cols.push(CY(0, D + 2.15, 0.6, 0.22, 0.3, COL.brass), CY(0, D + 2.1, -1.2, 0.18, 0.26, COL.brass));
    cols.push(V(0, D + 1.6, L / 2 - 0.85, 0.2, 0.2, 0.08, COL.lamp), V(0, 0.55, L / 2 + 0.25, 1.1, 0.35, 0.35, COL.red, { rotX: -0.6 }));
    for (const sx of [-1, 1]) for (const z of [-0.6, 1.4, 3.4]) cols.push({ shape: 'cyl', size: [0.08, 0.72], off: [sx * 0.95, 0.72, z], rotZ: Math.PI / 2, color: COL.red, vis: true });
    return { cols, path: [[0, -L / 2], [0, -L / 2 + 1.6]], cab: { z0: zc0 + 0.1, z1: zc1 - 0.1 } }; },
};
// composition, de l'arrière vers l'avant (12 wagons détachables, puis le tender et la locomotive)
const ORDER = ['queue', 'voyageurs', 'plateforme', 'fourgon', 'citerne', 'voyageurs', 'salon', 'betail', 'plateforme', 'tombereau', 'restaurant', 'voyageurs', 'tender', 'loco'];
const LEN = { queue: 9, voyageurs: 13, salon: 13, restaurant: 13, fourgon: 11, betail: 11, plateforme: 11, citerne: 10, tombereau: 10, tender: 7.5, loco: 13 };
export const TRAIN_NAMES = { queue: 'plate-forme de queue', voyageurs: 'voiture de voyageurs', salon: 'voiture-salon', restaurant: 'voiture-restaurant', fourgon: 'fourgon', betail: 'wagon à bestiaux', plateforme: 'wagon plat', citerne: 'wagon-citerne', tombereau: 'tombereau à minerai', tender: 'tender', loco: 'locomotive' };

// rebords agrippables (bords du dessus des boîtes marquées ledge) : segment, hauteur, direction « par-dessus »
function ledgesOf(cols) {
  const out = [];
  for (const c of cols) { if (!c.ledge || c.shape !== 'box') continue; const [hx, hy, hz] = c.size, [x, y, z] = c.off, top = y + hy;
    out.push({ a: [x - hx, z - hz], b: [x + hx, z - hz], y: top, n: [0, 1] }, { a: [x - hx, z + hz], b: [x + hx, z + hz], y: top, n: [0, -1] },
      { a: [x - hx, z - hz], b: [x - hx, z + hz], y: top, n: [1, 0] }, { a: [x + hx, z - hz], b: [x + hx, z + hz], y: top, n: [-1, 0] }); }
  return out;
}

// ---------- repère du train → voie du désert (affichage) ----------
// Chaque wagon est posé sur la corde de la voie entre ses deux extrémités (ses attelages tombent pile sur les rails) ;
// hors des wagons (entre deux wagons qui s'écartent, devant, derrière), chaque point est posé sur la voie à sa propre abscisse.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function chordFrame(S, za, zb, zc) {
  const A = RAIL.at(S + za), Bp = RAIL.at(S + zb), dx = Bp.x - A.x, dy = Bp.y - A.y, dz = Bp.z - A.z, h = Math.hypot(dx, dz) || 1;
  return { ox: (A.x + Bp.x) / 2, oy: (A.y + Bp.y) / 2, oz: (A.z + Bp.z) / 2, z0: zc, yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, h), k: Math.hypot(dx, dy, dz) / (zb - za) };
}
export function trainFrame(tr, S, z) {
  // (position du wagon lue sur son corps : en ligne, c'est l'instantané reçu, plus doux que le résumé de manche)
  if (tr) for (const w of tr.wagons) { if (w.gone || w.o?.removed) continue; const g = TRAIN.gap / 2 + 0.001, wz = w.o ? w.o.rb.translation().z : w.z;
    if (z >= wz - w.L / 2 - g && z <= wz + w.L / 2 + g) { if (!w._F || w._FS !== S || w._Fz !== wz) { w._F = chordFrame(S, wz - w.L / 2, wz + w.L / 2, wz); w._FS = S; w._Fz = wz; } return w._F; } }
  const a = RAIL.at(S + z); return { ox: a.x, oy: a.y, oz: a.z, z0: z, yaw: a.yaw, pitch: -Math.atan(M.clamp(RAIL.grade(S + z), -0.4, 0.4)), k: 1 };
}
export function mapPoint(F, p, out = {}) {
  const lx = p.x, ly = p.y, lz = (p.z - F.z0) * F.k, cp = Math.cos(F.pitch), sp = Math.sin(F.pitch), y1 = ly * cp - lz * sp, z1 = ly * sp + lz * cp, cy = Math.cos(F.yaw), sy = Math.sin(F.yaw);
  out.x = F.ox + lx * cy + z1 * sy; out.y = F.oy + y1; out.z = F.oz - lx * sy + z1 * cy; return out;
}
export function frameQuat(F) { const qy = { x: 0, y: Math.sin(F.yaw / 2), z: 0, w: Math.cos(F.yaw / 2) }, qx = { x: Math.sin(F.pitch / 2), y: 0, z: 0, w: Math.cos(F.pitch / 2) }; return M.qmul(qy, qx); }
const Sat = (tr, time) => TRAIN.sFront0 + TRAIN.v * (time - tr.t0);
const curv = (s) => wrap(RAIL.yaw(s + 2.5) - RAIL.yaw(s - 2.5)) / 5;

// ---------- création de la manche ----------
export function createTrain(sim, R, round, players, rng, Dif, addPlayer) {
  const tr = round.train = { t0: sim.time, S: TRAIN.sFront0, wagons: [], tunnels: [], cutIdx: 0, cutT: [], msg: '', winner: null, ranks: [], outOrder: [] };
  sim.trainMode = true; sim.camBlock = new Set();
  // composition : de l'avant (z = 0) vers l'arrière
  let z = 0; const list = [];
  for (let i = ORDER.length - 1; i >= 0; i--) { const type = ORDER[i], L = LEN[type], zc = z - L / 2; list.unshift({ type, L, z: zc }); z -= L + TRAIN.gap; }
  let kPlat = 0;
  list.forEach((w, i) => {
    const def = WAGONS[w.type](w.L, w.type === 'plateforme' ? kPlat++ : 0);
    const o = sim.addBody({ kinematic: true, kind: 'wagon', pos: { x: 0, y: 0, z: w.z }, mass: 20000, friction: 0.9, restitution: 0.02, cols: def.cols });
    o.noGrab = true; o.train = true; sim.camBlock.add(o.rb.handle);
    Object.assign(w, { i, o, path: def.path, cab: def.cab, ledges: ledgesOf(def.cols), z0: w.z, detached: false, vrel: 0, cutAt: null, gone: false, name: TRAIN_NAMES[w.type] });
    tr.wagons.push(w);
  });
  tr.loco = tr.wagons[tr.wagons.length - 1]; tr.nCut = tr.wagons.length - 2;
  // calendrier des détachements (de plus en plus rapprochés)
  let t = TRAIN.firstCut; for (let k = 0; k < tr.nCut; k++) { tr.cutT.push(t); t += M.lerp(TRAIN.cutDt0, TRAIN.cutDt1, k / Math.max(1, tr.nCut - 1)); }
  // bagages (vrais objets) dans les voitures
  for (const w of tr.wagons) if (w.type === 'voyageurs' || w.type === 'fourgon') for (let k = 0; k < 2; k++) {
    const lz = (rng() - 0.5) * (w.L - 4), o = sim.addBody({ kind: 'valise', pos: { x: (rng() < 0.5 ? -1 : 1) * 0.25, y: D + 0.25, z: w.z + lz }, rotY: rng() * 3, mass: 7, friction: 0.7, cols: [B(0, 0, 0, 0.32, 0.2, 0.12, rng() < 0.5 ? 0x6a4a2a : 0x3a4a5a), V(0, 0.22, 0, 0.08, 0.025, 0.02, COL.dark)] });
    o.trainLuggage = true; }
  // tunnels de la voie (Blender : le terrain passe au-dessus) : tranches de 6 m qui arrivent par l'avant à la vitesse du train
  // (le 1er et le 3e sont bas : on ne passe pas debout sur le toit ; le 2e est assez haut)
  let ti = 0;
  for (const sg of RAIL.segs) { if (sg.kind !== 'tunnel') continue; const low = ti !== 1, hC = low ? TRAIN.lowCeil : TRAIN.highCeil, T = { s0: sg.s0, s1: sg.s1, low, hC, slices: [], k: ti++ };
    const n = Math.max(1, Math.round((sg.s1 - sg.s0) / 6)), ln = (sg.s1 - sg.s0) / n;
    for (let j = 0; j < n; j++) { const sm = sg.s0 + (j + 0.5) * ln, hz = ln / 2 + 0.02;
      const cols = [B(0, hC + 0.8, 0, 2.7, 0.8, hz, 0x4a3a30), B(-2.45, (hC - 0.5) / 2, 0, 0.25, (hC + 0.5) / 2, hz, 0x5a4636), B(2.45, (hC - 0.5) / 2, 0, 0.25, (hC + 0.5) / 2, hz, 0x5a4636)];
      if (j === 0) cols.push(V(0, hC + 0.12, -hz + 0.12, 2.25, 0.12, 0.12, 0x2a1c12), V(-2.15, hC / 2, -hz + 0.12, 0.12, hC / 2, 0.12, 0x2a1c12), V(2.15, hC / 2, -hz + 0.12, 0.12, hC / 2, 0.12, 0x2a1c12));
      if (j % 2 === 0) cols.push(V(-2.18, hC - 0.6, 0, 0.04, 0.08, 0.06, COL.lamp));
      const o = sim.addBody({ kinematic: true, kind: 'tunnel', pos: { x: 0, y: 0, z: M.clamp(sm - TRAIN.sFront0, -640, 640) }, mass: 50000, friction: 0.35, restitution: 0.05, cols });
      o.noGrab = true; o.train = true; sim.camBlock.add(o.rb.handle); T.slices.push({ o, s: sm }); }
    tr.tunnels.push(T); }
  // sol sous le train (ballast, invisible) : on y tombe, puis on est emporté vers l'arrière ; réserve des éliminés loin dessous
  sim.addStatic(60, 0.5, 500, 0, -0.95, -150, 'floor');
  sim.addStatic(60, 1, 60, 0, -501, 0, 'floor');
  sim.bounds = { x0: -60, x1: 60, z0: -640, z1: 340, y0: -520, y1: 80 };
  sim.respawnAt = () => ({ x: 0, y: -498, z: 0 });
  // joueurs : sur la plate-forme de queue, 2 colonnes
  const q = tr.wagons[0];
  // (places tirées au sort : personne ne part toujours devant)
  const spot = players.map((_, i) => i); for (let i = spot.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [spot[i], spot[j]] = [spot[j], spot[i]]; }
  players.forEach((p, i) => { const k = spot[i], col = k % 2, row = Math.floor(k / 2), pos = { x: col ? -0.62 : 0.62, y: D + 0.02, z: q.z - q.L / 2 + 1.1 + row * 1.25 + (col ? 0.4 : 0) };
    const h = addPlayer(p, i, pos, 0); h.noFallDmg = true; h.trainK = 1; });
  for (const r of round.players) { Object.assign(r.stats, { prog: 0, wagon: 0, falls: 0, climbs: 0, punches: 0 }); r.out = false; r.won = false; r.behindT = 0; r.lowT = 0; }
  tr.zStart = q.z - q.L / 2; tr.zGoal = tr.loco.z - tr.loco.L / 2 + 1.6;
  sim.substepHooks.push((dt) => trainSubstep(round, sim, dt));
  sim.events.push({ type: 'trainStart', t: sim.time });
}

// ---------- à chaque sous-pas : défilement, détachements, secousses, inertie, escalade ----------
function trainSubstep(round, sim, dt) {
  const tr = round.train, S = Sat(tr, sim.time + dt), T = sim.time;
  for (const Tn of tr.tunnels) for (const sl of Tn.slices) { if (sl.o.removed) continue; const z = M.clamp(sl.s - S, -640, 640); sl.o.rb.setNextKinematicTranslation({ x: 0, y: 0, z }); }   // (en ligne, les positions tiennent dans ±655 m : les tunnels encore loin attendent au bord)
  for (const w of tr.wagons) { if (w.gone) continue;
    let x = 0, y = 0, roll = 0;
    if (w.detached) { w.vrel = Math.min(TRAIN.v, w.vrel + TRAIN.cutAcc * dt); w.z -= w.vrel * dt; const u = T - w.cutAt; roll = 0.05 * Math.sin(u * 13) * Math.exp(-u * 2.2); x = 0.12 * Math.sin(u * 9) * Math.exp(-u * 2.5); }
    else { const ph = w.i * 1.7; x = TRAIN.shake * Math.sin(T * 7.3 + ph) + TRAIN.shake * 0.6 * Math.sin(T * 17.1 + ph * 2); y = TRAIN.shake * 0.8 * Math.sin(T * 11.7 + ph * 3); roll = 0.004 * Math.sin(T * 1.9 + ph); }
    w.o.rb.setNextKinematicTranslation({ x, y, z: w.z }); w.o.rb.setNextKinematicRotation({ x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) });
    if (w.detached && w.z < -560 && !w.gone) { w.gone = true; sim.removeProp(w.o); } }
  // force d'inertie dans les courbes (+ roulis lent) pour ceux qui sont à bord ; les éliminés au sol sont emportés vers l'arrière
  const sway = TRAIN.sway * Math.sin(T * 0.9) + TRAIN.sway * 0.5 * Math.sin(T * 2.3 + 1);
  for (const r of round.players) { const h = r.h, tp = h.parts.trunk.rb.translation();
    if (r.parked) continue;
    if (r.out && tp.y < 0.9) { for (const p of h.list) { const v = p.rb.linvel(), py = p.rb.translation().y; if (py > 0.4) continue; const dv = (-TRAIN.v - v.z) * Math.min(1, 3.5 * dt); p.rb.applyImpulse({ x: -v.x * Math.min(1, 2 * dt) * p.mass, y: 0, z: dv * p.mass }, true); } continue; }
    const w = wagonAt(tr, tp.z); if (!w || w.detached) continue;
    const a = M.clamp(-TRAIN.v * TRAIN.v * curv(S + tp.z) * TRAIN.latK, -TRAIN.latMax, TRAIN.latMax) + sway;
    for (const p of h.list) p.rb.applyImpulse({ x: a * p.mass * dt, y: 0, z: 0 }, true); }
  for (const o of sim.props) if (o.trainLuggage && !o.removed) { const p = o.rb.translation(); const a = M.clamp(-TRAIN.v * TRAIN.v * curv(S + p.z) * TRAIN.latK, -TRAIN.latMax, TRAIN.latMax); o.rb.applyImpulse({ x: a * o.mass * dt, y: 0, z: 0 }, true); }
  for (const r of round.players) if (r.h._climb) climbStep(r.h, tr, sim, dt);
}
export function wagonAt(tr, z) { for (const w of tr.wagons) { if (w.gone) continue; const g = TRAIN.gap / 2 + 0.05; if (z >= w.z - w.L / 2 - g && z <= w.z + w.L / 2 + g) return w; } return null; }
// dernier wagon encore attaché (l'arrière du train)
const rearOf = (tr) => tr.wagons.find((w) => !w.detached && !w.gone);

// ---------- escalade : Espace devant un rebord → on s'agrippe (mains fermées sur le bord) et on se hisse ----------
export const CLIMB = { reach: 0.95, airReach: 1.15, minH: 0.55, maxH: 3.05, cost: 12 };
function ledgeNear(h, tr, sim) {
  const ch = h.parts.chest.rb.translation(), foot = Math.min(...h.legs.map((l) => l.foot.rb.translation().y)), air = h.state !== 'debout';
  let best = null;
  for (const w of tr.wagons) { if (w.gone || Math.abs(w.z - ch.z) > w.L / 2 + 3) continue;
    for (const L of w.ledges) { if (L.y - foot < CLIMB.minH || L.y - foot > CLIMB.maxH || L.y < ch.y - 0.75) continue;
      const ax = L.a[0], az = L.a[1] + w.z, bx = L.b[0], bz = L.b[1] + w.z, ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
      const um = Math.min(0.5, 0.3 / Math.sqrt(l2)), u = M.clamp(((ch.x - ax) * ex + (ch.z - az) * ez) / l2, um, 1 - um), qx = ax + ex * u, qz = az + ez * u, d = Math.hypot(qx - ch.x, qz - ch.z);
      if (d > (air ? CLIMB.airReach : CLIMB.reach)) continue;
      if ((qx - ch.x) * L.n[0] + (qz - ch.z) * L.n[1] < -0.12) continue;   // on est déjà au-dessus / de l'autre côté
      if (!best || d < best.d) best = { w, L, q: { x: qx, y: L.y, z: qz }, d, e: [ex / Math.sqrt(l2), ez / Math.sqrt(l2)] }; } }
  if (!best) return null;
  // place libre au-dessus du rebord (rien ne bouche l'arrivée) : rayon vers le bas, on doit retrouver le dessus du rebord
  const tx = best.q.x + best.L.n[0] * 0.45, tz = best.q.z + best.L.n[1] * 0.45;
  const ray = new sim.R.Ray({ x: tx, y: best.q.y + 1.9, z: tz }, { x: 0, y: -1, z: 0 }), hit = sim.world.castRay(ray, 2.3, true, undefined, groups(GROUP.STATIC, GROUP.STATIC));
  if (!hit || Math.abs(best.q.y + 1.9 - hit.timeOfImpact - best.q.y) > 0.25) return null;
  return best;
}
function startClimb(h, tr, sim, C) {
  const lz = C.q.z - C.w.z, yaw = Math.atan2(C.L.n[0], C.L.n[1]);
  h._climb = { w: C.w, lq: { x: C.q.x, y: C.q.y, z: lz }, n: C.L.n, e: C.e, t: 0, dur: 0.6 + 0.3 * Math.max(0.3, C.q.y + 1.05 - h.parts.trunk.rb.translation().y), s0: { ...h.parts.trunk.rb.translation() }, grips: true };
  h.energy = Math.max(0, h.energy - CLIMB.cost); h.input.hang = true;
  h.arms.forEach((arm, k) => { const sd = k ? -0.22 : 0.22, hp = arm.hand.rb.translation(); h.grabBar(arm, { x: C.q.x + C.e[0] * sd, y: C.q.y + 0.04, z: C.q.z + C.e[1] * sd }, sim.world, sim.R, hp); });
  if (h.hang) h.hang.yaw = yaw; h.heading = yaw;
  sim.events.push({ type: 'trainClimb', who: h.index, t: sim.time });
}
function climbStep(h, tr, sim, dt) {
  const C = h._climb, w = C.w; C.t += dt; const u = C.t / C.dur;
  if (h.ko || w.gone || u > 1.6 || (h.lastHitT && h.lastHitT > sim.time - 0.05 && C.t > 0.05)) { endClimb(h, false); return; }
  const q = { x: C.lq.x, y: C.lq.y, z: C.lq.z + w.z }, n = C.n, tb = h.parts.trunk.rb, tp = tb.translation(), tv = tb.linvel();
  h.input.hang = C.grips;
  // trajectoire du bassin : on s'écarte un peu du bord en montant (la tête passe devant le rebord), on se hisse jusqu'à ce
  // que les pieds dépassent le dessus (appui sur les bras tendus, mains sur le bord), puis on bascule par-dessus
  const E1 = { x: q.x - n[0] * 0.42, y: q.y + 1.08, z: q.z - n[1] * 0.42 }, E2 = { x: q.x + n[0] * 0.6, y: q.y + 1.02, z: q.z + n[1] * 0.6 };
  let T; if (u < 0.65) { const kh = M.smooth(u / 0.25), kv = M.smooth(u / 0.65); T = { x: M.lerp(C.s0.x, E1.x, kh), y: M.lerp(C.s0.y, E1.y, kv), z: M.lerp(C.s0.z, E1.z, kh) }; }
  else { const k = M.smooth(Math.min(1, (u - 0.65) / 0.35)); T = { x: M.lerp(E1.x, E2.x, k), y: M.lerp(E1.y, E2.y, k), z: M.lerp(E1.z, E2.z, k) }; }
  if (C.grips && u > 0.72) { C.grips = false; h.releaseBars(); }
  const wv = w.detached ? -w.vrel : 0;
  const ax = M.clamp(60 * (T.x - tp.x) - 11 * tv.x, -28, 28), ay = M.clamp(60 * (T.y - tp.y) - 11 * tv.y, -28, 28) + CFG.gravity * 0.95, az = M.clamp(60 * (T.z - tp.z) - 11 * (tv.z - wv), -28, 28);
  for (const p of h.list) p.rb.applyImpulse({ x: ax * p.mass * dt, y: ay * p.mass * dt, z: az * p.mass * dt }, true);
  if (u >= 1) endClimb(h, true);
}
function endClimb(h, ok) {
  const C = h._climb; if (!C) return; h._climb = null; h._climbEnd = h._t ?? 0; if (h.hang) h.releaseBars(); h.input.hang = false;
  if (ok) for (const p of h.list) { const v = p.rb.linvel(); p.rb.setLinvel({ x: v.x * 0.3 + C.n[0] * 0.9, y: Math.min(v.y, 0.4), z: (v.z - (C.w.detached ? -C.w.vrel : 0)) * 0.3 + C.n[1] * 0.9 + (C.w.detached ? -C.w.vrel : 0) }, true); }
}

// ---------- règles (à chaque image de jeu) ----------
export function tickTrain(round, sim, dt, rng) {
  const tr = round.train; if (round.over) return;
  tr.S = Sat(tr, sim.time);
  // détachements : avertissement (grincements), puis le wagon de queue lâche
  while (tr.cutIdx < tr.nCut && round.t >= tr.cutT[tr.cutIdx] - TRAIN.warn && !tr.warned?.[tr.cutIdx]) { (tr.warned ||= [])[tr.cutIdx] = true; sim.events.push({ type: 'trainWarn', k: tr.cutIdx, t: sim.time }); }
  if (tr.cutIdx < tr.nCut && round.t >= tr.cutT[tr.cutIdx]) {
    const w = tr.wagons[tr.cutIdx]; w.detached = true; w.cutAt = sim.time; w.vrel = 0.6; tr.cutIdx++;
    // secousse : ceux qui sont sur le wagon qui lâche partent en arrière, ceux du wagon suivant vacillent
    for (const r of round.players) { if (r.out) continue; const tp = r.h.parts.trunk.rb.translation(), on = wagonAt(tr, tp.z);
      const k = on === w ? -1.6 : on === tr.wagons[tr.cutIdx] ? 0.7 : 0; if (!k) continue;
      for (const p of r.h.list) p.rb.applyImpulse({ x: (rng() - 0.5) * 0.8 * p.mass, y: 0.4 * p.mass, z: k * p.mass }, true); }
    sim.events.push({ type: 'trainCut', k: w.i, name: w.name, t: sim.time });
    tr.msg = 'Le ' + w.name + ' se détache !'; tr.msgT = round.t;
  }
  const rear = rearOf(tr), zRear = rear ? rear.z - rear.L / 2 : 0, cab = tr.loco.cab, lz = tr.loco.z;
  // escalade : Espace devant un rebord
  for (const r of round.players) { const h = r.h; if (r.out || h.ko || h._climb) { r._jp = h.input.jump; continue; }
    const press = h.input.jump && (!r._jp || h.state !== 'debout'); r._jp = h.input.jump;
    if (press && h.energy > 4 && h.state !== 'au sol' && (!h.isBot || h.bot?.climbOK)) { const C = ledgeNear(h, tr, sim); if (C) { if (h.hang) h.releaseBars(); startClimb(h, tr, sim, C); r.stats.climbs++; } } }
  // éliminations et arrivée
  for (const r of round.players) {
    const h = r.h, tp = h.parts.trunk.rb.translation();
    if (r.out) { if (!r.parked && round.t - r.outT > 4) { r.parked = true; if (h._climb) endClimb(h, false); h.respawn({ x: 0, y: -498, z: 0 }); h.lockT = Infinity; } continue; }
    // arrivée : dans la cabine de la locomotive
    if (tp.z > lz + cab.z0 && tp.z < lz + cab.z1 && Math.abs(tp.x) < HW - 0.1 && tp.y > D + 0.25 && tp.y < D + 2.4) { r.won = true; tr.winner = r; r.stats.prog = 1; r.stats.wagon = tr.wagons.length - 1;
      sim.events.push({ type: 'trainWin', who: h.index, t: sim.time }); return finish(round, sim, 'win'); }
    const w = wagonAt(tr, tp.z);
    r.stats.prog = Math.max(r.stats.prog, M.clamp((tp.z - tr.zStart) / (tr.zGoal - tr.zStart), 0, 1));
    if (w && !w.detached) r.stats.wagon = Math.max(r.stats.wagon, w.i);
    r.wagon = w ? w.i : -1;
    // tombé (sous les planchers), resté en arrière du dernier wagon attaché, assommé
    r.lowT = tp.y < TRAIN.outY && !h._climb ? r.lowT + dt : 0;
    r.behindT = tp.z < zRear - 0.6 && !h._climb ? r.behindT + dt : 0;
    const why = h.ko ? 'assommé' : r.lowT > 0.35 ? 'tombé du train' : (r.behindT > TRAIN.behind || tp.z < zRear - 7) ? 'emporté par un wagon détaché' : null;
    if (why) { r.out = true; r.outT = round.t; r.why = why; r.stats.falls++; tr.outOrder.push(r); h.lockT = Infinity; if (h._climb) endClimb(h, false);
      round.log.push({ t: round.t, type: 'ko', who: r.name, by: why }); sim.events.push({ type: 'trainOut', who: h.index, why, t: sim.time }); }
  }
  // annonces : tunnel en approche (pour ceux qui sont sur les toits), prochain détachement
  tr.tunnelNext = null;
  for (const Tn of tr.tunnels) { const zf = Tn.s0 - tr.S, zb = Tn.s1 - tr.S; if (zb < zRear - 2) continue; tr.tunnelNext = { low: Tn.low, dt: Math.max(0, zf / TRAIN.v), z: zf, zEnd: zb, k: Tn.k }; break; }
  // les toits balayés : un personnage debout sur un toit au moment où le plafond arrive (évènement pour le son / la caméra)
  for (const Tn of tr.tunnels) { const zf = Tn.s0 - tr.S; if (zf > 2 || zf < zRear - 30) continue;
    for (const r of round.players) { if (r.out || (r.tunHit ||= new Set()).has(Tn.k)) continue; const hp = r.h.parts.head.rb.translation(); if (hp.y > Tn.hC - 0.15 && Math.abs(hp.z - zf) < 0.8) { r.tunHit.add(Tn.k); sim.events.push({ type: 'tunnelHit', who: r.h.index, t: sim.time }); } } }
  const left = round.players.filter((r) => !r.out);
  if (!left.length) return finish(round, sim, 'none');
  if (round.players.length > 1 && left.length === 1) return finish(round, sim, 'last');
  if (round.t >= TRAIN.duration) return finish(round, sim, 'time');
}
function finish(round, sim, why) {
  const tr = round.train;
  if (!tr.winner && why !== 'none') { const left = round.players.filter((r) => !r.out); left.sort((a, b) => b.h.parts.trunk.rb.translation().z - a.h.parts.trunk.rb.translation().z); tr.winner = left[0] || null; }
  for (const r of round.players) r.score = Math.round(100 * (r.stats.prog || 0)) + (r === tr.winner ? 60 : 0) + (r.out ? 0 : 15);
  tr.endWhy = why; tr.msg = tr.winner ? (why === 'win' ? tr.winner.name + ' atteint la locomotive !' : tr.winner.name + ' est le plus avancé !') : 'Personne n’a tenu bon…';
  round.over = true; round.endT = round.t; round.winner = tr.winner?.pid ?? null;
  sim.events.push({ type: 'roundOver', mode: round.mode, t: sim.time });
}
// classement : le vainqueur, puis ceux qui sont encore à bord (les plus avancés devant), puis les éliminés (le plus tard = mieux)
export function rankTrain(round, rs) {
  const tr = round.train, by = new Map(round.players.map((r) => [r.pid, r]));
  rs.sort((a, b) => { const A = by.get(a.pid), Bq = by.get(b.pid);
    return ((Bq === tr.winner) - (A === tr.winner)) || ((A.out ? 1 : 0) - (Bq.out ? 1 : 0)) || (A.out ? (Bq.outT ?? 0) - (A.outT ?? 0) : 0) || ((Bq.stats.prog || 0) - (A.stats.prog || 0)); });
  rs.forEach((r) => { r.score = by.get(r.pid).score || Math.round(100 * (r.stats.prog || 0)); });
}

// ---------- IA ----------
// Chemin au niveau des planchers (couloirs, chicanes entre les caisses, passerelles étroites de la citerne et du tender) ;
// sur un toit : tout droit, saut au bout ; tunnel bas en approche : on redescend. On frappe / pousse un rival collé à soi.
export function trainBot(h, sim, round, dt, rng, Dif) {
  const b = h.bot, inp = h.input, r = round.byIdx.get(h.index), tr = round.train;
  inp.x = inp.z = 0; inp.attack = inp.grab = inp.kick = inp.jump = inp.push = false; inp.sprint = false; inp.aimYaw = null; inp.faceYaw = null;
  if (!r || r.out || round.over || h.ko || h._climb) return;
  if (h.state === 'au sol') { inp.getup = true; return; }
  if (h.state !== 'debout') return;
  b.startT ??= sim.time + 0.4 + rng() * 1.4; if (sim.time < b.startT) return;
  b.roofy ??= rng() < 0.35;
  const me = h.parts.trunk.rb.translation(), w = wagonAt(tr, me.z); if (!w) return;
  const onRoof = me.y > TRAIN.roof - 0.2 && me.y < TRAIN.roof + 2.5, tn = tr.tunnelNext, lowSoon = tn && tn.low && tn.dt < 6.5 + (onRoof ? 0 : 3) && tn.zEnd > me.z - 1 && (tn.z - me.z) / TRAIN.v < 7;
  let gx, gz, jump = false, climb = false;
  const ahead = tr.wagons[w.i + 1], enclosed = /voyageurs|salon|restaurant|fourgon|betail/.test(w.type);
  if (onRoof) {
    const end = w.z + w.L / 2 - P + O;
    if (lowSoon) { gx = 0; gz = end + 1; }   // on va au bout et on se laisse tomber sur la plate-forme
    else { gx = 0; gz = end + 1.5; if (me.z > end - 1.4 && ahead && /voyageurs|salon|restaurant|fourgon|betail/.test(ahead.type)) jump = true; }
  } else {
    // waypoint suivant sur le chemin de ce wagon (puis du suivant)
    let target = null;
    for (const W of [w, ahead]) { if (!W) continue; for (const [px, pz] of W.path) { const z = pz + W.z; if (z > me.z + 0.45) { target = { x: px, z }; break; } } if (target) break; }
    if (!target) target = { x: 0, z: me.z + 2 };
    gx = target.x; gz = target.z;
    // amateur de toits : à la plate-forme arrière d'une voiture fermée, on grimpe (sauf tunnel bas en vue)
    const zA = w.z - w.L / 2 + P;
    if (b.roofy && enclosed && !lowSoon && me.z < zA && me.z > zA - 1.4) { gx = 0.95; gz = zA - 0.3; if (Math.abs(me.x - 0.95) < 0.4 && zA - me.z < 0.7) { jump = true; climb = true; } }
  }
  // wagon détaché sous les pieds : sprint et saut vers l'avant
  if (w.detached) { const zEdge = w.z + w.L / 2; gx = 0; gz = zEdge + 3; if (me.z > zEdge - 1.1) jump = true; }
  // coincé : on saute (rebord à escalader ?) et on se décale
  if (sim.time - (b.chkT ?? 0) > 1.3) { if (me.z - (b.chkZ ?? -1e9) < 0.35 && !b.fightT) { b.stuckT = 1.1; b.side = rng() < 0.5 ? -1 : 1; } b.chkT = sim.time; b.chkZ = me.z; }
  if (b.stuckT > 0) { b.stuckT -= dt; gx = M.clamp(gx + b.side * 0.35, -1.0, 1.0); if (b.stuckT > 0.9 && (onRoof || w.detached)) jump = true; }
  // (visée courte : l'écart latéral se corrige franchement, on ne frotte pas contre les banquettes)
  const dx = gx - me.x, dz = Math.min(gz - me.z, onRoof ? 2.5 : 0.9), l = Math.hypot(dx, dz) || 1;
  b.climbOK = climb; inp.x = dx / l; inp.z = dz / l; inp.sprint = h.energy > 30 && (onRoof || w.detached || (Math.abs(dx) < 0.3 && !/plateforme|salon|fourgon|betail|citerne|tender/.test(w.type))); inp.jump = jump;
  // un rival à portée (devant ou à côté) : coup de poing, ou poussée s'il est au bord / sur un toit
  b.fightT = Math.max(0, (b.fightT || 0) - dt);
  let foe = null, fd = 1.2;
  for (const o of round.players) { if (o.h === h || o.out || o.h.state === 'au sol') continue; const q = o.h.parts.trunk.rb.translation(); if (Math.abs(q.y - me.y) > 0.8) continue; const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < fd && q.z > me.z - 0.5) { fd = d; foe = q; } }
  if (foe && round.t > 5) { b.punchT = (b.punchT || 0) - dt;
    if (b.punchT <= 0 && rng() < dt * 2.4 * (Dif?.aggro ?? 1)) { b.punchT = 0.8 + rng() * 0.9; b.hold = 0.12 + rng() * 0.3; b.seq = (b.seq || 0) + 1; b.shove = onRoof || Math.abs(foe.x) > 0.9 ? rng() < 0.55 : rng() < 0.15; b.fightT = 1.2; r.stats.punches++; }
    if ((b.hold || 0) > 0) { b.hold -= dt; inp.aimYaw = Math.atan2(foe.x - me.x, foe.z - me.z); if (b.shove) inp.push = true; else { inp.attack = true; inp.attackSeq = b.seq; } } }
}

// ---------- état envoyé en ligne (résumé de manche) ----------
export function trainNetOut(round) { const tr = round.train; return { S: +tr.S.toFixed(2), cut: tr.cutIdx, msg: tr.msg, wz: tr.wagons.map((w) => (w.gone ? null : +w.z.toFixed(2))), p: round.players.map((r) => [r.out ? 1 : 0, +(r.stats.prog || 0).toFixed(3), r.won ? 1 : 0, r.wagon ?? 0]) }; }
export function trainNetIn(round, ex) { const tr = round.train; if (!tr || !ex) return; tr.S = ex.S; tr.Srecv = performance?.now?.() ?? 0; tr.cutIdx = ex.cut; tr.msg = ex.msg;
  ex.wz.forEach((z, i) => { const w = tr.wagons[i]; if (!w) return; if (z == null) w.gone = true; else { w.z = z; w.detached = i < ex.cut; } });
  ex.p.forEach(([out, prog, won, wg], i) => { const r = round.players[i]; if (!r) return; r.out = !!out; r.stats.prog = prog; r.won = !!won; r.wagon = wg; }); }
