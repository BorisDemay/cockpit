import type { Alert, ClimateSummary, ContainerInfo, HostStatus, SourceResult } from "../shared/types.js";

const HOUR = 3600 * 1000;
export const HOST_STALE_MS = 15 * 60 * 1000;

// Historique des compteurs CRC SATA : on retient la dernière hausse pour
// alerter tant qu'elle date de moins de 7 jours.
export type CrcHistory = Record<string, { value: number; lastIncreaseAt: string | null }>;

export function updateCrcHistory(history: CrcHistory, host: HostStatus | null, now = new Date()): CrcHistory {
  if (!host) return history;
  const next: CrcHistory = { ...history };
  let changed = false;
  for (const disk of host.disks) {
    if (disk.crcErrors === null) continue;
    const key = disk.serial ?? disk.device;
    const prev = history[key];
    if (!prev) next[key] = { value: disk.crcErrors, lastIncreaseAt: null };
    else if (disk.crcErrors > prev.value) next[key] = { value: disk.crcErrors, lastIncreaseAt: now.toISOString() };
    else if (disk.crcErrors !== prev.value) next[key] = { ...prev, value: disk.crcErrors };
    else continue;
    changed = true;
  }
  // Même objet si rien n'a bougé : le store n'écrit alors rien sur disque.
  return changed ? next : history;
}

export interface AlertInput {
  containers: SourceResult<ContainerInfo[]>;
  host: SourceResult<HostStatus>;
  climate: SourceResult<ClimateSummary>;
  energyError: string | null;
  crcHistory: CrcHistory;
  // Conteneurs volontairement arrêtés : pas d'alerte s'ils sont « exited ».
  expectedStopped?: string[];
  // Nom de la sauvegarde suivie dans les alertes (BACKUP_LABEL), « Backup » par défaut
  backupLabel?: string;
}

