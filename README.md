# cockpit

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/cockpit-dark.png">
  <img alt="cockpit : barre des chiffres clés, alertes, tuiles des services par catégorie et liste des conteneurs" src="docs/cockpit-light.png">
</picture>

<sub>Capture faite avec la configuration d'exemple et de fausses données.</sub>

Tableau de bord d'un homelab sous TrueNAS SCALE, écrit pour remplacer Homarr. Il tient sur une seule page :

- **en haut** : une barre avec les chiffres clés (conteneurs actifs, puissance électrique, température intérieure, remplissage du pool), une phrase qui résume l'état, puis **les alertes** (conteneurs en panne, pool ZFS dégradé, erreurs SMART ou CRC en hausse, absence de snapshots, sauvegarde en retard ou en échec, mises à jour) ;
- **les services**, tous visibles sans faire défiler : les tuiles de lien, avec l'état du conteneur derrière chacune (`config/services.json`) ;
- **les conteneurs** en dessous, les arrêtés masqués par défaut ;
- **une todo** persistante, derrière le bouton « À faire » de la barre du haut. Le texte d'une tâche se modifie directement : un clic dessus, Entrée ou un clic ailleurs enregistre, Échap annule.

Thème clair ou sombre : le bouton lune/soleil à droite de la recherche. Sans choix, le thème suit celui du système. Les icônes des services (`icon` dans `config/services.json`) sont des clés : `film`, `ticket`, `headphones`, `music`, `download`, `tv`, `reel`, `radar`, `telescope`, `snowflake`, `bolt`, `file`, `key`, `server`, `chart`, `shield`, `network`, `gauge`, `globe`, `flask`, `briefcase`, `brain` (liste dans `src/web/icons.tsx`). Une clé inconnue affiche la première lettre du nom.

Une page **CI** (bouton « CI » de la barre du haut, ou `/ci`) montre GitHub Actions pour tous les dépôts du compte : une carte par projet, avec l'exécution en cours s'il y en a une, sinon la dernière. Les exécutions en cours sont aussi reprises en haut de la page, sur toute la largeur. Les dépôts sont trouvés tout seuls, sauf les archivés et ceux qui n'ont jamais eu de CI. La page se met à jour toutes les 10 secondes, et un clic ouvre l'exécution sur GitHub.

Une **recherche** dans la barre du haut (raccourci `/` ou `Ctrl+K`) trouve services, conteneurs, tâches et alertes : la page s'estompe et les résultats s'affichent en grand au centre, à chaque touche. Entrée ouvre le service (ou le port local du conteneur), coche une tâche, ou ajoute le texte tapé à la todo. Elle s'appuie sur des mots-clés :

- `keywords` de chaque service dans `config/services.json` ;
- `config/keywords.json` pour les conteneurs, par nom de conteneur (`containers`) ou par projet compose sans le préfixe `ix-` (`projects`). Un conteneur hérite aussi du nom et des mots-clés du service qui pointe sur lui.

## Architecture

```
navigateur ──▶ cockpit (Node, Hono + React) ──▶ docker-reader ──▶ docker.sock (réseau interne)
                     │                     ├──▶ API énergie et climat (HTTP LAN)
                     │                     ├──▶ API GitHub (page CI, facultative)
                     │                     └──▶ /host/host.json (lecture seule)
                     └── /state (todo, historique CRC)

cron TrueNAS (root, */5) ──▶ cockpit-collector.py ──▶ host.json
```

## Sécurité

- **Conteneur sans privilège** : uid 3000, système de fichiers en lecture seule, `cap_drop: ALL`, `no-new-privileges`, mémoire et nombre de processus limités. La vraie config est montée en lecture seule, jamais copiée dans l'image.
- **Accès à Docker réduit au strict nécessaire.** Le cockpit ne parle jamais au socket Docker. Un second conteneur d'une centaine de lignes, sans dépendance, `docker-reader/reader.mjs`, est seul à y accéder. Il ne répond qu'à `GET /containers` et ne renvoie que les champs affichés : nom, image, état, santé, ports, projet compose, dates, code de sortie. Le cockpit, même compromis, ne peut donc lire ni les variables d'environnement des autres conteneurs, ni leurs journaux, ni leurs fichiers. Un simple proxy filtrant par URL ne suffirait pas : l'inspection d'un conteneur, utile pour la santé, renvoie aussi ses variables d'environnement.
- **Jeton GitHub en lecture seule.** La page CI a besoin d'un jeton pour voir les dépôts privés. Il reste dans le `.env` du serveur, n'est jamais envoyé au navigateur, et ne doit pouvoir que lire les exécutions.
- **Root sur l'hôte, à part.** Les infos qui demandent root (zpool, smartctl, midclt, journalctl) sont relevées par `collector/cockpit-collector.py`, installé dans un dossier root 700 (`COLLECTOR` dans `deploy.env`) et jamais automatiquement.
- **Connexion** : mot de passe haché en scrypt, comparaisons à temps constant, cookie `HttpOnly` et `SameSite=Strict` (préfixe `__Host-` en HTTPS), session de 7 jours révoquée côté serveur à la déconnexion. Le limiteur compte chaque tentative avant de vérifier le mot de passe : une rafale de requêtes parallèles ne passe pas plus de 5 essais.
- **Assistant** (facultatif) : un programme peut lire l'état et les alertes, ajouter et cocher des tâches, avec un jeton à lui (`Authorization: Bearer`). Il n'ouvre rien d'autre et ne supprime rien. Le `.env` n'en garde que l'empreinte (`ASSISTANT_TOKEN_SHA256`).
- **Requêtes** : corps limité à 16 Ko. Toute modification doit être du JSON (type exact) et venir de la page du cockpit (`Sec-Fetch-Site`, sinon `Origin`), ce qui bloque aussi un autre service servi sur la même adresse.
- **En-têtes** : CSP sans script inline, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`.

Le cockpit est fait pour un réseau local. Pour y accéder en HTTPS derrière un reverse proxy, mettre `COOKIE_SECURE=true`.

## Développement

```bash
npm install
cp .env.example .env   # puis remplir le hash et le secret, et pour le dev :
                       #   STATE_DIR=./data/state  HOST_STATUS_FILE=./data/host.json
