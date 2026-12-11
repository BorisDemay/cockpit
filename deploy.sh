#!/usr/bin/env bash
# Déploie cockpit sur le serveur depuis ce poste.
#   ./deploy.sh            → envoie le code et la config, reconstruit et relance
#   ./deploy.sh collector  → installe aussi le collecteur (root) et sa tâche cron
#
# Les valeurs propres au serveur sont dans deploy.env (non versionné, voir deploy.env.example).
set -euo pipefail

cd "$(dirname "$0")"

[[ -f deploy.env ]] || { echo "Il manque deploy.env (copier deploy.env.example)." >&2; exit 1; }
# shellcheck source=/dev/null
source deploy.env
: "${NAS:?NAS manquant dans deploy.env}" "${APP_DIR:?}" "${COLLECTOR:?}" "${PUBLIC_URL:?}"

# Sans la vraie config, le serveur se rabattrait sur les exemples : on refuse de déployer.
for f in services keywords todo-seed; do
  [[ -f "config/$f.json" ]] || { echo "Il manque config/$f.json (voir config/$f.example.json)." >&2; exit 1; }
done

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Attention : modifications non commitées, elles seront quand même déployées." >&2
fi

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

ssh "$NAS" "sudo -n mkdir -p $APP_DIR $DATA_DIR/host $DATA_DIR/state && sudo -n chown 3000:3000 $DATA_DIR/state && sudo -n chmod 700 $DATA_DIR/state"

rsync -az --delete --rsync-path="sudo -n rsync" \
  --exclude node_modules --exclude dist --exclude data --exclude .env --exclude .git --exclude deploy.env --exclude "CLAUDE*.md" --exclude .claude \
  ./ "$NAS:$APP_DIR/"

if [[ "${1:-}" == "collector" ]]; then
  ssh "$NAS" "sudo -n install -d -o root -g root -m 700 $(dirname "$COLLECTOR") && sudo -n install -o root -g root -m 700 $APP_DIR/collector/cockpit-collector.py $COLLECTOR"
  CMD="python3 $COLLECTOR $DATA_DIR/host/host.json"
  ssh "$NAS" "sudo -n midclt call cronjob.query '[[\"description\",\"^\",\"cockpit:\"]]' | grep -q '\"id\"' || sudo -n midclt call cronjob.create '{\"user\":\"root\",\"command\":\"$CMD\",\"description\":\"cockpit: collecte de l etat du NAS\",\"schedule\":{\"minute\":\"*/5\",\"hour\":\"*\",\"dom\":\"*\",\"month\":\"*\",\"dow\":\"*\"},\"stdout\":true,\"stderr\":false,\"enabled\":true}' >/dev/null"
  ssh "$NAS" "sudo -n $CMD"
  echo "Collecteur installé (cron toutes les 5 min)."
fi

ssh "$NAS" "cd $APP_DIR && sudo -n docker compose up -d --build --remove-orphans && sudo -n docker compose ps"
echo "cockpit : $PUBLIC_URL"
