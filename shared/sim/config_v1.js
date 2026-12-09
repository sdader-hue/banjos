// TOUTES les constantes de réglage physique. Modifiables en direct via le panneau de debug.
export const CFG = {
  // Monde
  gravity: 9.81,
  physicsHz: 240,          // pas physique interne (4 sous-pas par tick de 60 Hz)
  solverIterations: 8,

  // Ivresse (0 = sobre, 1 = ivre mort)
  drunk: 0.6,
  leanNoise: 0.22,         // rad d'inclinaison parasite max à ivresse 1
  headingNoise: 0.55,      // rad de déviation de direction max
  staggerRate: 0.18,       // titubements brusques par seconde (à ivresse 1)
  staggerForce: 0.9,       // m/s de vitesse ajoutée au torse lors d'un titubement

  // Équilibre "triche" (ce qui maintient debout)
  uprightK: 900,           // N·m/rad sur le torse
  uprightD: 90,
  uprightMax: 420,         // couple max : plus bas = tombe plus facilement
  pelvisUprightK: 500,
  pelvisUprightD: 50,
  yawK: 260,               // orientation vers la direction de marche
  yawD: 40,

  // Support vertical (ressort qui porte le bassin)
  standHeight: 0.96,       // hauteur cible du bassin (m)
  supportFF: 0.85,         // part du poids portée directement
  supportK: 2600,          // N/m
  supportD: 260,
  supportReach: 0.32,      // marge au-dessus de standHeight où le ressort agit encore

  // Déplacement
  walkSpeed: 1.6,          // m/s
  moveAccel: 3.2,          // m/s² max : plus bas = plus d'inertie, plus de mal à s'arrêter
  inputLag: 0.45,          // s de lissage de l'intention (retard)
  airControl: 0.15,

  // Jambes / pas
  catchGain: 0.16,         // place le pied en avant de la vitesse (rattrapage)
  strideAmp: 0.22,         // amplitude du pas (m par m/s)
  strideRate: 1.5,         // pas par seconde par m/s
  kneeLift: 0.9,

  // Raideur des articulations (fréquence en Hz, amortissement, couple max)
  jointFreqScale: 1.0,
  jointReaction: 0,        // 1 = couple opposé sur le segment parent (physiquement exact, moins stable)
  fallenStiffness: 0.12,   // part de raideur gardée au sol (ragdoll mou)

  // Chute
  fallTilt: 52,
  fallOffset: 0.5,         // m entre centre de masse et pieds
  fallSpeed: 2.6,          // m/s d'écart avec la vitesse voulue
  fallLossTime: 0.25,      // s en déséquilibre avant de tomber
  stumbleSpeed: 1.0,       // écart de vitesse à partir duquel l'équilibre faiblit            // degrés d'inclinaison du torse avant de perdre l'équilibre
  fallHeight: 0.55,        // bassin plus bas que ça = chute
  fallenMinTime: 2.2,      // s au sol avant de tenter de se relever
  getupTime: 1.9,          // durée du relevé
  getupFailChance: 0.3,    // à ivresse 1

  // Saut et énergie
  jumpSpeed: 2.7,          // m/s vers le haut
  energyMax: 100,
  energyRegen: 9,          // par seconde
  jumpCost: 35,
  getupCost: 15,
  quickGetupCost: 15,      // coût supplémentaire du relevé rapide (touche F)

  // Poussée au clic (page de test)
  pushSmall: 90,           // N·s
  pushBig: 320,
};

// Paramètres par articulation : f (Hz), z (amortissement relatif), max (N·m)
export const JOINTS = {
  spine:    { f: 3.5, z: 1.0, max: 500 },
  neck:     { f: 2.2, z: 0.8, max: 50 },
  shoulder: { f: 1.8, z: 0.7, max: 60 },
  elbow:    { f: 1.8, z: 0.7, max: 30 },
  hip:      { f: 4.5, z: 1.0, max: 600 },
  knee:     { f: 4.5, z: 1.0, max: 500 },
  ankle:    { f: 4.0, z: 1.0, max: 120 },
};

// Groupes de collision (16 bits) : 0 = décor, 1 = balles, 2.. = personnages
export const GROUP = { STATIC: 1 << 0, BALL: 1 << 1, charBit: (i) => 1 << (2 + i) };
export const groups = (membership, filter) => (((membership & 0xffff) << 16) | (filter & 0xffff)) >>> 0;
