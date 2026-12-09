// TOUTES les constantes de réglage physique. Modifiables en direct via le panneau de debug.
export const CFG = {
  // Monde
  gravity: 9.81,
  massScale: 1.2,          // multiplie la masse de tous les segments
  physicsHz: 180,
  // coups de jambe : genou au corps à corps (adversaire à moins de kneeDist), sinon coup de pied qui repousse
  musicianKoTime: 7, musicianFightTime: 6, stanceMinWidth: 0.12, stanceFixWidth: 0.11, stanceMaxOffset: 0.1, kneeDist: 0.85, kickCost: 12, kickShiftK: 30, kickPelvis: 0.5, impactDrop: 2.2, shatterSpeed: 5.5, kickBackTime: 0.7, kickBackSpeed: 2.6, kickSpeed: 2.4, kickLunge: 10, kneeLunge: 3, kickHeight: 0.15,
  kickImpulse: 380, kneeImpulse: 230, kickRecoil: 0.35, kickDamage: 12, kneeDamage: 18, kickSepV: 2.6, kneeSepV: 2.8, kickSepSelf: 0.5, kickSepDist: 1.15, kickReachTol: 0.36, kickStepFrom: 0.9, kickStepV: 1.6,
  seatHoldForce: 1500, seatReserve: 2.0, seatPhaseMax: 14, claimImpulse: 230,     // N : force max qui tient le bassin sur une chaise musicale (plus en maintenant « s'asseoir »)
  punchIdleGate: 0.02, punchRecover: 0.2, punchRecoverMin: 0.07, punchBuffer: 0.4, punchMinHold: 0.03, punchChainAt: 0.45, kickSpeedMin: 1.2, kickSpeedRef: 5.5, kneeSpeedRef: 3.5,
  solverIterations: 6,

  // Ivresse (0 = sobre, 1 = ivre mort)
  drunk: 0.5,
  leanNoise: 0.17,         // rad d'inclinaison parasite du tronc
  headingNoise: 0.65,      // rad de déviation de direction
  staggerRate: 0.44,       // titubements brusques /s (à ivresse 1)
  staggerForce: 1.25,       // m/s ajoutés au tronc
  stepNoise: 0.075,         // m d'erreur de placement du pied

  // Jambes : force et faiblesse
  legStrength: 1.0,        // 1 = les jambes portent exactement le poids
  legWobble: 0.32,         // variation lente de la tension des jambes (ivresse 1)
  buckleRate: 0.38,        // genou qui lâche /s (ivresse 1)
  buckleDepth: 0.35,       // force restante pendant le lâcher
  buckleTime: 0.35,        // s

  // Hauteur portée par les jambes (Jacobienne transposée = "force virtuelle")
  heightK: 2400,           // N/m
  heightD: 220,
  sagBoost: 1.0,
  bodyFriction: 0.35,
  stairSpeed: 2.4,         // m/s max dans un escalier (on ne le dévale pas au sprint)       // frottement du corps (hors pieds) : bas = les corps glissent l'un sur l'autre dans une foule au lieu de s'accrocher           // raideur en plus quand on s'affaisse de plus de 8 cm sous la hauteur voulue
  crouch: 0.06,            // m de flexion au repos
  kneeBend: 0.395,           // flexion de genou au repos (rad) : les jambes travaillent, elles ne sont pas verrouillées
  ankleShare: 0.5,
  legPushTan: 0.226,        // poussée horizontale max d'une jambe (fraction de sa poussée verticale)
  ankleHoriz: 1.0,         // part du contrôle horizontal donnée aux chevilles (le reste = aide)         // part du couple de cheville avant que le pied ne bascule

  // Tronc tenu par la hanche d'appui (SIMBICON)
  trunkK: 1100,             // N·m/rad
  trunkD: 90,
  trunkMax: 600,
  swingComp: 0.0,          // part du couple de la jambe en l'air compensée par la hanche d'appui (SIMBICON = 1)
  hipGrip: 0.45,          // couple de hanche max par N de charge sur le pied (au-delà le pied glisse)
  leanMax: 0.14,           // rad : inclinaison max du bassin en course
  leanVel: 0.07,           // inclinaison vers l'avant par m/s voulue

  // Pas de rattrapage
  stepTrigger: 0.08,       // m : point de capture hors des pieds -> on fait un pas
  stepGain: 0.887,           // pied posé sur le point de capture * gain
  stepVelGain: 0.12,       // correction supplémentaire si on va trop vite
  swingTime: 0.3,
  swingTau: 0.07,          // s : réactivité de la jambe en l'air
  swingMaxW: 14,           // rad/s max
  swingBlend: 0.2,
  steerMaxTorque: 1200,
  steerReact: 0.6,           // élan des jambes repris au corps (0 = non ; les bras en baffe utilisent leur propre réglage)
  stepHeight: 0.09,
  slopeLift: 0.22,         // m de pas en plus par unité de pente (sol naturel)
  swingClear: 0.07,        // m de marge au-dessus du relief rencontré sur le chemin du pied
  toeLift: 0.25,           // rad : pointe du pied relevée au milieu du pas (sol naturel)
  pathClear: 0,            // 1 = suivre le relief sous le pied aussi en intérieur
  doubleSupport: 0.06,     // s minimum sur deux pieds entre deux pas
  stanceWidth: 0.11,
  swingAbortLoad: 9,       // si la jambe qui doit partir porte encore plus que ça du poids, on annule le pas
  maxStep: 0.5,           // m : pas le plus long (depuis la hanche)
  maxLegReach: 0.42,       // m : au-delà, la jambe d'appui est ramenée sous le corps
  transferK: 40,
  transferD: 12,           // vitesse du transfert de masse avant de lever un pied
  transferLoad: 0.8,       // part du poids sur la jambe d'appui pour lever l'autre
  transferTime: 0.3,       // s max de transfert (raccourci si urgence)       // demi-écartement des pieds

  // Cadence (marche / course)
  gaitT0: 0.34,            // s de pas en l'air à vitesse nulle
  gaitTk: 0.04,            // s en moins par m/s
  gaitTmin: 0.24,          // s : pas le plus rapide (sprint)
  landBehind: 9,        // m : un pied ne se pose pas plus en arrière que ça de la hanche
  landBehindV: 20,        // m de tolérance en plus par m/s au-delà de 2 m/s
  liftBehind: 9,        // m : un pied d'appui qui traîne plus loin derrière la hanche part tout de suite
  gaitHandoff: 0,       // part du poids que doit déjà porter l'autre pied avant de lever celui-ci
  gaitClock: 1,            // horloge de foulée en marche/course
  cadence0: 0.75,           // foulées/s (cycle complet G+D) à vitesse nulle
  cadenceK: 0.28,          // foulées/s en plus par m/s
  cadenceMax: 1.9,
  swingFrac0: 0.4,        // part du cycle où un pied est en l'air (marche : double appui)
  swingFracK: 0.08,
  swingFracMax: 0.6,      // course rapide : phases de vol
  sprintMinU: 0.2,
  // Dynamique du sprint
  sprintLeanAng: 0.26,     // rad : tout le corps bascule vers l'avant en sprint
  sprintCtrlV: 0.3,        // part de l'aide au déplacement gardée en sprint (le reste : jambes + inclinaison)
  sprintLegPush: 1.5,      // les jambes poussent plus fort vers l'avant en sprint
  sprintPushTan: 0.35,     // poussée horizontale le long de la jambe en plus
  sprintSwingReact: 1,  // part de la réaction de la jambe en l'air annulée en course rapide
  headLevel: 0.8,          // le cou redresse la tête quand le buste penche
  sprintNoBrake: 0.7,      // part du freinage de pose de pied supprimée en sprint
  sprintBrace: 0.6,        // buste gainé en sprint (part du gainage de coup)
  sprintKnee: 0.22,        // m : genou levé (pied haut sous la hanche) en sprint
  useRaibert: 1,
  raibertK: 0.4,           // le pied se pose à la moitié de l'appui à venir
  raibertV: 0.12,          // correction d'écart de vitesse
  maxStepRun: 0.55,         // m de pas en plus à pleine vitesse
  footLockK: 30,           // 1/s : rappel du pied vers son point d'appui
  footMinLoad: 0.6,        // adhérence minimale (x poids) quand le contrôle est actif
  footLockBehind: 0.12,    // m : au-delà derrière la hanche, le pied n'est plus retenu (poussée / décollage)
  footLockSpeed: 0.5,      // m/s : au-delà, le pied d'appui n'est plus retenu (adhérence normale)
  footGrip: 1.2,           // frottement statique max (x charge)

  // Déplacement
  runAccel: 9,             // m/s² d'accélération voulue en course
  sprintAccelMul: 0.6,     // en sprint, on accélère moins vite (la vitesse de pointe se gagne)
  runBrake: 12,             // m/s² de freinage
  runTurnAcc: 8,           // m/s² d'accélération latérale (virages)
  walkSpeed: 2.5,
  moveForce: 5,
  brakeForce: 3,         // m/s² de freinage max (plus bas = dur de s'arrêter)
  brakeMemory: 2.5,        // s : le freinage lent ne s'applique qu'après avoir marché
  sprintMax: 5.8,        // m/s : vitesse de pointe atteignable par les jambes (plafonne walkSpeed x sprintMul)
  leadMax: 0.3, leadSoft: 0.25,   // sprint : avance du bassin sur les appuis tolérée, puis la poussée faiblit
  sprintMul: 4,          // vitesse de sprint (x marche)
  sprintRamp: 0.2,         // s pour atteindre la pleine vitesse
  sprintLean: 0.08,        // inclinaison supplémentaire par m/s en sprint
  sprintCost: 0,          // énergie par seconde
  turnRate: 4,           // rad/s max de rotation volontaire
  turnRateSprint: 2.5,     // rad/s max en sprint (les jambes suivent le buste)
  yawK: 140,
  yawD: 45,
  centerK: 12,
  centerD: 5,             // rappel du CdM au-dessus des pieds à l'arrêt          // m/s² de poussée horizontale max via les jambes
  inputLag: 0.02,

  // Contrôle "arcade" (sensation de pilotage)
  control: 1.5,              // 0 = pur ragdoll, 1 = contrôle franc
  ctrlUpK: 2500,           // N·m/rad : buste maintenu droit
  ctrlUpD: 260,
  ctrlUpMax: 1400,
  ctrlYawK: 400,
  ctrlYawD: 70,
  ctrlVelK: 20,             // 1/s : le bassin rattrape la vitesse voulue
  ctrlAccel: 20,            // m/s² max
  ctrlLiftMargin: 0.05,    // m sous la hauteur normale avant que l'aide ne soulève
  ctrlLift: 1.2,          // aide verticale max (fraction du poids)
  ctrlTiltFade: 28,        // ° : au-delà, le contrôle s'efface (on peut tomber)
  ctrlShoveTol: 1.3,       // m/s d'écart de vitesse avant que le contrôle lâche (bousculade)
  stuckFeet: 0.5,          // s de perte de contrôle au-delà desquelles on ne fait plus de pas de rattrapage
  hitCtrlLoss: 1.2,        // s de perte de contrôle par coup à pleine puissance

  // Colonne (buste)
  spineLean: 0.05,         // rad : buste légèrement penché en avant
  spineSprintLean: 0.06,    // rad en plus en sprint
  spineF: 1.02,             // Hz : raideur de la colonne (plus bas = buste plus souple, plus en retard)
  spineBrace: 2.2,         // la colonne se raidit pendant un coup (gainage)
  spineZ: 0.35,            // amortissement (plus bas = le buste oscille après un changement)
  spineTwistShare: 0.65,
  spineGaitTwist: 0.2,    // rad : contre-rotation des épaules en marche
  spineSway: 0.2,         // rad : le buste se penche vers la jambe qui porte
  armSwing: 0.35,          // rad : balancier des bras en marche
   // part de la torsion des coups portée par la colonne (le reste = bassin)

  // Raideur des articulations
  jointFreqScale: 1.0,
  kdCap: 0.9,              // limite de stabilité de l'amortissement (x inertie/dt)
  fallenStiffness: 0.1,
  assist: 1.22,             // aide à l'équilibre (ne porte PAS le poids) : 0 = aucune, 1 = forte
  assistPush: 1.5,
  rescueLift: 0.477,        // aide verticale max quand les jambes s'effondrent (fraction du poids)

  // Chute
  fallTilt: 55,
  calmAfterHit: 1.5,      // s : après un coup reçu, seuils de chute normaux ; sinon on tient mieux (faux pas, meubles, marche)
  calmTiltBonus: 15,      // degrés de plus avant de basculer sans coup reçu
  calmLowT: 1.8,          // accroupi trop bas : durée × 1.8 sans coup reçu
  calmLowK: 0.8,
  calmShoveK: 0.35,       // perte de contrôle d'une bousculade × 0.35 sans coup reçu          // seuil de hauteur immédiat × 0.8 sans coup reçu

  fallHeight: 0.5,        // fraction de la hauteur du CdM debout
  fallenMinTime: 1.5,
  getupTime: 0.9,          // s : relevé rapide
  getupMaxU: 2.6,          // (x getupTime) au-delà, le relevé est raté
  getupMinTime: 0.25,      // s au sol avant de pouvoir se relever
  getupAuto: 1.2,          // s : le joueur se relève tout seul s'il ne rampe pas
  getupBalK: 2.4, getupTorque: 1500, getupCalm: 6,   // relevé : aide qui arrive vite, redressement du tronc, ragdoll calmé
  getupFailChance: 0.13,

  // Saut et énergie
  jumpPush: 5.15,           // poussée des jambes (x poids)
  jumpTime: 0.16,
  jumpCrouch: 0.25,        // s de flexion avant de pousser
  energyMax: 100,
  energyRegenMove: 1.2,    // /s en bougeant (au repos : energyRegen)
  hitEnergyLoss: 0.8,      // énergie perdue par point de vie perdu
  // Muscles = f(énergie, ivresse)
  muscleFullEnergy: 0.55,  // au-dessus de 55 % d'énergie : muscles au maximum
  muscleMin: 0.22,         // énergie à zéro : il ne reste presque que le ragdoll
  soberRate: 0.004,        // ivresse perdue par seconde
  drunkMuscleFrom: 0.75,    // ivresse à partir de laquelle les muscles lâchent
  drunkMuscleTo: 1.3,      // ivresse "ivre mort"
  drunkMuscleLoss: 0.3,    // perte de tenue à ivre mort
  weakBuckle: 3,           // genoux qui lâchent /s quand les muscles sont sous 50 %
  weakSway: 1.2,           // titubements amplifiés quand les muscles lâchent
  muscleCtrlPow: 1.6,      // le contrôle "pilotage" s'effondre plus vite que la force brute
  energyRegen: 4,
  jumpCost: 35,
  runJumpVy: 3.6, runJumpFwd: 0.4,       // saut avec élan : vitesse verticale de départ, petit gain vers l'avant
  getupCost: 0,             // se relever ne coûte plus d'énergie
  quickGetupCost: 0,

  // Baffes et vie
  hpMax: 80,
  slapChargeTime: 1.1,     // s pour charger à fond
  slapCost: 15,            // énergie pour une charge complète
  slapTime: 0.26,          // durée de la frappe (plus court si chargée)
  slapFollow: 0.15,        // s d'accompagnement après la frappe
  slapSpeedMin: 20,        // rad/s du bras sans charge
  slapSpeedMax: 30,        // rad/s à pleine charge
  slapCurve: 1.6,          // >1 : la puissance augmente vite en fin de charge
  slapLocal: 0.45,          // part de l'impulsion sur la zone touchée (le reste sur le tronc)
  slapImpulse: 420,        // N·s max transmis par la main
  slapDamage: 28,          // dégâts max (x1.6 au visage)
  scorePerDamage: 10,      // score affiché d'un coup = dégâts infligés x 10 (rien d'autre : ni l'élan, ni l'alcool en plus)
  slapKnockdown: 0.55,      // au-delà de cette puissance, risque de tomber
  koTime: 6,
  // Objets : attraper, lancer, boire
  grabReach: 0.6,          // m entre la main et l'objet
  // ---------- Ivresse (mécanique de jeu) ----------
  drunkLinear: 0.15,        // part linéaire de la courbe d'ivresse ressentie (le reste monte au carré)
  drunkLegShare: 0.35,      // les jambes subissent peu l'alcool...
  drunkUpShare: 1.5,        // ...le haut du corps beaucoup
  drunkLag: 1.8,
  drunkActLag: 0.12,        // s de retard des coups par point d'ivresse ressentie            // retard des réactions avec l'ivresse
  drunkCtrlLoss: 0.25,       // perte de l'aide à l'équilibre à forte ivresse
  drunkSpineLoss: 0.6,     // colonne qui se relâche
  drunkArmLoss: 0.5,        // bras qui se relâchent
  soberPower: 0.5,          // force des coups à jeun (x)
  drunkPowerK: 1.0,         // + jusqu'à 1,0 avec l'ivresse (x1,6 ivre mort)
  drunkPowerFrom: 0.0,
  vomitAt: 1.0,            // ivresse à partir de laquelle on risque de vomir
  vomitRate: 0.12,          // chance par seconde (au maximum)
  vomitTime: 2.6,           // s sans contrôle
  vomitRelief: 0.2,         // ivresse perdue en vomissant
  vomitCooldown: 10,
  hitTwist: 1.0,
  throwLoft0: 0.15,         // rad : lancer à hauteur de caméra normale
  throwPitchK: 1.1,         // la hauteur suit l'inclinaison de la caméra
  punchSpeedMin: 2.5,       // m/s : en dessous, le poing ne fait presque rien
  punchTravelRef: 0.45,     // m de course du poing pour une pleine accélération (collé à l'adversaire = coup faible)
  punchBodyTwist: 14,       // N·m·s : le buste vrille avec un gros coup
  punchBodyLunge: 1.0,      // m/s : le buste part en avant
  missStumble: 0.7,         // déséquilibre d'un gros coup dans le vide
  dropStart: 1.5,           // m au-dessus du sol : on est en train de tomber de haut
  dropSafe: 1.2,            // m de chute sans dégâts
  dropDamage: 14,           // PV par mètre de chute au-delà
  slipRate: 3,              // glissades par seconde sur le vomi (à 1 m/s)
  slipKick: 6,              // N·s donnés au pied qui part
  puddleTime: 60,           // s avant que le vomi sèche
  puddleRadius: 0.6,            // vrille du buste et coup du lapin à l'impact
  // ---------- Au sol ----------
  crawlSpeed: 1.25,         // m/s en rampant
  crawlForce: 75,
  crawlForceMax: 32,        // m/s² (rapporté à tout le corps)
  crawlLift: 0.45,           // part du poids soulagée à chaque traction
  crawlRate: 0.9,           // cycles de reptation par seconde
  crawlTurn: 12,
    // ---------- Mobilier destructible (N·s encaissés en ~0,06 s, pondérés par la vitesse du choc) ----------
  breakJ: { chaise: 70, tabouret: 75, 'chaise à bascule': 70, table: 80, 'mange-debout': 70, banquette: 150, tonneau: 150, caisse: 55, malle: 120,
    portemanteau: 55, comptoir: 800, 'étagère': 60, armoire: 220, piano: 700, 'banc de piano': 60, 'fût': 130, ardoise: 40 },
  breakMemory: 0.06,
  breakGrace: 2.0,          // s au début de la partie sans casse (le temps que tout se pose)
  breakEventF: 900,         // N : seuil des événements de contact (en dessous, on ignore)
  maxDebris: 140,
  footIgnoreMass: 10,       // kg : les pieds passent à travers ce qui est plus léger (et l'écartent)
  kickMaxV: 1.4,            // m/s max d'un petit objet écarté du pied
  koPermanent: 1,
  maxGlasses: 26,
  maxHumans: 20,
  observeTime: 7,           // s : au début de la partie, les combattants observent avant d'attaquer
  pourTime: 0.9,            // s pour remplir un verre (barman)           // 1 : à 0 PV, on reste au sol jusqu'à la fin de la partie
  drinkBottleK: 1.7,        // une bouteille compte pour 1,7 verre
  bingeK: 0.35,             // chaque verre récent ajoute 35 % à l'effet du suivant
  bingeWindow: 40,          // s
  drinkDizzy: 0.5,          // ivresse passagère juste après un verre
  dizzyTime: 6,
    railBreakJ: 85,         // N·s encaissés (sur ~0,1 s) pour casser un tronçon de rambarde
  railMemory: 0.05,        // s : mémoire des chocs sur une rambarde
  railFly: 60,
  railPassThrough: 0.7,     // part du choc rendue à celui qui passe à travers             // N·s max transmis au tronçon cassé
  hardLand: 4.2,           // m/s : réception dure (genoux qui plient, contrôle perdu)
  crashLand: 6.0,          // m/s : réception trop violente -> chute (ragdoll)
    grabMaxMass: 12,         // kg : au-delà, trop lourd
  holdUpright: 25,         // garde l'objet porté à peu près droit
  throwSpeed: 11,          // m/s à pleine charge pour un objet de 1 kg
  throwLoft: 0.18,         // lancer légèrement vers le haut
  throwDamage: 1.8,        // PV par (kg·m/s)
  throwPush: 2.5,          // poussée supplémentaire (x quantité de mouvement)
  breakSpeed: 5,           // m/s : une bouteille lancée se casse au-delà
  drinkTwoHands: 1, drinkSupLoop: 0, drinkSupG: 2, drinkUpX: 0.2, drinkUpY: 0.05, drinkUpEl: 2.45, drinkHead: 0.55, drinkLean: 0.15,   // boire : bras levé, tête et buste renversés
  drinkTime: 1.8,          // s pour boire (à deux mains, la tête renversée)
  drinkEnergy: 45,
  drinkHeal: 12,
  drinkDrunk: 0.3,        // ivresse ajoutée par verre
  slapReact: 0.5,          // l'élan du bras est repris au corps (on est emporté par sa baffe)
  slapLunge: 6,            // m/s² : le corps part avec la baffe (x charge)
  slapTwist: 0.7,          // rad de torsion du buste à pleine charge
  armMaxTorque: 900,       // N·m max du bras piloté
  fallDamage: 3,           // PV par m/s au-delà de la vitesse sans danger
  fallSafeSpeed: 2.8,      // m/s d'impact sans dégât

  // Coup de poing (commande unique)
  combatDist: 2.2,         // m : en dessous, on fait face à la visée (pas chassés)
  strafeSpeed: 0.55,       // vitesse des pas chassés (x course)
  backSpeed: 0.45,         // vitesse à reculons (x course)
  aimTurnRate: 9,          // rad/s : le perso se tourne vers la visée caméra
  fistTwistK: 2.0,         // choix du poing : buste tourné
  fistLeanK: 3.0,          //                  buste penché
  fistTurnK: 0.35,         //                  rotation en cours
  fistStepK: 0.3,          //                  pas de côté
  fistDead: 0.12,          // en dessous : on alterne
  guardDist: 2.6,          // m : garde levée quand un adversaire est à moins de ça
  punchAssistDist: 2.0,    // m : aide à la visée des coups
  punchAssistCone: 0.8,    // rad autour de la visée
  punchAimDrop: 0.12,      // m : on vise un peu sous le centre de la tête (le bras monte en se dépliant)
  punchStepKick: 2.0,      // m/s : impulsion des jambes au départ du coup
  punchStep: 1.8,          // m/s : on avance dans le coup
  punchTime: 0.22,          // s : durée du coup (jambes -> bassin -> buste -> bras)
  punchArmDelay: 0.15,      // part du coup avant que le bras ne parte
  punchHipTorque: 260,     // N·m : rotation du bassin au départ du coup
  punchSpeedRef: 8,        // m/s de main pour une pleine puissance
  shoveSpeed: 2.6,         // m/s : en sprint au-delà, l'attaque devient une poussée
  ragdollImpulse: 230,     // N·s : au-delà, tout le corps passe en ragdoll
  imbalanceImpulse: 70,    // N·s : au-delà, déséquilibre (pas de chute)
  chargedKnockPower: 0.65, chargedKnockK: 0.75,   // baffe chargée (puissance ≥ 0,65) : fait tomber dès 75 % du seuil de ragdoll

  // Poussée à deux mains (deux clics ensemble)
  pushChargeTime: 0.6,
  pushCost: 18,
  pushTime: 0.2,
  pushImpulse: 600,        // N·s à pleine charge
  pushMomentum: 3,       // part de l'élan du pousseur transmise (sprint = poussée énorme)
  pushLunge: 9,            // m/s² : on se jette en avant
  pushKnockdown: 0.5,
  // Objets lourds à deux mains
  throw2ChargeTime: 0.9,
  throw2Cost: 20,
  throw2Time: 0.22,
  throw2Speed: 15,         // m/s à pleine charge (divisé par masse^0.3)
  throw2Loft: 0.32,        // rad
  throw2MassExp: 0.24,     // la vitesse de lancer baisse avec la masse^exp (un banc part quand même pour de bon)
  carryMaxMass: 40,        // kg : jusque-là on porte et on lance (banc, tonneau, malle) ; au-delà on traîne (piano)
  carryFeelMass: 8,        // kg : poids ressenti par le corps quand on porte un gros meuble
  carrySlowK: 45,
  carryTurnK: 8,           // en portant : vitesse de rotation / (1 + masse / k)          // ralentissement : vitesse / (1 + masse / k)
  throw2Damage: 30,        // (ancien plafond, remplacé par throwDmgCapL)
  throwDmgK: 1.05, throwDmgCapS: 35, throwDmgCapL: 70, throwHeavyPush: 2.6,   // dégâts des objets lancés : k·m^0,7·v^1,3 (plafonds petit / gros objet), poussée des gros objets
  // Petits objets
  grabReachSmall: 1.0,     // m autour du buste
  grabReachBig: 0.95,
  autoAimRange: 12,
  autoAimCone: 1.2,        // rad de part et d'autre du cap
  dragPrefer: 0.4,         // m : l'appui long préfère les très gros objets (table plutôt que chaise)
  grabLongPress: 0.3,      // s d'appui pour agripper un gros objet (table, piano)
  shoveVmax: 7,            // m/s donnés à un objet traîné par un geste de souris ample et rapide
  shoveJmax: 320,          // N·s max (un objet très lourd part moins vite)
  shoveRecoil: 0.35,       // part de la poussée encaissée par le pousseur
  shoveCost: 0.05,         // énergie par N·s
  refillTime: 12,          // s : les verres vides / cassés reviennent pleins à leur place

  // Poussée au clic (page de test)
  pushSmall: 40,
  pushBig: 260,
};

// f (Hz), z (amortissement relatif), max (N·m)
export const JOINTS = {
  neck:     { f: 1.25, z: 0.45, max: 45 },  // cou souple : la tête suit avec retard
  spine:    { f: 3.2, z: 0.75, max: 450 },  // colonne : souple, le buste suit le bassin avec un petit retard
  shoulder: { f: 0.9, z: 0.6, max: 55 },  // haut du corps lâche
  elbow:    { f: 0.9, z: 0.6, max: 28 },
  hip:      { f: 6.0, z: 0.9, max: 320 },   // jambe en l'air
  knee:     { f: 6.0, z: 0.9, max: 300 },
  ankle:    { f: 3.0, z: 1.0, max: 120 },
  kneeStance: { f: 3, z: 1.0, max: 300 },  // posture du genou d'appui (le gros du travail = force virtuelle)
};

export const GROUP = { STATIC: 1 << 0, BALL: 1 << 1, charBit: (i) => 1 << (2 + i) };
export const groups = (membership, filter) => (((membership & 0xffff) << 16) | (filter & 0xffff)) >>> 0;
