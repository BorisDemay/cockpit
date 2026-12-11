// Lecture de l'état des conteneurs, partagée par le tableau de bord et les maquettes /designs.
import type { ContainerInfo, Level } from "../shared/types";

export function levelOf(c: ContainerInfo): Level {
  if (c.health === "unhealthy" || c.state === "restarting" || c.state === "dead") return "crit";
  if (c.state === "exited") return "info";
  if (c.health === "starting" || c.state === "paused" || c.state === "created") return "warn";
  return "ok";
}

export function stateText(c: ContainerInfo): string {
  if (c.state === "running") return c.health === "healthy" ? "Sain" : c.health === "unhealthy" ? "Unhealthy" : c.health === "starting" ? "Démarre" : "Actif";
  if (c.state === "exited") return `Arrêté (${c.exitCode ?? "?"})`;
  return { restarting: "Redémarre", paused: "En pause", created: "Créé", dead: "Mort" }[c.state] ?? c.state;
}

// « 192.168.0.20:8080 » → « LAN 8080 », « 127.0.0.1:4100 » → « local 4100 », « 9000 » → « tous 9000 »
export function shortPort(p: string): string {
  const i = p.lastIndexOf(":");
  if (i < 0) return `tous ${p}`;
  const ip = p.slice(0, i);
  const where = ip === "127.0.0.1" ? "local" : ip.startsWith("192.168.") ? "LAN" : ip;
  return `${where} ${p.slice(i + 1)}`;
}

export const RANK: Record<Level, number> = { crit: 0, warn: 1, info: 2, ok: 3 };

export interface ContainerGroup {
  name: string;
  items: ContainerInfo[];
  worst: number;
}

// Un projet n'a son propre groupe que s'il compte plusieurs conteneurs ; le reste va dans « Autres ».
export function groupContainers(shown: ContainerInfo[]): ContainerGroup[] {
  const projectSize = new Map<string, number>();
  for (const c of shown) if (c.project) projectSize.set(c.project, (projectSize.get(c.project) ?? 0) + 1);
  const map = new Map<string, ContainerInfo[]>();
  for (const c of shown) {
    const key = c.project && (projectSize.get(c.project) ?? 0) > 1 ? c.project.replace(/^ix-/, "") : "Autres";
    map.set(key, [...(map.get(key) ?? []), c]);
  }
  return [...map.entries()]
    .map(([name, items]) => ({ name, items: items.sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)]), worst: Math.min(...items.map((i) => RANK[levelOf(i)])) }))
    .sort((a, b) => a.worst - b.worst || Number(a.name === "Autres") - Number(b.name === "Autres") || a.name.localeCompare(b.name));
}

export function countByLevel(all: ContainerInfo[]): Record<Level, number> {
  const c = { ok: 0, warn: 0, crit: 0, info: 0 };
  for (const x of all) c[levelOf(x)]++;
  return c;
}
