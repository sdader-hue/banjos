# BANJOS — baffes ivres au saloon

Jeu western en **active ragdoll** (personnages physiques motorisés) : bagarres entre ivrognes, série de mini-jeux, solo contre IA et multijoueur en ligne.
Three.js (rendu), Rapier 3D compat 0.21 (physique, déterministe), esbuild (un seul `dist/index.html` autonome), serveur Node + `ws`.

## Commandes

```bash
npm install
npm run build        # -> dist/index.html (tout est embarqué : code, polices, images, modèle .glb)
npm start            # serveur multijoueur + sert dist/ (port 8080) — voir GUIDE-SERVEUR.md
npm test             # suite de simulation (test/sim.test.mjs, ~36 vérifications, quelques-unes instables)
node test/<fichier>.mjs   # tests ciblés (voir plus bas)
```

## Organisation

- `shared/sim/` — simulation, partagée client / serveur
  - `world.js` : la `Sim` (monde Rapier, humains, objets, coups, projectiles, sous-pas `substepHooks`)
  - `humanoid.js` : le personnage active ragdoll (marche, équilibre, chute, bras, coups, coup de pied, siège)
  - `config.js` : `CFG`, tous les réglages du personnage (modifiables en jeu, panneau « Réglages (H) »)
  - `arenas.js` : arènes hors saloon (`bowling` = Quilles, `town` = Équilibre, `mine` = Train de la mine)
  - `minetrack.js` : tracé de la descente (d'après la D43) ; `minecart.js` : le wagonnet (contrôleur de véhicule Rapier, dégâts des roues, réglages `MINE`)
  - `bot.js` : IA de bagarre
- `shared/game/` — règles
  - `modes.js` : Dernier debout (`dm`), Roi de la colline (`koth`), Tir au pigeon (`pigeon`), création des manches, IA des modes, résultats immédiats (`resolveSkipped`)
  - `modes2.js` : Chaise musicale (`chairs`), Quilles humaines (`quilles`), Équilibre (`parkour`), Train de la mine (`mine`)
  - `series.js` : séries de 3 manches, primes WANTED (formules par mode)
- `client/` — `main.js` (rendu, caméra, commandes, réglages), `game.js` (menus, HUD, déroulé), `touch.js` (mobile), `net.js`, `audio.js`, `fx.js`, `models/` (modèles .glb)
- `server/server.mjs` — salon d'attente + relais (la partie tourne dans le navigateur de l'hôte : `shared/net/gamehost.js`)
- `tools/` — `export-mine-glb.mjs` (terrain de la mine en .glb), `wagonnet/` (wagonnet : .blend + scripts Blender)
- `test/` — tests et outils de mesure (Node, sans navigateur)

## Conventions

- Tout le texte du jeu, les commentaires et les rapports sont **en français**.
- Repère : Y vers le haut ; dans l'arène de la mine, le wagonnet a l'avant en +Z et la gauche en +X.
- Solo et en ligne : 3 épreuves tirées au hasard parmi 7 (voir « Version web finale » en bas) ; `MODES=…` côté serveur pour imposer.
- On mesure avant / après chaque changement de physique (chutes, réussites, temps) et on donne les chiffres.

## Wagonnet (Train de la mine)

- Modèle : `client/models/wagonnet-mine.glb`, source `tools/wagonnet/wagonnet.blend` (collection « wagonnet »).
- Hiérarchie attendue par le jeu (`client/main.js`, `buildCartViews`) :
  `wagonnet` > `caisse` (caisse_plancher, caisse_flanc_gauche, caisse_flanc_droit, caisse_avant, caisse_arriere, caisse_aileron, siege_banc),
  `essieux` (essieu_avant, essieu_arriere), `direction` (pivot = centre du volant, axe = colonne ; enfants direction_colonne, direction_volant),
  `roues` (roue_avant_gauche, roue_avant_droite, roue_arriere_gauche, roue_arriere_droite : nœud au centre de la roue, axe de rotation X ;
  enfants *_pneu, *_cerclage, *_moyeu), `reperes` (repere_siege, repere_suspension_*, repere_centre_gravite).
- Les dimensions physiques correspondantes sont dans `CART` (`shared/sim/minecart.js`) : à recaler si le modèle change (rayon et position des roues, hauteur du plancher, siège).
- Refaire le modèle : `blender -b --python tools/wagonnet/build_lowpoly.py -- source.blend tools/wagonnet/wagonnet.blend`
  puis `blender -b --python tools/wagonnet/export_glb.py -- tools/wagonnet/wagonnet.blend client/models/wagonnet-mine.glb` (ou `pip install bpy` et `python3` à la place de `blender -b --python`).

## Tests utiles

- `test/stability.mjs` (escaliers, petits objets, foule), `test/slope.mjs all 90` (pentes des Quilles), `test/kick.mjs`, `test/throwprev.mjs` (courbe de lancer)
- `test/quillesround.mjs` (manche de Quilles), `test/pkdbg.mjs <n> <graine>` (Équilibre), `test/grabrate.mjs`, `test/jumpgap.mjs`
- `test/minerace.mjs <graine>` (course de 8 IA), `test/minetune.mjs` (réglages du wagonnet, `P=clé=valeur`), `test/minejump.mjs`, `test/mineslaproll.mjs`
- `test/quickres.mjs` (résultats immédiats), `test/hostrelay.mjs [ia] [s]` (hôte Node + invité via le relais, avec `npm start` lancé)

## État (4 décembre 2026)