export function computeAlerts(input: AlertInput, now = new Date()): Alert[] {
  const alerts: Alert[] = [];
  const t = now.getTime();

  // Conteneurs
  if (input.containers.error) {
    alerts.push({ id: "docker-down", level: "crit", source: "conteneurs", title: "API Docker injoignable", detail: input.containers.error });
  }
  for (const c of input.containers.data ?? []) {
    if (c.health === "unhealthy") {
      alerts.push({ id: `unhealthy-${c.name}`, level: "crit", source: "conteneurs", title: `${c.name} est unhealthy`, detail: c.status });
    } else if (c.state === "restarting") {
      alerts.push({ id: `restarting-${c.name}`, level: "crit", source: "conteneurs", title: `${c.name} redémarre en boucle`, detail: `${c.restartCount} redémarrages` });
    } else if (c.state === "dead") {
      alerts.push({ id: `dead-${c.name}`, level: "crit", source: "conteneurs", title: `${c.name} est mort`, detail: c.status });
    } else if (
      c.state === "exited" &&
      c.exitCode !== 0 &&
      c.finishedAt &&
      t - new Date(c.finishedAt).getTime() < 24 * HOUR &&
      !input.expectedStopped?.includes(c.name)
    ) {
      alerts.push({ id: `exited-${c.name}`, level: "warn", source: "conteneurs", title: `${c.name} s'est arrêté sur une erreur`, detail: `code ${c.exitCode} · ${c.status}` });
    }
  }
  // Les conteneurs arrêtés depuis longtemps ne sont pas une panne : une seule suggestion de ménage.
  const abandoned = (input.containers.data ?? []).filter(
    (c) =>
      c.state === "exited" &&
      c.finishedAt &&
      t - new Date(c.finishedAt).getTime() > 30 * 24 * HOUR &&
      !input.expectedStopped?.includes(c.name),
  );
  if (abandoned.length) {
    alerts.push({
      id: "abandoned-containers",
      level: "info",
      source: "conteneurs",
      title: `${abandoned.length} conteneur(s) arrêté(s) depuis plus de 30 jours`,
      detail: `À supprimer ? ${abandoned.map((c) => c.name).join(", ")}`,
    });
  }

  // NAS
  const host = input.host.data;
  if (!host) {
    alerts.push({ id: "host-missing", level: "warn", source: "système", title: "Pas de données du collecteur NAS", detail: input.host.error ?? undefined });
  } else {
    const age = t - new Date(host.collectedAt).getTime();
    if (age > HOST_STALE_MS) {
      alerts.push({ id: "host-stale", level: "warn", source: "système", title: "Données NAS périmées", detail: `Dernière collecte il y a ${Math.round(age / 60000)} min` });
    }
    for (const p of host.pools) {
      if (p.health !== "ONLINE") {
        alerts.push({ id: `pool-${p.name}`, level: "crit", source: "stockage", title: `Pool ${p.name} : ${p.health}` });
      }
      const errs = p.errors.read + p.errors.write + p.errors.cksum;
      if (errs > 0) {
        alerts.push({ id: `pool-errors-${p.name}`, level: "warn", source: "stockage", title: `Pool ${p.name} : ${errs} erreurs d'E/S`, detail: `lecture ${p.errors.read}, écriture ${p.errors.write}, checksum ${p.errors.cksum}` });
      }
      if (p.capacityPct >= 90) {
        alerts.push({ id: `pool-full-${p.name}`, level: "crit", source: "stockage", title: `Pool ${p.name} plein à ${p.capacityPct} %` });
      } else if (p.capacityPct >= 80) {
        alerts.push({ id: `pool-full-${p.name}`, level: "warn", source: "stockage", title: `Pool ${p.name} rempli à ${p.capacityPct} %` });
      }
    }
    for (const d of host.disks) {
      const label = d.model ? `${d.device} (${d.model})` : d.device;
      if (d.passed === false) {
        alerts.push({ id: `smart-${d.device}`, level: "crit", source: "stockage", title: `SMART en échec sur ${label}` });
      }
      if ((d.reallocated ?? 0) > 0 || (d.pending ?? 0) > 0) {
        alerts.push({ id: `sectors-${d.device}`, level: "warn", source: "stockage", title: `Secteurs défectueux sur ${label}`, detail: `réalloués ${d.reallocated ?? 0}, en attente ${d.pending ?? 0}` });
      }
      const crc = input.crcHistory[d.serial ?? d.device];
      if (crc?.lastIncreaseAt && t - new Date(crc.lastIncreaseAt).getTime() < 7 * 24 * HOUR) {
        alerts.push({ id: `crc-${d.device}`, level: "warn", source: "stockage", title: `Erreurs CRC SATA en hausse sur ${label}`, detail: `${crc.value} au total : vérifie le câble SATA` });
      }
      if ((d.temperatureC ?? 0) >= 55) {
        alerts.push({ id: `temp-${d.device}`, level: "warn", source: "stockage", title: `${label} à ${d.temperatureC} °C` });
      }
    }
    if (host.snapshots.tasksEnabled === 0) {
      alerts.push({ id: "no-snapshot-task", level: "warn", source: "backups", title: "Aucune tâche de snapshot automatique", detail: "Les données ne sont protégées par aucun snapshot régulier." });
    } else if (!host.snapshots.newestAt || t - new Date(host.snapshots.newestAt).getTime() > 48 * HOUR) {
      alerts.push({ id: "snapshot-old", level: "warn", source: "backups", title: "Pas de snapshot depuis plus de 48 h" });
    }
    const backup = input.backupLabel || "Backup";
    if (!host.backup) {
      alerts.push({ id: "backup-none", level: "crit", source: "backups", title: `${backup} : aucune trace dans le journal` });
    } else if (!host.backup.ok) {
      alerts.push({ id: "backup-failed", level: "crit", source: "backups", title: `${backup} en échec`, detail: host.backup.message });
    } else if (t - new Date(host.backup.at).getTime() > 30 * HOUR) {
      alerts.push({ id: "backup-old", level: "crit", source: "backups", title: `${backup} en retard`, detail: `Dernier succès : ${host.backup.at}` });
    }
    if (host.truenas.updateAvailable) {
      alerts.push({ id: "truenas-update", level: "info", source: "système", title: `Mise à jour TrueNAS disponible : ${host.truenas.updateAvailable}` });
    }
    const upgrades = host.apps.filter((a) => a.upgradeAvailable).map((a) => a.name);
    if (upgrades.length) {
      alerts.push({ id: "apps-upgrade", level: "info", source: "système", title: `${upgrades.length} app(s) TrueNAS à mettre à jour`, detail: upgrades.join(", ") });
    }
  }

  // Énergie et climat
  if (input.energyError) {
    alerts.push({ id: "edf-down", level: "info", source: "énergie", title: "Données EDF indisponibles", detail: input.energyError });
  }
  if (input.climate.error) {
    alerts.push({ id: "climat-down", level: "info", source: "climat", title: "Clims injoignables", detail: input.climate.error });
  }
  for (const u of input.climate.data?.units ?? []) {
    if (!u.online) alerts.push({ id: `clim-offline-${u.name}`, level: "info", source: "climat", title: `Clim ${u.name} hors ligne` });
    if (u.fault) alerts.push({ id: `clim-fault-${u.name}`, level: "warn", source: "climat", title: `Clim ${u.name} : ${u.fault}` });
  }

  const order = { crit: 0, warn: 1, info: 2 } as const;
  return alerts.sort((a, b) => order[a.level] - order[b.level]);
}
