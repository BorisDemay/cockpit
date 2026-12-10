#!/usr/bin/env bash
# Déploie cockpit sur le NAS depuis ce poste.
#   ./deploy.sh            → envoie le code, reconstruit et relance
#   ./deploy.sh collector  → installe aussi le collecteur (root) et sa tâche cron
set -euo pipefail

NAS="${NAS:-admin@nas.local}"
APP_DIR=/srv/cockpit
DATA_DIR=/srv/cockpit-data
# Le collecteur tourne en root : il vit dans un dossier root 700, jamais dans un dossier modifiable par un autre compte.
COLLECTOR=/root/cockpit/cockpit-collector.py

cd "$(dirname "$0")"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Attention : modifications non commitées, elles seront quand même déployées." >&2
fi

ssh "$NAS" "sudo -n mkdir -p $APP_DIR $DATA_DIR/host $DATA_DIR/state && sudo -n chown 3000:3000 $DATA_DIR/state && sudo -n chmod 700 $DATA_DIR/state"

rsync -az --delete --rsync-path="sudo -n rsync" \
  --exclude node_modules --exclude dist --exclude data --exclude .env --exclude .git \
  ./ "$NAS:$APP_DIR/"

if [[ "${1:-}" == "collector" ]]; then
  ssh "$NAS" "sudo -n install -d -o root -g root -m 700 $(dirname $COLLECTOR) && sudo -n install -o root -g root -m 700 $APP_DIR/collector/cockpit-collector.py $COLLECTOR"
  CMD="python3 $COLLECTOR $DATA_DIR/host/host.json"
  ssh "$NAS" "sudo -n midclt call cronjob.query '[[\"description\",\"^\",\"cockpit:\"]]' | grep -q '\"id\"' || sudo -n midclt call cronjob.create '{\"user\":\"root\",\"command\":\"$CMD\",\"description\":\"cockpit: collecte de l etat du NAS\",\"schedule\":{\"minute\":\"*/5\",\"hour\":\"*\",\"dom\":\"*\",\"month\":\"*\",\"dow\":\"*\"},\"stdout\":true,\"stderr\":false,\"enabled\":true}' >/dev/null"
  ssh "$NAS" "sudo -n $CMD"
  echo "Collecteur installé (cron toutes les 5 min)."
fi

ssh "$NAS" "test -f $APP_DIR/.env" || {
  echo "Il manque $APP_DIR/.env sur le NAS (voir .env.example)." >&2
  exit 1
}

ssh "$NAS" "cd $APP_DIR && sudo -n docker compose up -d --build --remove-orphans && sudo -n docker compose ps"
echo "cockpit : http://nas.local:8080"