- (Historique) Au 4 décembre, plusieurs mini-jeux étaient solo seulement ; depuis la « Version web finale », les 7 épreuves du tirage marchent en ligne.
- Échecs connus de `npm test` : « grosse poussée » et « baffe chargée » font un peu moins tomber depuis le renfort des jambes ; « s'arrête vite » s'arrête un peu sec (2 cm).
- Quilles : la première quille qui touche le lanceur gagne, la manche s'arrête aussitôt (`round.instantEnd`).
- Sélection d'objets (`pickObject` dans world.js) : verre plein en priorité près du comptoir (`nearCounter`), gros mobilier en priorité ailleurs.
- Score d'un coup = dégâts x `CFG.scorePerDamage` (champ `score` des évènements `slap`) ; une poussée n'affiche plus de score. Killcam : score ≥ 300, 1,5 s après la précédente.
- Changements de direction : le buste tourne moins vite en sprint (`CFG.turnRateSprint`) ; mesure : `test/zigzag.mjs`.
- À faire : mini-jeu « Joute à la pioche » (cahier des charges reçu le 4 décembre : chevaux physiques, cavalier tenu en selle, pioche, duel en 3 rounds).
- Terrain de la mine en .glb : `tools/export-mine-glb.mjs` ; le joueur doit le retravailler (nœuds `chaussee`, `talus_*`, `axe_piste`, `rocher_*`, `tonneau_*`, `caisse_*`, `decor_*`, `collision_*`) — l'import du terrain retravaillé n'est pas encore écrit.

