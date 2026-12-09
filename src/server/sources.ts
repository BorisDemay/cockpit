import { readFile } from "node:fs/promises";
import type {
  ClimateSummary,
  ContainerInfo,
  EnergySummary,
  HostStatus,
} from "../shared/types.js";
import { getJson } from "./cache.js";

// ---------- Docker (via docker-socket-proxy, lecture seule) ----------

interface DockerListItem {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Status: string;
  Labels: Record<string, string>;
  Ports: { IP?: string; PrivatePort: number; PublicPort?: number; Type: string }[];
}

interface DockerInspect {
  RestartCount: number;
  State: { StartedAt: string; FinishedAt: string; ExitCode: number; Health?: { Status: string } };
}

// « ghcr.io/home-operations/sonarr:5.0@sha256:… » → « home-operations/sonarr:5.0 »
export function shortImage(image: string): string {
  if (image.startsWith("sha256:")) return image.slice(7, 19);
  return image.replace(/@sha256:[0-9a-f]+$/, "").replace(/^(ghcr\.io|docker\.io|lscr\.io|quay\.io|registry\.[^/]+)\//, "");
}

export async function loadContainers(dockerApi: string): Promise<ContainerInfo[]> {
  const list = await getJson<DockerListItem[]>(`${dockerApi}/containers/json?all=1`);
  const details = await Promise.all(
    list.map((c) => getJson<DockerInspect>(`${dockerApi}/containers/${c.Id}/json`).catch(() => null)),
  );
  return list
    .map((c, i): ContainerInfo => {
      const d = details[i];
      // Un conteneur arrêté garde son dernier statut de santé : on l'ignore.
      const health = c.State === "running" ? d?.State.Health?.Status : undefined;
      const ports = [
        ...new Set(
          c.Ports.filter((p) => p.PublicPort).map((p) =>
            !p.IP || p.IP === "0.0.0.0" || p.IP === "::" ? `${p.PublicPort}` : `${p.IP}:${p.PublicPort}`,
          ),
        ),
      ];
      return {
        id: c.Id.slice(0, 12),
        name: c.Names[0]?.replace(/^\//, "") ?? c.Id.slice(0, 12),
        image: shortImage(c.Image),
        project: c.Labels["com.docker.compose.project"] ?? null,
        state: c.State,
        health: health === "healthy" || health === "unhealthy" || health === "starting" ? health : null,
        status: c.Status,
        startedAt: d && !d.State.StartedAt.startsWith("0001") ? d.State.StartedAt : null,
        finishedAt: d && c.State !== "running" && !d.State.FinishedAt.startsWith("0001") ? d.State.FinishedAt : null,
        restartCount: d?.RestartCount ?? 0,
        exitCode: c.State === "exited" ? (d?.State.ExitCode ?? null) : null,
        ports,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- État du NAS (écrit par collector/cockpit-collector.py) ----------

export async function loadHost(file: string): Promise<HostStatus> {
  return JSON.parse(await readFile(file, "utf8")) as HostStatus;
}

// ---------- EDF (edf-dashboard) ----------

interface EdfDashboard {
  updated_at?: string;
  pricing?: { price_kwh?: number | null };
  summary?: Record<string, number | string | null>;
  daily?: unknown;
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function parseDaily(daily: unknown): { date: string; kwh: number }[] {
  if (!Array.isArray(daily)) return [];
  return daily
    .map((d: Record<string, unknown>) => ({
      date: String(d.date ?? d.day ?? ""),
      kwh: num(d.kwh ?? d.value ?? d.consumption_kwh),
    }))
    .filter((d) => d.date)
    .slice(-30);
}

export async function loadEnergy(edfUrl: string): Promise<EnergySummary> {
  const d = await getJson<EdfDashboard>(`${edfUrl}/api/dashboard`, 15000);
  const s = d.summary ?? {};
  return {
    updatedAt: d.updated_at ?? null,
    currentPowerW: typeof s.current_power_w === "number" ? s.current_power_w : null,
    yesterdayKwh: num(s.yesterday_kwh),
    yesterdayCostEur: num(s.yesterday_cost_eur),
    monthKwh: num(s.month_kwh),
    monthCostEur: num(s.month_cost_eur),
    yearKwh: num(s.year_kwh),
    yearCostEur: num(s.year_cost_eur),
    avgDailyKwh: num(s.avg_daily_kwh),
    priceKwh: d.pricing?.price_kwh ?? null,
    daily: parseDaily(d.daily),
  };
}

// ---------- Climat (climat-dashboard) ----------

interface ClimatStatus {
  updated_at?: string;
  weather?: { temperature?: number; temp?: number; current?: { temperature?: number } } | null;
  units?: {
    name: string;
    online: boolean;
    power: boolean;
    mode: string;
    target_temp: number | null;
    room_temp: number | null;
    fault?: { level?: string; message?: string } | null;
  }[];
}

export async function loadClimate(climatUrl: string): Promise<ClimateSummary> {
  const d = await getJson<ClimatStatus>(`${climatUrl}/api/climate/status`, 15000);
  const w = d.weather;
  const outdoor = w?.temperature ?? w?.temp ?? w?.current?.temperature;
  return {
    updatedAt: d.updated_at ?? null,
    outdoorTemp: typeof outdoor === "number" ? outdoor : null,
    units: (d.units ?? []).map((u) => ({
      name: u.name,
      online: u.online,
      power: u.power,
      mode: u.mode,
      targetTemp: u.target_temp,
      roomTemp: u.room_temp,
      fault: u.fault && u.fault.level && u.fault.level !== "ok" ? (u.fault.message ?? "Erreur") : null,
    })),
  };
}
