# BANJOS : mettre le jeu en ligne

Le jeu en ligne a besoin d'un **serveur de jeu**, une petite application Node.js. Ce serveur :

- sert la page du jeu ;
- gère les parties privées et les liens d'invitation ;
- fait tourner la physique et les règles pour tout le monde (autorité serveur).

Les joueurs ouvrent simplement l'adresse du serveur dans leur navigateur. Rien à installer de leur côté.

## Ce qu'il faut

- Le dossier du projet (celui qui contient `package.json`, `server/`, `shared/` et `client/`).
- Node.js 20 ou plus récent, uniquement si tu fais tourner le serveur toi-même.

## Option 1 : sur ton ordinateur (pour jouer à la maison ou tester)

```bash
npm ci            # installe les dépendances
npm run build     # fabrique la page du jeu (dist/index.html)
npm start         # lance le serveur sur le port 8080
```

Ouvre ensuite `http://localhost:8080` dans ton navigateur.

Tes amis sur le même réseau Wi-Fi peuvent utiliser l'adresse de ta machine, par exemple `http://192.168.1.20:8080`. Pour des amis éloignés, il faut un hébergement (options 2 et 3).

Pour changer le port : `PORT=3000 npm start`.

## Option 2 : hébergement gratuit sur Render (le plus simple)

Le plus rapide : le fichier `render.yaml` est fourni. Mets le dossier dans un dépôt GitHub, puis sur render.com choisis **New → Blueprint** et ce dépôt : tout est réglé (Docker, offre gratuite, contrôle de santé sur `/health`). Sinon, à la main :


1. Mets le dossier du projet dans un dépôt GitHub. Le dossier `node_modules` n'est pas nécessaire.
2. Sur render.com, choisis **New → Web Service**, puis ton dépôt.
3. Le fichier `Dockerfile` est détecté : garde **Docker** comme environnement. Sinon, choisis Node avec :
   - commande de build : `npm ci && npm run build`
   - commande de démarrage : `npm start`
4. Crée le service et attends la fin du déploiement. Render te donne une adresse du type `https://baffes-ivres.onrender.com`.
5. Ouvre cette adresse, clique sur **Jouer en ligne**, puis **Créer une partie privée**. Copie le lien d'invitation et envoie-le à tes amis.

À savoir : l'offre gratuite de Render met le serveur en veille après un moment sans visite. La première ouverture peut alors prendre environ une minute.

## Option 3 : Fly.io, Railway ou un serveur loué (VPS)

N'importe quel hébergeur qui accepte une image Docker ou une application Node avec WebSockets convient.

- Avec Docker : `docker build -t baffes . && docker run -p 8080:8080 baffes`
- Sur un VPS : `npm ci && npm run build && npm start`. Mets-le derrière un proxy HTTPS (Caddy ou Nginx) qui laisse passer les WebSockets sur `/ws`.

## Comment se passe une partie

- **L'hôte** crée la partie. Il reçoit un **code** et un **lien d'invitation** valable tant que la partie existe (elle se ferme après 30 minutes sans aucun joueur connecté).
- **Les amis** cliquent sur le lien. Ils arrivent dans le salon d'attente avec leur propre personnage, qu'ils peuvent personnaliser, puis cliquent sur **« Je suis prêt »**.
- **L'hôte** peut ajouter des IA (8 participants au maximum) et choisir leur difficulté. Il lance la série quand tout le monde est prêt.
- La série enchaîne **3 épreuves tirées au hasard parmi 7** : Dernier debout, Tir au pigeon, Roi de la colline, Quilles humaines, Diligence infernale, Lasso (cavaliers contre piétons) et Joute à la pioche (tournoi de duels, puis finale). Les scores et le podium s'affichent pour tous. À la fin, l'hôte peut relancer une série avec les mêmes joueurs ou revenir au salon d'attente.
- **En cas de déconnexion**, la page se reconnecte toute seule pendant environ 2 minutes. Recharger la page avec le même lien fonctionne aussi. Pendant l'absence, une IA joue à la place du joueur, qui retrouve son personnage en revenant.

## Charge du serveur

Une partie complète (8 participants plus le décor vivant) occupe environ un cœur de processeur à 60 % et envoie environ 80 Ko/s à chaque joueur.

Un petit serveur à 1 cœur accueille confortablement une partie à la fois. L'adresse `/health` affiche les parties en cours et leur temps de calcul par image : il doit rester sous 16 ms.

## Le jeu en solo

Le mode solo (série contre les IA), la personnalisation et la bagarre libre fonctionnent sans serveur, directement dans la page.

**La partie tourne chez l'hôte** (celui qui crée la partie), dans son navigateur, comme une partie solo. Le serveur ne fait que le salon d'attente et le relais des messages : environ 2 % d'un processeur, donc l'offre gratuite de Render suffit largement. Chaque invité reçoit 70 à 90 Ko/s ; l'hôte envoie autant (une seule fois, le serveur redistribue).

- L'hôte doit garder le jeu au premier plan (s'il change d'appli ou verrouille son téléphone, la partie se fige pour tout le monde).
- Si l'hôte quitte, la série s'arrête et tout le monde revient au salon (un autre joueur devient hôte).
- Le meilleur hôte : le téléphone ou l'ordinateur le plus puissant, en Wi-Fi.

## Imposer les épreuves (tests, soirées à thème)

Variable `MODES` : `MODES=diligence,lasso,joute npm start` joue toujours ces trois épreuves, dans cet ordre (noms : dm, pigeon, koth, quilles, diligence, lasso, joute).
