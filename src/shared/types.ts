// Types partagés entre le serveur et l'interface.

export type Level = "ok" | "info" | "warn" | "crit";

export interface Alert {
  id: string;
  level: Exclude<Level, "ok">;
  source: "conteneurs" | "stockage" | "backups" | "système" | "énergie" | "climat";
  title: string;
  detail?: string;
}

export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  project: string | null;
  state: string; // running, exited, restarting, paused, created, dead
  health: "healthy" | "unhealthy" | "starting" | null;
  status: string; // texte Docker, ex. « Up 3 days (healthy) »
  startedAt: string | null;
  finishedAt: string | null;
  restartCount: number;
  exitCode: number | null;
  ports: string[];
  keywords?: string[]; // mots-clés pour la recherche (config/keywords.json et service lié)
}

export interface PoolInfo {
  name: string;
  health: string;
  capacityPct: number;
  sizeBytes: number;
  allocBytes: number;
  errors: { read: number; write: number; cksum: number };
}

export interface DiskInfo {
  device: string;
  model: string | null;
  serial: string | null;
  passed: boolean | null;
  temperatureC: number | null;
  powerOnHours: number | null;
  crcErrors: number | null;
  reallocated: number | null;
  pending: number | null;
}

export interface HostStatus {
  collectedAt: string;
  hostname: string;
  uptimeSeconds: number;
  load: [number, number, number];
  memory: { totalBytes: number; availableBytes: number };
  pools: PoolInfo[];
  disks: DiskInfo[];
  snapshots: {
    tasksEnabled: number;
    total: number;
    newestAt: string | null; // snapshot le plus récent hors ix-apps
  };
  // Dernier message OK/FAILED d'une sauvegarde, lu dans le journal système (tag choisi au déploiement du collecteur)
  backup: { at: string; ok: boolean; message: string } | null;
  truenas: { version: string | null; updateAvailable: string | null };
  apps: { name: string; state: string; upgradeAvailable: boolean }[];
}

// Dépense électrique de la veille : le compteur ne publie la journée que le lendemain.
export interface EnergySummary {
  date: string; // jour mesuré : la veille, ou l'avant-veille tant que la veille n'est pas publiée
  isYesterday: boolean;
  kwh: number;
  costEur: number; // chaque pas de mesure à son propre tarif (heures pleines / creuses)
  hpKwh: number;
  hcKwh: number;
  complete: boolean; // journée entière mesurée
  tariff: string | null;
}

export interface ClimateUnit {
  name: string;
  online: boolean;
  power: boolean;
  mode: string;
  targetTemp: number | null;
  roomTemp: number | null;
  fault: string | null;
}

export interface ClimateSummary {
  updatedAt: string | null;
  outdoorTemp: number | null;
  units: ClimateUnit[];
}

export interface SourceResult<T> {
  data: T | null;
  error: string | null;
  fetchedAt: string | null;
}

export interface Overview {
  generatedAt: string;
  alerts: Alert[];
  containers: SourceResult<ContainerInfo[]>;
  host: SourceResult<HostStatus> & { stale: boolean };
  energy: SourceResult<EnergySummary>;
  climate: SourceResult<ClimateSummary>;
}

// neutral : annulée, ignorée ou en attente d'une action
export type CiState = "running" | "queued" | "success" | "failure" | "neutral";

// Une exécution GitHub Actions par projet : celle en cours, sinon la dernière.
export interface CiProject {
  repo: string;
  private: boolean;
  workflow: string;
  title: string; // message du commit ou titre de la PR
  event: string;
  branch: string | null;
  sha: string;
  state: CiState;
  conclusion: string | null; // valeur brute de GitHub, ex. « cancelled »
  startedAt: string;
  finishedAt: string | null;
  url: string;
  repoUrl: string;
}

export interface CiOverview {
  projects: CiProject[];
  failed: string[]; // dépôts non relus à ce passage : leur dernière exécution connue est affichée
}

export interface CiResponse extends SourceResult<CiOverview> {
  configured: boolean; // GITHUB_TOKEN présent
}

export interface ServiceTile {
  name: string;
  url: string;
  icon?: string;
  group: string;
  container?: string;
  description?: string;
  keywords?: string[]; // mots-clés pour la recherche
}

export interface ServiceWithStatus extends ServiceTile {
  status: Level | "unknown";
}

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  tag?: string;
  createdAt: string;
  doneAt?: string;
}
