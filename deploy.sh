#!/usr/bin/env bash
# Envoie sur le serveur ce que le dépôt public ne contient pas.
#   ./deploy.sh config     → envoie la vraie config (config/*.json), lue par le conteneur à chaud
#   ./deploy.sh collector  → installe le collecteur (root) et sa tâche cron, après relecture du diff
#
# Le code, lui, ne passe pas par ici : le serveur suit la branche main du dépôt et se met
# à jour seul (voir « Déploiement » dans le README). APP_DIR est un clone de ce dépôt.
# Les valeurs propres au serveur sont dans deploy.env (non versionné, voir deploy.env.example).
set -euo pipefail

cd "$(dirname "$0")"

usage() { echo "Usage : $0 {config|collector}" >&2; exit 1; }
[[ "${1:-}" == "config" || "${1:-}" == "collector" ]] || usage

[[ -f deploy.env ]] || { echo "Il manque deploy.env (copier deploy.env.example)." >&2; exit 1; }
# shellcheck source=/dev/null
source deploy.env
: "${NAS:?NAS manquant dans deploy.env}" "${APP_DIR:?}" "${COLLECTOR:?}" "${PUBLIC_URL:?}"
BACKUP_TAG=${BACKUP_TAG:-backup}

# Les chemins finissent dans des commandes root : on n'accepte que des chemins absolus simples.
safe_path() { [[ "$2" =~ ^/[A-Za-z0-9._/-]+$ && "$2" != *..* ]] || { echo "$1 invalide : « $2 »" >&2; exit 1; }; }
safe_path APP_DIR "$APP_DIR"
safe_path COLLECTOR "$COLLECTOR"
[[ "$BACKUP_TAG" =~ ^[A-Za-z0-9_.-]{1,64}$ ]] || { echo "BACKUP_TAG invalide : « $BACKUP_TAG »" >&2; exit 1; }

# remote CMD ARG… : lance CMD sur le serveur, chaque argument protégé (printf %q).
# ssh -n : ne lit pas l'entrée standard (réservée à la confirmation). remote_stdin la transmet.
remote() { ssh -n "$NAS" "$(printf '%q ' "$@")"; }
remote_stdin() { ssh "$NAS" "$(printf '%q ' "$@")"; }

remote test -d "$APP_DIR/.git" || { echo "$APP_DIR n'est pas un clone du dépôt sur le serveur." >&2; exit 1; }

# Le .env du serveur est la seule source pour l'adresse d'écoute et le dossier de données.
remote sudo -n test -f "$APP_DIR/.env" || { echo "Il manque $APP_DIR/.env sur le serveur (voir .env.example)." >&2; exit 1; }
for v in BIND_ADDR COCKPIT_DATA_DIR EXPECTED_STOPPED; do
  remote sudo -n grep -q "^$v=" "$APP_DIR/.env" || { echo "$v manque dans $APP_DIR/.env (voir .env.example)." >&2; exit 1; }
done
DATA_DIR=$(remote sudo -n sed -n 's/^COCKPIT_DATA_DIR=//p' "$APP_DIR/.env" | tail -1)
safe_path COCKPIT_DATA_DIR "$DATA_DIR"

remote sudo -n mkdir -p "$DATA_DIR/host" "$DATA_DIR/state"
remote sudo -n chown 3000:3000 "$DATA_DIR/state"
# host/ (état du NAS, numéros de série…) : lisible par root et par le seul groupe du conteneur.
remote sudo -n chown root:3000 "$DATA_DIR/host"
remote sudo -n chmod 750 "$DATA_DIR/host"
remote sudo -n chmod 700 "$DATA_DIR/state"

if [[ "$1" == "config" ]]; then
  # Sans la vraie config, le serveur se rabattrait sur les exemples : on refuse d'envoyer.
  for f in services keywords todo-seed; do
    [[ -f "config/$f.json" ]] || { echo "Il manque config/$f.json (voir config/$f.example.json)." >&2; exit 1; }
    python3 -m json.tool "config/$f.json" >/dev/null || { echo "config/$f.json n'est pas du JSON valide." >&2; exit 1; }
  done
  OWNER=$(remote stat -c %U "$APP_DIR")
  GROUP=$(remote stat -c %G "$APP_DIR")
  for f in services keywords todo-seed; do
    remote_stdin sudo -n install -m 644 -o "$OWNER" -g "$GROUP" /dev/stdin "$APP_DIR/config/$f.json" <"config/$f.json"
  done
  # config/ est monté en lecture seule dans le conteneur : services et mots-clés sont relus à chaque
  # requête, rien à reconstruire. La todo de départ ne sert qu'au tout premier démarrage.
  echo "Config envoyée. cockpit : $PUBLIC_URL"
fi

if [[ "$1" == "collector" ]]; then
  # Installé depuis le clone du serveur, donc depuis le commit actuellement déployé. Il tourne en
  # root : on montre ce qui change par rapport à la copie installée et on demande confirmation.
  SRC="$APP_DIR/collector/cockpit-collector.py"
  if remote sudo -n test -f "$COLLECTOR" && remote sudo -n cmp -s "$COLLECTOR" "$SRC"; then
    echo "Le collecteur installé est déjà à jour."
  else
    if remote sudo -n test -f "$COLLECTOR"; then
      remote sudo -n diff -u "$COLLECTOR" "$SRC" || true
    else
      echo "Première installation : le collecteur ($SRC, commit $(remote git -C "$APP_DIR" rev-parse --short HEAD)) va tourner en root."
    fi
    answer=""
    read -r -p "Installer cette version en root sur le serveur ? [o/N] " answer || true
    [[ "$answer" == "o" || "$answer" == "O" ]] || { echo "Rien n'a été installé."; exit 1; }
    remote sudo -n install -d -o root -g root -m 700 "$(dirname "$COLLECTOR")"
    remote sudo -n install -o root -g root -m 700 "$SRC" "$COLLECTOR"
  fi

  # Tâche cron TrueNAS : créée si elle n'existe pas, mise à jour si la commande a changé.
  CMD=$(printf '%q ' python3 "$COLLECTOR" "$DATA_DIR/host/host.json" "$BACKUP_TAG")
  CMD=${CMD% }
  JOB=$(remote sudo -n midclt call cronjob.query '[["description","^","cockpit:"]]' | python3 -c 'import json,sys; j=json.load(sys.stdin); print(json.dumps({"id": j[0]["id"], "command": j[0]["command"]}) if j else "")')
  if [[ -z "$JOB" ]]; then
    PAYLOAD=$(python3 -c 'import json,sys; print(json.dumps({"user":"root","command":sys.argv[1],"description":"cockpit: collecte de l etat du NAS","schedule":{"minute":"*/5","hour":"*","dom":"*","month":"*","dow":"*"},"stdout":True,"stderr":False,"enabled":True}))' "$CMD")
    remote sudo -n midclt call cronjob.create "$PAYLOAD" >/dev/null
    echo "Tâche cron créée."
  elif [[ "$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["command"])' "$JOB")" != "$CMD" ]]; then
    ID=$(python3 -c 'import json,sys; print(json.loads(sys.argv[1])["id"])' "$JOB")
    remote sudo -n midclt call cronjob.update "$ID" "$(python3 -c 'import json,sys; print(json.dumps({"command": sys.argv[1]}))' "$CMD")" >/dev/null
    echo "Tâche cron mise à jour."
  fi
  remote sudo -n python3 "$COLLECTOR" "$DATA_DIR/host/host.json" "$BACKUP_TAG"
  echo "Collecteur installé (cron toutes les 5 min)."
fi