npm run dev            # API sur :8080, interface Vite sur :5180
npm test
```

## Configuration

Les tuiles, les mots-clés de recherche et la todo de départ se lisent dans `config/` :

| Fichier | Rôle |
|---|---|
| `services.json` | tuiles de lien, groupées par catégorie |
| `keywords.json` | mots-clés des conteneurs pour la recherche |
| `todo-seed.json` | tâches créées au premier démarrage |

Ces fichiers décrivent un homelab réel : ils ne sont pas versionnés. Sans eux, cockpit lit les exemples `config/*.example.json`. Pour démarrer, copier les exemples et les adapter :

```bash
for f in services keywords todo-seed; do cp config/$f.example.json config/$f.json; done
```

### Page CI

Créer sur GitHub un jeton « fine-grained » (Settings → Developer settings → Fine-grained tokens) : accès à **tous les dépôts**, et une seule permission de dépôt, **Actions : Read-only** (GitHub ajoute « Metadata »). Le mettre dans `GITHUB_TOKEN` du `.env`, puis recréer le conteneur. Sans jeton, la page indique qu'elle n'est pas configurée et le reste fonctionne normalement.

## Déploiement

La CI (`.github/workflows/ci.yml`) tourne sur les runners hébergés par GitHub : typecheck, tests et build à chaque push et pull request. Elle ne déploie rien et n'a aucun accès au NAS.

Le serveur n'est pas joignable par GitHub : c'est lui qui vient chercher les mises à jour. Sur le serveur, le dossier de l'application est un clone de ce dépôt. Une tâche planifiée, hors du dépôt, surveille `main` chaque minute. Quand la branche avance, elle :

1. vérifie que le commit est signé par une clé de confiance. La liste des clés est rangée sur le serveur, pas sur GitHub : un compte GitHub compromis ne suffit pas à faire tourner du code sur le serveur ;
2. attend que la CI GitHub du commit soit verte ;
3. refuse tout changement de `docker-compose.yml` qui n'a pas été approuvé sur le serveur (un push ne peut pas donner plus de droits aux conteneurs, ni toucher au socket Docker). Compose est lancé avec ce seul fichier : un `compose.yaml` ou un fichier d'override ajouté au dépôt est ignoré ;
4. reconstruit le cockpit et son lecteur Docker, puis vérifie qu'il répond ;
5. revient à l'image précédente s'il ne répond pas.

Le collecteur tourne en root sur l'hôte : il n'est **jamais** installé automatiquement, la tâche signale seulement qu'il a changé. Le déploiement n'utilise ni token, ni runner, ni port ouvert.

Ce que le dépôt ne contient pas s'envoie depuis le poste de développement :

```bash
cp deploy.env.example deploy.env   # une fois : hôte SSH, dossiers, URL
./deploy.sh config     # envoie la vraie config (config/*.json), relue à chaud
./deploy.sh collector  # montre le diff du collecteur, puis l'installe (version déployée) avec sa tâche cron
```

`deploy.sh` refuse de partir sans `deploy.env` ni, pour `config`, la vraie config au format JSON valide. Le fichier `.env` du serveur (root 600, voir `.env.example`) contient le hash du mot de passe, le secret de session, l'adresse d'écoute (`BIND_ADDR`), le dossier de données (`COCKPIT_DATA_DIR`) et les conteneurs dont l'arrêt est normal (`EXPECTED_STOPPED`). Il ne quitte jamais le serveur, et `deploy.sh` s'arrête s'il manque une de ces trois dernières variables.

### Mot de passe oublié

Un lien de réinitialisation, valable une heure et une seule fois :

```bash
# sur le serveur ; l'URL de base en argument, sinon PUBLIC_URL, sinon http://localhost:8080
docker exec cockpit node dist/server/reset-link.js http://nas.local:8080
# → http://nas.local:8080/reset#<jeton>
```

Le lien ouvre un formulaire de nouveau mot de passe (12 caractères minimum). Le nouveau hash est enregistré dans `/state/password.json` et remplace celui du `.env`. Les sessions ouvertes avant le changement sont refusées, et le blocage des tentatives de connexion est levé.

Le limiteur (5 échecs par IP en 15 minutes) ne vit qu'en mémoire : relancer le conteneur (`docker restart cockpit`) le vide aussi.

Pour revenir au mot de passe du `.env` :

```bash
npm run hash-password   # demande le mot de passe sans l'afficher
# remplacer la ligne COCKPIT_PASSWORD_HASH dans le .env du serveur,
# remplacer aussi COCKPIT_SESSION_SECRET (openssl rand -hex 32) : sans password.json, les anciens
# cookies redeviendraient valides jusqu'à leur expiration,
# supprimer state/password.json dans le dossier de données, puis recréer le conteneur :
# docker compose up -d --force-recreate cockpit (dans le dossier de l'application)
```
