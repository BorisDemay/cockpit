# cockpit

Tableau de bord du homelab, qui remplace Homarr (même adresse : http://nas.local:8080). Il tient sur une seule page :

- **en haut** : une barre avec les chiffres clés (conteneurs actifs, puissance électrique, température intérieure, remplissage du pool), une phrase qui résume l'état, puis **les alertes** (conteneurs en panne, pool ZFS dégradé, erreurs SMART ou CRC en hausse, absence de snapshots, backup Vaultwarden en retard, mises à jour) ;
- **les services**, tous visibles sans faire défiler : les tuiles de lien, avec l'état du conteneur derrière chacune (`config/services.json`) ;
- **les conteneurs** en dessous, les arrêtés masqués par défaut ;
- **une todo** persistante, derrière le bouton « À faire » de la barre du haut. Le texte d'une tâche se modifie directement : un clic dessus, Entrée ou un clic ailleurs enregistre, Échap annule.

Thème clair ou sombre : le bouton lune/soleil à droite de la recherche. Sans choix, le thème suit celui du système. Les icônes des services (`icon` dans `config/services.json`) sont des clés : `film`, `ticket`, `headphones`, `music`, `download`, `tv`, `reel`, `radar`, `telescope`, `snowflake`, `bolt`, `file`, `key`, `server`, `chart`, `shield`, `network`, `gauge`, `globe`, `flask`, `briefcase`, `brain` (liste dans `src/web/icons.tsx`). Une clé inconnue affiche la première lettre du nom.

Une **recherche** dans la barre du haut (raccourci `/` ou `Ctrl+K`) trouve services, conteneurs, tâches et alertes : la page s'estompe et les résultats s'affichent en grand au centre, à chaque touche. Entrée ouvre le service (ou le port local du conteneur), coche une tâche, ou ajoute le texte tapé à la todo. Elle s'appuie sur des mots-clés :

- `keywords` de chaque service dans `config/services.json` ;
- `config/keywords.json` pour les conteneurs, par nom de conteneur (`containers`) ou par projet compose sans le préfixe `ix-` (`projects`). Un conteneur hérite aussi du nom et des mots-clés du service qui pointe sur lui.

## Architecture

```
navigateur ──▶ cockpit (Node, Hono + React) ──▶ docker-proxy ──▶ docker.sock (lecture seule, réseau interne)
                     │                     ├──▶ edf :8094, climat :8083 (HTTP LAN)
                     │                     └──▶ /host/host.json (lecture seule)
                     └── /state (todo, historique CRC)

cron TrueNAS (root, */5) ──▶ cockpit-collector.py ──▶ host.json
```

Le conteneur n'a aucun privilège : il tourne en uid 3000, avec un système de fichiers en lecture seule et `cap_drop: ALL`. Les infos qui demandent root (zpool, smartctl, midclt, journalctl) sont relevées par `collector/cockpit-collector.py`. Ce script est installé dans `/root/cockpit/` (root 700), jamais dans un dossier modifiable sans être root. Le proxy Docker n'autorise que la lecture des conteneurs : un POST ou l'accès aux images renvoie 403.

## Développement

```bash
npm install
cp .env.example .env   # puis remplir le hash et le secret
npm run dev            # API sur :8080, interface Vite sur :5180
npm test
```

## Déploiement

### Manuel

```bash
./deploy.sh            # envoie le code sur le NAS, reconstruit, relance
./deploy.sh collector  # installe aussi le collecteur et sa tâche cron
```

L'interface est servie sur http://nas.local:8080. Le fichier `.env` du NAS (`/srv/cockpit/.env`, root 600) contient le hash du mot de passe et le secret de session.

### Mot de passe oublié

Un lien de réinitialisation, valable une heure et une seule fois :

```bash
ssh admin@nas.local "sudo -n docker exec cockpit node dist/server/reset-link.js"
# → http://nas.local:8080/reset#<jeton>
```

Le lien ouvre un formulaire de nouveau mot de passe (12 caractères minimum). Le nouveau hash est enregistré dans `/state/password.json` et remplace celui du `.env`. Les sessions ouvertes avant le changement sont refusées, et le blocage des tentatives de connexion est levé.

Le limiteur (5 échecs par IP en 15 minutes) ne vit qu'en mémoire : relancer le conteneur (`sudo -n docker restart cockpit`) le vide aussi.

Pour revenir au mot de passe du `.env` :

```bash
npm run hash-password -- 'nouveau-mot-de-passe'
# remplacer la ligne COCKPIT_PASSWORD_HASH dans le .env du NAS,
# supprimer /srv/cockpit-data/state/password.json, puis relancer le workflow (ou ./deploy.sh)
```
