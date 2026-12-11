#!/usr/bin/env bash
# Envoie sur le serveur ce que le dépôt public ne contient pas.
#   ./deploy.sh config     → envoie la vraie config (config/*.json), reconstruit et relance
#   ./deploy.sh collector  → installe le collecteur (root) et sa tâche cron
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

ssh "$NAS" "test -d $APP_DIR/.git" || {
  echo "$APP_DIR n'est pas un clone du dépôt sur le serveur." >&2
  exit 1
}

# Le .env du serveur est la seule source pour l'adresse d'écoute et le dossier de données.
ssh "$NAS" "sudo -n test -f $APP_DIR/.env" || {
  echo "Il manque $APP_DIR/.env sur le serveur (voir .env.example)." >&2
  exit 1
}
for v in BIND_ADDR COCKPIT_DATA_DIR EXPECTED_STOPPED; do
  ssh "$NAS" "sudo -n grep -q '^$v=' $APP_DIR/.env" || { echo "$v manque dans $APP_DIR/.env (voir .env.example)." >&2; exit 1; }
done
DATA_DIR=$(ssh "$NAS" "sudo -n sed -n 's/^COCKPIT_DATA_DIR=//p' $APP_DIR/.env" | tail -1)
[[ -n "$DATA_DIR" ]] || { echo "COCKPIT_DATA_DIR est vide dans $APP_DIR/.env." >&2; exit 1; }

ssh "$NAS" "sudo -n mkdir -p $DATA_DIR/host $DATA_DIR/state && sudo -n chown 3000:3000 $DATA_DIR/state && sudo -n chmod 700 $DATA_DIR/state"

if [[ "$1" == "config" ]]; then
  # Sans la vraie config, le serveur se rabattrait sur les exemples : on refuse d'envoyer.
  for f in services keywords todo-seed; do
    [[ -f "config/$f.json" ]] || { echo "Il manque config/$f.json (voir config/$f.example.json)." >&2; exit 1; }
    python3 -m json.tool "config/$f.json" >/dev/null || { echo "config/$f.json n'est pas du JSON valide." >&2; exit 1; }
  done
  OWNER=$(ssh "$NAS" "stat -c %U:%G $APP_DIR")
  for f in services keywords todo-seed; do
    ssh "$NAS" "sudo -n install -m 644 -o ${OWNER%:*} -g ${OWNER#*:} /dev/stdin $APP_DIR/config/$f.json" <"config/$f.json"
  done
  ssh "$NAS" "cd $APP_DIR && sudo -n docker compose up -d --build cockpit && sudo -n docker compose ps"
  echo "Config envoyée. cockpit : $PUBLIC_URL"
fi

if [[ "$1" == "collector" ]]; then
  # Installé depuis le clone du serveur, donc depuis le commit actuellement déployé.
  ssh "$NAS" "sudo -n install -d -o root -g root -m 700 $(dirname "$COLLECTOR") && sudo -n install -o root -g root -m 700 $APP_DIR/collector/cockpit-collector.py $COLLECTOR"
  CMD="python3 $COLLECTOR $DATA_DIR/host/host.json"
  ssh "$NAS" "sudo -n midclt call cronjob.query '[[\"description\",\"^\",\"cockpit:\"]]' | grep -q '\"id\"' || sudo -n midclt call cronjob.create '{\"user\":\"root\",\"command\":\"$CMD\",\"description\":\"cockpit: collecte de l etat du NAS\",\"schedule\":{\"minute\":\"*/5\",\"hour\":\"*\",\"dom\":\"*\",\"month\":\"*\",\"dow\":\"*\"},\"stdout\":true,\"stderr\":false,\"enabled\":true}' >/dev/null"
  ssh "$NAS" "sudo -n $CMD"
  echo "Collecteur installé (cron toutes les 5 min)."
fi