## Joute à la pioche (en cours, 4 décembre)
- Étape 1 faite : `shared/sim/horse.js` (cheval physique : tronc, encolure, tête, 4 jambes à 2 segments motorisées ; allures pas / trot / galop par oscillateur de phase ; appui virtuel, tronc tenu droit, virage à inertie limité par la vitesse, adhérence latérale ; chute au-delà de 42° ou d'un gros choc, relevé après 3,2 s), arène `joute` (arenas.js), mode atelier `shared/game/joute.js` (cavalier sur `sitOn` avec `straddle`), bouton « ATELIER : JOUTE À CHEVAL » dans l'écran solo. Pas dans ALL_MODES.
- Tests : test/horse.mjs, test/joute1.mjs, test/horseneck.mjs.
- À faire : main du cavalier agrippée + ancre du bassin, pioche (préparer / viser / relâcher), chocs cheval↔cheval et pioche (hitHorse), duel en 3 manches, décor de foire, sons.

## Décors low poly détaillés (4 décembre, soir)
- `client/scenery.js` : kit de décor visuel (un seul matériau à couleurs par sommet, fusionné avec le décor fixe) : rochers à facettes, mesas, montagnes enneigées, cactus, figuiers, buissons, herbes, arbres morts, sapins, troncs, crânes, virevoltants, tonneaux, caisses, foin, roues, abreuvoirs, barres d'attache, bancs, chariots (bâchés / foin), lampadaires, poteaux et fils télégraphiques, fanions, mâts, tentes, tribunes, château d'eau, éolienne, tombes, palissades, chevalement, cabanes, rails, wagonnets de minerai, cadres de soutènement, tableaux, bois de cerf, étagères, appliques, râtelier, et `house` (bâtiment western habillé : bardage, fenêtres à volets, porte, trottoir de planches, auvent, fronton, balcon, cheminée).
- Côté simulation, rien ne change : éléments de `sim.decor` (`{ kind, pos, yaw, ... }`), tirages aléatoires séparés (rng0(9xx)) ; colonnes `look: 'rock'` (rocher habillé dans sa boîte de collision) et `look: 'skip'` (bâtiment dessiné par `house`).
- Saloon : portes battantes supprimées (corps, cadre, rayon de lumière) ; à la place, tableau, appliques, étagère, fers à cheval.

## Train de la mine : mis de côté (4 décembre)
- Retiré de ALL_MODES (plus tiré au sort ni proposé). Code, tests et modèle du wagonnet conservés. À refaire plus tard d'après un fichier fourni par l'utilisateur.

## 5 décembre (nuit)
- Cheval plus souple (tronc, appui, jambes, encolure moins raides ; tangage, rebond, roulis accentués) et commandes lissées (inputTau, jerk, virage en S, ralentit seul dans les courbes serrées sans passer sous un bon trot).
- Tir au pigeon : tireur en vue subjective (client : fpvOn, tête masquée, meuble tenu transparent via setGhost), immobile à son poste (substepHook), meuble qui arrive dans les mains (pigeonHands, AMMO_DELAY 0,45 s), ménage des meubles tombés (AMMO_MAX). Plus de réserve au sol (refillAmmo n'est plus appelé).
- Quilles : lanceur en vue subjective ; déplacement latéral direct (input.lat → h._lat, latRail) avec calage auto devant le tonneau le plus proche.
- Chaise musicale : coups (poing / pied) permis à l'arrêt de la musique ; coup de puissance ≥ CHAIR_EJECT.power sur un assis non validé = éjection ragdoll (chairHits) ; place validée = intouchable (seatHeld). Chaises cinématiques, jamais déplacées.
- Saisie : portée des gros objets élargie (prioritaires) ; un meuble tenu ou saisi depuis moins de 0,8 s ne casse pas.
- Killcam d'objet lancé (client : throwKillcam, trajectoire anticipée 0,4 s) : suit l'objet au ralenti puis tourne autour de la victime ; seulement si le joueur lance ou reçoit.
- Bouton « Se relever » prioritaire dans tous les modes ; interface tactile compactée (CSS en fin de index.template.html), jauges en haut à gauche.
- En attente : lasso entre joueurs (points 10-11 d'un cahier des charges sur un mode à cheval) ; Joute : pioche, chocs, duel.

## Joute à la pioche : duel complet (5 décembre)
- `shared/game/joute.js` : prise du cavalier (main gauche → pommeau, ressort GRIP plafonné, perte au-delà de 0,42 m ; holdForce du siège 1500 avec prise / 820 sans), pioche cinématique qui suit la main droite (aucune collision : coups calculés), phases repos / prepa / frappe / retour, coup qui cherche la cible visée (haut : cavalier, bas : cheval), force = mEff x (vitesse du coup x (0,45 + 0,75 x préparation) + 0,22 x vitesse de croisement), zones tête / buste / bassin / cheval, désarçonnage au-delà de HIT_RIDER.eject, cheval secoué / à terre (shakeHorse dans horse.js), chocs cheval contre cheval.
- Lice centrale (arena `joute`, JOUTE.lane 0,75). Duel en 3 manches : prep (2,6 s) → charge → result (3,6 s) ; verdict judge() sans hasard. Fenêtre de lâcher efficace ≈ 0,15–0,4 s avant le croisement (test/joutewin.mjs). Aide « FRAPPE ! » à l'écran.
- `humanoid.stepArm` : `arm.override` ({ dir, el, g } ou { tw, g }) pour piloter un bras de l'extérieur.
- Entrées dédiées (non effacées par noFight) : input.pick, input.lasso, input.rope, input.tugSeq (et proto.cleanInput).

## Rodéo au lasso (5 décembre)
- `shared/game/lasso.js`, arena `rodeo` (rue de la joute sans lice). Boucle = vrai objet lancé (sans collision, capture à 0,5 m du buste / bassin / tête), corde = ressort plafonné (k 950, Fmax 1500 N) corne de selle ↔ buste, réaction sur le cheval et le cavalier, arrachage de la selle / chute au-delà de 650 N, vitesse de traîne limitée, ruptures (trop tendue, détendue, coincée, 14 s), vols de prise, se débattre (tugSeq) + saisir la corde (rope), remonter en selle près de son cheval (le cheval revient vers son cavalier).
- Points : capture 5, vol 6, traîne 3/s, libération 5. Boutons du menu solo : « JOUTE À LA PIOCHE (DUEL) », « RODÉO AU LASSO » (hors tirage au sort pour l'instant).
- Client : cordes et boucle qui tourne (updateRopes), courbe du lancer (lassoPreview), sons des événements joute / lasso.

## 5 décembre (matin) : « Attrape-moi au lasso », saut, joute
- Lasso refait : enclos de validation au centre (arenas CORRAL, décor « corral »), jusqu'à 3 prises à la fois (une corde et un anneau de selle par prise : SLOTS), une prise compte en arrivant dans l'enclos encore attachée (lassoValid), score = prises validées. Lancer : swingT 1,3 s, vitesse 7 → 17 m/s.
- Saut du cheval (horse.js) : input.jump (cart.jump côté client : Espace / bouton Saut), flexion 0,2 s, impulsion sur toutes les parties, vol jambes repliées, réception jugée sur la vitesse de chute et l'inclinaison (plus délicate à grande vitesse) : réception dure = pique du nez et ralentit ; très mauvaise = chute.
- Joute : direction moins sensible + tendance à aller droit + maintien doux dans le couloir + écart de la lice (jouteSteer, STEER) ; tactile : zone morte et réponse progressive pour les chevaux.
- Joute gore : gerbes de sang selon force et zone, plaies qui saignent, réactions plus fortes (vrille du buste), désarçonnage qui dépend aussi de l'équilibre (prise, inclinaison du cheval) ; démembrement (J > 118) : le bras le plus proche part en objet physique, bras invisible + jet de sang ; bras droit perdu = pioche lâchée, bras gauche perdu = plus de prise.
- Killcams : 4,2 s (objet lancé : 3,4 s après l'impact), ralenti 0,22 puis retour progressif sur 1,3 s, sortie de caméra en fondu (killOut), écart mini 3,5 s.
- Mobile : bandeau du mode en petit en haut à gauche (sans planche, une ligne), jauges en haut à droite.

## Joute v3 (vitesse, killcam systématique, ragdoll)
- Cheval : galop 13 m/s (≈12.5 mesuré, 45 km/h), accélération dégressive (accelTop), support « glide » en phase de suspension, foulée allongée avec la vitesse. Direction téléphone : userKFast 0.38.
- Killcam joute : `jouteKillcam(ev)` sur chaque 'jouteHit' (cavalier ou cheval), 3.2 s mini, prolongée jusqu'à l'immobilisation (7.5 s max), sortie douce 1.2 s + killOut.
- Ragdoll : gripHP (perte d'adhérence progressive), chute de tonus muscle, couples de rotation sur l'impact ; cheval : stagger/staggerK, jambes qui se plient au sol, shakeHorse avec couple de lacet ; chute du cheval → cavalier désarçonné après 0.7 s (pas de téléport), collisions cheval/cavalier coupées 0.45 s seulement.
- À surveiller : saut au grand galop (lasso) peut finir en chute.

## Lasso v2 (conduite fluide, enclos sans barrières)
- `Hs.cfg` : réglages par cheval (défaut HORSE). Le lasso utilise `LASSO_HORSE` (lasso.js), conduite NERVEUSE (demandé) : galop 11.5, accel 5.6, frein 8.5, jerk 9, entrées lissées 0.14 s, virage 2.3 rad/s au pas / 1.15 au galop (turnAcc 4.5, turnSmooth 6), grip 0.95, plafond d'adhérence turnGripCap 0.92. Mesures : 0→10.7 m/s en 4 s, arrêt depuis 11 m/s en ~1.5 s / 15 m.
- Jambes : en virage, pas plus courts à l'intérieur, plus longs à l'extérieur.
- Traîne : la corde tire sur le cheval surtout au centre de masse (plus de coup de lacet), secousse seulement au-delà de 1420 N.
- Enclos : plus aucune palissade, marquage au sol seul (disque de sable clair, cercle de chaux, pointillés, 8 flèches, ENCLOS peint). Validation si poitrine OU bassin du capturé dans le cercle. Les IA traversent l'enclos au galop.
- Tests : test/lassodrive.mjs (slalom + freinage, à-coups), test/lassoturn.mjs (virage franc).

## Crash de cheval (collision à pleine vitesse)
- horse.js : détection générique par vitesse horizontale perdue d'un coup (`_dvAcc`, fenêtre ~0.1 s) : > crashDv 4.2 m/s si le cheval allait à > crashV 5 m/s, ou > crashRam 6.5 (cheval percuté). Marche contre chevaux, façades, lice, gros obstacles, dans tous les modes.
- `crashHorse()` : culbute (tangage nez au sol + roulis + vrille aléatoires, ∝ vitesse), arrière-train qui décolle, jambes et encolure molles pendant 1.8 s (vrai ragdoll), relevé après 4.6 s. Cavalier catapulté (85 % au-dessus de 7 m/s, 45 % sinon) avec vrille, sinon il part avec le cheval. Hasard déterministe (mulberry sur temps + id).
- Event 'horseCrash' {hid, v, ejected, rider} → client : killcam `crash` (8 s max, cadre cheval + cavalier), hennissement, cri, poussière. `Hs.id` unique par cheval. placeHorse (joute) remet l'état de crash à zéro.
- Test : test/horsecrash.mjs (mur, face-à-face, galop libre sans faux positif).

## Joute v4 (aide au coup, ragdoll+, vitesse+)
- Aide au timing (joute.js stepPick) : état 'armé'. Relâcher trop tôt garde la pioche armée ; garder appuyé aussi : le coup part tout seul quand ttc ≤ PICK.autoT (0.24 s). Hors fenêtre (pas d'adversaire en approche), le coup part au relâcher.
- Visée : la pioche est tendue vers la position PRÉDITE de la cible au croisement (mouvement relatif, lead = ttc au départ du coup) → l'adversaire s'empale dessus. Portée de ciblage 3.4 m, zones élargies (hitPad 0.2), test balayé entre deux images.
- Mesure test/joutehuman.mjs (IA0 jouée comme un humain) : « garde » 10/12 coups portés, « tard » 7/12 (avant : ~1/10).
- Ragdoll+ : impulsions cavalier ×1.4, vrille ×1.9, seuils d'éjection abaissés (tête 58 / buste 68 / bassin 80), éjection = projection en l'air + vrille + membres qui battent ; `h.limpUntil` (humanoid) : tonus 0.08 forcé (corps de chiffon) 1.6 s après éjection. Cheval : chute dès J>95 avec bascule du côté du coup, chute molle (crashed) sur gros coup.
- Vitesse : galop 15.5 (≈15 m/s mesuré, 54 km/h), accel 4.9, throttleRate 5 ; galop dès ~7 m/s.
- UI : bouton « Armée ! », aide « le coup part tout seul au croisement ».

## Lasso v3 : CAVALIERS CONTRE PIÉTONS (équipes asymétriques)
- lasso.js réécrit. Rôles : nR = round(n/4) cavaliers (2 contre 6 à 8 joueurs), le reste à pied. Rotation des rôles par manche de série (`round.mi`, ajouté à roundSpec/createRound). rec.team = 'cav' | 'pied'.
- Cavaliers : cheval LASSO_HORSE + lasso (3 cordes max, nouveau lasso à chaque prise). Ne capturent que les piétons en jeu. Prise ramenée dans l'enclos = prisonnier validé → r.out, envoyé à la PRISON (trottoir z≈-10.4, respawn 1.4 s après, seul « téléport », hors-jeu).
- Piétons : pioche (makePick/pickPoint exportés de joute.js), `stepFootPick` : maintenir = armer, relâcher = frappe vers `footTarget` (cavalier si on vise haut / s'il est à terre, sinon cheval). J = PICK.mEff·footK(0.5)·(vitesse du fer·(0.45+0.75c) + 0.3·vitesse de rapprochement). Corde tranchée si le fer passe à < 0.32 m du segment (sauvetage).
- TEAM_HIT : cavalier en selle = jauge d'équilibre (wobble 175, regen 0.22/s), éjection si J > seuil·(0.55+0.45·équilibre) ou jauge vide ; au sol : hp −0.32·J → KO définitif (h.dead). Cheval : jauge H.bank (+J, −55/s), tombe si J > 120 ou bank > 270. Cheval qui tombe → cavalier au sol avec lui.
- Charges (`chargeCheck`) : piéton dans la boîte du cheval + vitesse relative > 2.4 → projection dv = vn·(0.78+0.45·face) + vertical, vrille, chute si dv > 3.4 ; le cheval perd un peu de vitesse, titube au-delà de 8.5 m/s.
- Fin : temps (180 s), tous les piétons prisonniers, ou tous les cavaliers KO. Au temps : prisonniers validés contre KO × (piétons/cavaliers). Score individuel = 100 si équipe gagnante (50 égalité) + contribution.
- IA : cavaliers préfèrent les piétons isolés, s'arrachent au galop si encerclés ; piétons esquivent (proba B.dodge), tranchent les cordes, max 3 collés au même cavalier.
- Client : entrées par rôle (pick / lasso / se débattre même au sol), boutons, HUD d'équipe (lassoGoal), killcams `lassoKillcam` (charge, gros coup, cheval à terre, KO), décor PRISON. Solo : 1 + 7 IA.
- Test : test/lassoteam.mjs [graines] [nb joueurs] (graines 3, 5 : manches complètes de 180 s, cavaliers vainqueurs 3-0 et 2-0, 41-48 charges, 5-11 cordes tranchées, 1-9 éjections). Ancien test/lasso1.mjs supprimé.

## Lasso v3.1 : plusieurs prises à la fois
- Bug corrigé : traîner une prise au galop tendait la corde au max en continu → rupture « trop tendue » dès qu'on partait chercher une 2e prise. Maintenant la rupture par tension exige aussi un étirement > L + 4.5 m pendant 0.6 s. Corde plus raide (k 1300, Fmax 1700).
- « Coincée » : le rayon ignore le sol (point d'impact > 0.3 m), ne compte que si la corde est tendue (F > 250) ET la prise immobile (< 1.2 m/s), pendant 3 s.
- IA cavalier : enchaîne les prises (cible à < 26 m) et rentre avec 2, parfois 3 prises (B.greed), ou si une prise est tenue depuis 14 s ; évite les piétons plaqués contre les maisons.
- Client : toast « Prise ! n/3 : nouveau lasso prêt ».
- Test : test/lassomulti.mjs (1 cavalier, 3 piétons proches : 3 prises en 5 s, ramenées et validées ensemble).

## Lasso v3.2 : corde résistante, killcams centrées sur le joueur
- Corde : rupture par tension seulement si étirée > L + 7 m pendant 1 s ; détendue 6 s ; coincée 5 s ; durée max 60 s.
- Se débattre plus dur : +0.026 par appui, −0.06/s, corde tenue +0.015/s (≈ 14 s de matraquage à 5 appuis/s).
- Trancher : fer à < 0.2 m de la corde, pioche armée ≥ 0.6, et 3 coups (cap.hp = FPICK.ropeHP ; event 'ropeHit' → toast « s'effiloche »).
- Killcams : lassoKillcam et crashKillcam seulement si le joueur est la victime / l'auteur (ou à < 4 m d'un crash de cheval). Plus aucune killcam entre IA.
- Mesure lassoteam graines 5 et 7 : cavaliers capturent les 6 piétons (86 s et 158 s), 3 et 6 cordes tranchées. (Si trop dur pour les piétons : ropeHP 2.)

## Lasso v4 : nouvelles règles + enclos à bétail dans le désert
- Règles : cavaliers = capturer le plus possible dans le temps (180 s) ; piétons = les faire tomber. Un cavalier qui n'est plus en selle (désarçonné, cheval à terre, crash, délogé) est éliminé (`riderDown`, plus de remontée, plus de KO). Fin quand tous les cavaliers sont tombés (victoire piétons) ou au temps (victoire cavaliers).
- Capture validée : le piéton revient en jeu (respawn 1.4 s après à un bout du parc, le plus loin des cavaliers, intouchable 2.5 s). Prison supprimée.
- Lasso : catchR 1.0 (boucle visuelle rayon 0.6).
- Chutes plus faciles : TEAM_HIT eject 70/66/76 × (0.55+0.45·équilibre), wobble 150, regen 0.2, cheval tombe à J>100 ou jauge > 230 (−48/s) ; footK 0.58 ; IA piétonnes ×0.72 (botK) pour que les parties contre IA durent.
- Cheval du lasso plus stable face à la cohue : fallTilt 68, upright 4200/640, crash 6 m/s (au-dessus de 6.5 m/s), percuter un piéton ne compte pas comme crash (H.noCrashUntil). Selle : holdForce 1500, ejectErr 0.5.
- Arène 'rodeo' = RANCH (arenas.js) : parc 76 × 48 m, clôture de piquets (décor 'fence') + mur invisible 1.25 m ; enclos de validation marqué au centre ; dehors : rochers, saguaros, figuiers, buissons, arbres morts, crânes, virevoltants, maison de ranch, cabane, château d'eau, éolienne, charrette, abreuvoirs, mesas. IA cavaliers évitent la clôture (anticipation 1.3 s).
- Mesures lassoteam (graines 3-13) : parties de 46 s à 180 s, victoires partagées, jusqu'à 10-15 captures.

## Lasso v4.1 (prise en main, réapparitions, caméra piéton, sol, chutes)
- LASSO_HORSE très réactif : accel 6.5, frein 15 (brakeRate 22, jerk 22), entrées 0.07 s, virage 3.2 rad/s au pas / 1.75 au galop (turnAcc 9, turnSmooth 12), grip 1.25, yaw 5200/900. Mesures (test/lassodrive, lassoturn, désormais dans la rue 'joute' car le ranch est clos) : 0→10.5 m/s en 3 s, 10→0 m/s en ~1.5 s / 10 m, 90 % du virage en 0.77 s. Tactile : courbe de direction puissance 1.25 (au lieu de 1.8) en lasso.
- Réapparition des capturés : 20 emplacements (x ±22/±30, z −15..15), score = loin des cavaliers + loin des autres joueurs − emplacement utilisé < 6 s, + décalage aléatoire.
- Caméra piéton (lasso) : cible +0.55 m, tangage ramené vers 0.1 (plus à plat), distance ≥ 4.4 → on voit loin. Cavalier : inchangé.
- Sol du ranch : une seule dalle 4 cm (plus de taches superposées qui scintillaient), enclos à 4.5/7 cm, panneau ENCLOS à 10 cm.
- Chutes : eject 54/52/62, wobble 105, regen 0.14, cheval J>85 ou jauge >185 (−40/s). IA piétonnes botK 0.6 (un joueur frappe ~1.7× plus fort qu'une IA).

## Quilles : caméra coureur, saut, lanceur tactile
- Coureur : caméra haute (+0.7 m) et à plat (tangage −0.06), recentrée vers le haut de la piste (camYaw π) quand on ne la touche pas, distance ≥ 4.2 → on voit le lanceur et les tonneaux arriver.
- Saut : vérifié par test/qjump.mjs — pieds jusqu'à ~1 m du sol ; un tonneau à 6–10.5 m/s passe dessous si on saute 2.2–3 m avant (trop tard, 1.6 m : il bute dans les jambes). Bouton Saut déjà présent en tactile.
- Lanceur (vue subjective) : le joystick tactile gauche/droite alimente maintenant `inp.lat` (avant : seulement les touches Q/D → impossible de se décaler au doigt) ; la caméra reste frontale (le joystick ne la fait plus tourner).

## Lasso v5 (zones sensibles, remonter, pioche lancée) + Quilles tactile + boutons
- ZONE_BONUS (lasso.js) : J × 1.4 tête du cavalier, × 1.15 buste, × 1.55 tête/encolure du cheval (il se cabre : stagger fort), × 1.75 jambes du cheval (L.up/L.lo ; seuil de chute × 0.62, il pique du nez). Les coups ont `sub` dans les events (zone fine).
- Cavalier tombé : −14 santé (fallDmg), peut remonter (debout, à < 1.9 m de son cheval debout, 0.7 s ; remonter ne soigne pas). KO (santé ≤ 0, coups au sol 0.32·J) = éliminé. Fin : tous les cavaliers KO. Event 'riderFall'.
- Pioche lancée (THROW) : clic droit / E / bouton « Lancer » ; visée aidée vers le cavalier dans un cône de 0.6 rad à < 22 m (tir tendu, cible en mouvement), sinon droit devant. Projectile dynamique (collision sol/clôture seulement), choc calculé = 3.3 × vitesse relative (× botK pour les IA), mêmes zones. Ramassée en passant dessus (< 1.4 m), ou revient seule après 7 s. Input réseau `pickThrow` ajouté à proto. IA : lancent parfois de 5 à 15 m, puis vont la ramasser.
- Bug corrigé (humanoid) : la « grande chute » (dropDamage) ignorait noFallDmg.
- `h.sprintFloor` (humanoid) : le sprint s'arrête à ce seuil d'énergie (32 en Quilles et pour les piétons du lasso). Avant : sprint jusqu'à 0 → muscles qui lâchent → chute « low » (test/qsprint.mjs : 1–3 chutes → 0).
- Tactile : saut gardé 0.35 s après un appui bref (jumpBufT) ; jumpTap remis à zéro dans touchTick. Bouton Saut grisé sans énergie.
- Boutons tactiles : placement par emplacements (touch.js) : bouton principal dans le coin (88 px), les autres même taille (64 px, avec libellé) en arc régulier, ordre attack, jump, grab, kick, run ; sans bouton principal, le premier prend le coin. HUD lasso tactile : séparateur « · » (.tsep).

## Tir au pigeon : caméra des cibles
- Côté pigeon (cible, debout, hors killcam) : caméra bloquée face au balcon — lacet recalé (8/s) sur la direction balcon → joueur (milieu des tireurs encore debout), tangage −0.1, cible +0.8 m : on voit les tireurs et les meubles partir. Le joystick tactile ne fait plus tourner la caméra en pigeon.

## Lasso : chutes un peu moins faciles ; Pigeon tireur tactile
- TEAM_HIT : eject 60/58/68, wobble 125, regen 0.18, cheval J>96 ou jauge > 215 (−46/s) ; ZONE_BONUS tête 1.3, buste 1.1, tête cheval 1.4, jambes 1.5 (seuil × 0.72 jambes, × 0.85 tête). lassoteam graines 3,5,7,11 : 3 victoires cavaliers au temps, 1 victoire piétons (151 s).
- Pigeon : le joystick tactile refait tourner la visée du tireur (la caméra n'est bloquée que pour les cibles).

## Lustres qui tombent (saloon, surtout Tir au pigeon)
- world.js checkProjectiles : un objet lancé (≥ 0.8 kg) qui passe à < 0.8 m du centre d'un lustre (±0.45 m en hauteur) avec masse × vitesse relative ≥ 9 casse la corde (removeImpulseJoint, rope.cut). Le lustre (14 kg) devient projectile au crédit du lanceur (thrown.by) pendant 2.5 s. Event 'chandelierFall' (son, éclats, toast). Corde cachée côté client. Test : test/lustre.mjs (chaise 6 kg à 9 m/s : décroché en 0.24 s).

## Pioche lancée visée (comme le Tir au pigeon) ; joystick 2 axes en vue subjective
- Joueur piéton : maintenir « Lancer » (clic droit / E / bouton) = vue à la première personne (fpvOn, comme le tireur du Tir au pigeon) + trajectoire en pointillés (`pickPreview` → `pickThrowAim`, même calcul que le vrai lancer), bras armé ; glisser le même doigt sur le bouton (aimDragGrab) ou le joystick pour viser ; relâcher = lancer. Direction = caméra (inp.throwPitch = −camPitch, + loft 0.06). Plus d'aide à la visée pour le joueur ; les IA gardent leur tir calculé.
- Le centre de gravité de la pioche part du point visé ; le choc se juge sur sa course (worldCom + balayage + petite anticipation), zone retenue = la plus « profonde » (marge +0.2 m) : la tête n'est plus masquée par le buste.
- Pioche lancée en pleine tête : le cavalier vide les étriers ; la tête/encolure du cheval : le cheval s'écroule. test/pickthrow.mjs : tête cavalier → éjecté ; tête cheval → cheval à terre ; buste → éjecté (J61).
- Tactile, vue subjective (tireur pigeon, pioche visée) : le joystick vise dans les deux sens (gauche/droite et haut/bas).

## Pioche lancée : visée semi-automatique
- `pickThrowAim(h, sim, round)` : si le viseur (direction de la caméra, sans la cloche) est à moins de THROW.lock = 0.14 rad (~8°) de la tête ou du buste d'un cavalier ou de la tête d'un cheval (< 22 m), le lancer se cale dessus (tir tendu calculé, cible en mouvement relatif). Sinon, il part là où l'on vise. Trajectoire affichée verte quand c'est calé + message « Visée calée sur… ».
- test/pickthrow.mjs : viseur à 0.05–0.08 rad de la cible → touche (tête cavalier : éjecté ; tête cheval : cheval à terre) ; à 0.35 rad → rien.

## Pioche lancée : vue large + accroche de cible
- Plus de vue subjective pour viser la pioche (perturbant) : on garde la caméra large du piéton. Maintenir « Lancer » = bras armé + trajectoire en pointillés ; relâcher = lancer.
- Accroche (pickThrowAim) : seulement d'après la direction gauche/droite de la caméra, cône THROW.lock = 0.3 rad (~17°), < 22 m. Cavalier en selle → sa tête (caméra très plongeante, aimPitch < −0.2 → tête du cheval) ; cavalier à pied → buste. Cible accrochée : trajectoire verte + anneau vert pulsant autour de la tête visée (lockRing) + message.
- test/pickmoving.mjs (cavalier au galop en travers, viseur à ±0.25 rad, 6–14 m) : 9/10 touchés, 9/10 chutes.

## Diligence infernale (mode `diligence`, arène `canyon`)
- Fichiers : shared/sim/canyonrun.js (piste du canyon : RUN, runX/runY/runW, sauts, ravin + pont, falaise, raccourcis, piliers, arches, mine, épaves, panneaux, tonneaux/caisses/barrières), shared/game/diligence.js (diligence destructible, attelage, règles, IA). Test : test/diligence.mjs N seed T (env DRV, HV : traces conducteur / chevaux).
- Diligence : caisse composée (plancher, planches, montants, toit, essieu arrière), banc fixé, avant-train pivotant (révolute Y ±0.62), 4 roues (révolute X). Dégâts localisés : fêlure (recoloration, event propRefresh → le client reconstruit la vue) puis arrachage (débris). HP : planche 48, montant 65, toit 80, essieu 140, avant 120, roue 105.
- Attelage : 2 vrais chevaux, timon = ressort (k 3200, c 700, Fmax 5200) ; stabilisateur de roulis (rollK 9000, rollD 1300).
- Fin immédiate : arrivée (cocher), tous les cavaliers éliminés (cocher) ; 2 roues arrachées, caisse < 30 %, renversée 2.5 s, conducteur KO / tombé dans le ravin / 30 s sans remonter, deux chevaux à terre, chute au ravin, temps (cavaliers).
- Cavaliers : RIDER_HORSE (galop 13.3, crashDv 6.8), 3 vies (remis en selle 3.5 s après une chute, un peu en arrière, hors pont/pilier), pas de crash pendant les 7 premières secondes, selle ferme (ejectErr 0.85). Joueur : bouton Pioche maintenu → frappe automatique dès qu'une cible est à portée.
- Conducteur : dégâts assis 0.16·J, éjection si J > 72·(0.55+0.45·équilibre), équilibre −J/190 par coup, +0.15/s. Remonte sur le banc à < 4 m quand la diligence est quasi arrêtée.
- IA : conducteur (anticipation 9+1.1·v, contourne piliers côté large, rochers, ralentit au pont) ; poursuivants (raccourcis, flanc alterné, jamais devant l'attelage, espacement entre eux, évitement rochers/piliers selon la trajectoire réelle).
- Garde-corps physiques invisibles sur le pont. Bilan 8 manches IA (1 conducteur + 3 cavaliers) : 5 arrivées, 2 renversements, 1 caisse effondrée.
- Client : caméra conducteur haute (≥ 7.6 m + vitesse), spectateur = suit la diligence, poussière (sprites, indépendante de FX_ON), sons bois/métal, killcams joueur seulement, HUD (arrivée %, roues, caisse, chevaux, vies), solo « DILIGENCE INFERNALE (4 MANCHES) » (1 joueur + 3 IA, le conducteur tourne).
- horse.js : airT ignoré si le corps est près du sol (faux « en l'air » au grand galop). test/horsecrash « galop libre » joué dans la rue 'joute' (le ranch est clos).

### Diligence : retours après la 1re version
- Départ lancé : tout ce qui est dynamique au départ part à 7 m/s (roues en rotation, vWant des chevaux) ; les cavaliers ne peuvent frapper qu'après 7 s (event dilGo → toast « À l'attaque ! »). Attelage plus réactif (turnGallop 0.8, turnAcc 4.5, turnSmooth 8, inputTau 0.1).
- Parois : pied en talus lisse (1.1 m sur 3.5 m, bruit seulement au-delà de 3 m) + glissières invisibles (cuboïdes 0.25×1.3×0.95 tous les 1.6 m, friction 0.02) à runW+0.7. Ouvertes au précipice/ravin ; à l'entrée des raccourcis, barrière « diligence seulement » (groupes 1<<15|1<<14 ; les chevaux de l'attelage ont aussi le bit 1<<15) : les cavaliers passent, l'attelage non.
- Bosses arrondies (montée sm sur 10 m, descente sm sur 7 m) + stabilisateur de tangage (pitchK 7000, pitchD 1400) relatif à la pente de la piste : plus de « soleil ».
- Pont : demi-largeur 2.5 (−20 %), poteaux et garde-corps sur le bord du tablier ; tablier physique (cuboïdes) exactement à la largeur des planches, le terrain tombe dans le ravin sur toute la largeur.
- Chevaux de l'attelage plus solides : hp −0.42·J, chute si J > 140 (corps) / 112 (tête) / 100 (jambe), bank 285, crashDv 8.5.
- Cavaliers IA : plus de raccourcis (globalThis.BOT_CUTS pour les réactiver), départ 4 m derrière, rattrapage (+1.6 m/s si > 12 m derrière), cibles roue ×3, coup « aimanté » en fin d'élan si la cible reste à < 3.4 m. Le conducteur ne peut s'asseoir que sur son banc.
- Bilan 8 manches IA : 3 arrivées, 2× deux roues arrachées, caisse effondrée, renversée, conducteur assommé ; aucun cheval d'attelage à terre.

### Lasso : IA piétonne calmée (retour joueur : désarçonné avant même d'avoir commencé)
- BOT_THROW (lasso.js) : pas de lancer de pioche IA avant 12 s, un seul lancer à la fois dans tout le groupe (écart 3.5 s), chaque piéton attend 9–14 s avant de relancer, probabilité 0.14/s, erreur de visée ±0.2 rad en cap et ±0.07 en hauteur (hasard déterministe hrand).
- Corps à corps IA : pas avant 6 s (BOT_THROW.melee), cadence 2.5/s au lieu de 6, FPICK.maxOn 2 (au lieu de 3), botK 0.5.
- test/lassohuman.mjs graines [durée] (env IDLE : cavalier immobile, OLD : anciens réglages) : cavalier joueur immobile 25 s → 0 chute (avant : chute à 3.7 / 9.4 / 17.7 s) ; en mouvement 60 s → 0 à 1 chute, 0 à 2 lancers IA par minute (avant 5 à 16).

## Version web finale : 7 épreuves, en ligne
- Tirage (solo et en ligne) : 3 épreuves parmi ALL_MODES = dm, pigeon, koth, quilles, diligence, lasso, joute (drawModes dans modes.js). Chaise musicale et Parkour sortis du tirage (code conservé). Menu solo : entraînement rapide Joute / Lasso / Diligence (3 manches).
- Joute en tournoi (joute.js) : paires 2 par 2 (impair : le dernier défie le premier), 3 charges max si ≤ 2 duels sinon 2, puis grande finale entre les deux meilleurs. 2 chevaux réutilisés (round.horses), pioches créées/retirées à chaque duel, spectateurs dans les tribunes (lockT Infinity), caméra spectateur sur la lice. Score : duels gagnés ×12, charges ×4, finale +15, plus beau coup. test/jouteduels.mjs [n,…].
- En ligne :
  - serveur : arène par mode (ARENA_OF), tirage drawModes(3), MODES=… pour imposer ; round.crowd absent sur les grandes cartes ; botInit (réglages IA de chaque joueur, pour remplacer un déconnecté).
  - protocole v2 : unité des positions dans l'en-tête (1 mm au saloon, 2 cm sur les grandes cartes : ±655 m) ; roundSummary.ex = état propre au mode (shared/net/modenet.js : cordes et prises du lasso, duel en cours, dégâts de la diligence, phases de pioche, allure des chevaux) ; propRefresh porte l'aspect des pièces cassées (colsState).
  - client : seat affiché depuis netSeated (h.seat = { net: true }, neutralisé si la simulation recalcule) ; HUD : myRec() par identifiant réseau (avant : le bandeau d'un invité montrait l'hôte) ; poussière calculée sur les positions.
  - Diligence : dégâts des cavaliers × √(3 / nb cavaliers) (7 cavaliers contre 1 cocher : fin vers 50 s).
- Testé : serveur local + 2 téléphones simulés (shots/online.py) sur Diligence, Lasso, Joute (5–6 participants), Quilles, Dernier debout. 8 participants dans le canyon : ≈ 10 ms/image serveur, 70–90 Ko/s par joueur. render.yaml fourni (Render, Docker, offre gratuite).

## En ligne : la partie tourne chez l'hôte (9 décembre)
- Constat sur Render gratuit (0,1 processeur) : une partie demande ≈ 11 ms de calcul par image de 16,7 ms → jeu ~7× trop lent (« 1 image/s »), salles abandonnées qui continuaient avec des IA et saturaient tout, redémarrage du serveur (gel du lasso). Le solo, lui, tourne bien sur téléphone.
- `shared/net/gamehost.js` (GameHost) : l'ancienne logique de salle du serveur (série, manches, IA de remplacement, instantanés), exécutée dans le navigateur de l'hôte (main.js `hostStart`, boucle 60 images/s). L'hôte s'affiche lui-même par le chemin « en ligne » (boucle locale : mêmes messages que les invités). NetClient.send : chez l'hôte, input / next / again / lobby vont directement à GameHost.
- server.mjs = salon + relais : 'hostStart' à l'hôte au lancement ; 'relay' {to?, s} de l'hôte → invités ; binaire de l'hôte → invités ; 'input' d'un invité → hôte (cleanInput) ; 'resync' → hôte quand un joueur revient ; hôte parti en pleine série → retour au salon.
- Mesures (test/hostrelay.mjs, 1 + 6 IA, saloon) : invité 20 instantanés/s, ~72 Ko/s ; serveur ≈ 2 % CPU.
- Joute : le spectateur suit un jouteur (caméra derrière lui, on change à chaque charge) au lieu d'une vue fixe au milieu de la lice.

## 9 décembre (soir) : composition des séries, chutes à pied, canyon, lancers
- Composition choisie : `fillModes(sel)` (modes.js, cases '?' tirées parmi les épreuves libres). Solo : chaque carte d'épreuve cache un menu déroulant natif (Au hasard + 7 épreuves), mémorisé dans prefs.soloModes. En ligne : l'hôte choisit 3 cases dans le salon (`cfg.modes`, validé par le serveur, transmis dans hostStart ; MODES=… garde la priorité).
- Chutes à pied sans coup : `CFG.calmAfterHit` 1.5 s — sans coup reçu (lastImpact J > 20) : basculement à fallTilt + calmTiltBonus (70°), accroupi trop bas × calmLowT 1.8 en durée et × calmLowK 0.8 en hauteur, perte de contrôle d'une bousculade × calmShoveK 0.35. Hauteur jugée depuis les pieds quand le bassin passe au-dessus d'une table / chaise. Marche de la scène sur toute la largeur (rebord de 40 cm où l'on se coinçait).
  Mesure test/footfalls.mjs (joystick façon téléphone, 12 × 60 s) : chutes sans coup 19 → 4 ; npm test 36/36.
- Canyon : raccourcis praticables (sol interpolé entre les vrais points d'entrée/sortie, pente max 0.26 m/m au lieu de 1.5) ; pont : garde-corps, poteaux et main courante sur le bord du tablier.
- Lancers en ligne : visée par rayon Three.js (le monde de l'invité n'est jamais simulé, castRay Rapier ne voyait rien) ; cible hors de portée → lancer dans l'axe de la caméra au lieu d'une cloche à pleine vitesse.
