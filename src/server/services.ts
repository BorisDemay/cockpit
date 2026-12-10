import { readFile } from "node:fs/promises";
import type { ContainerInfo, ServiceTile, ServiceWithStatus } from "../shared/types.js";

export async function loadServices(file: string): Promise<ServiceTile[]> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as ServiceTile[];
  } catch {
    return [];
  }
}

// Mots-clés de recherche des conteneurs, par nom de conteneur ou par projet compose (sans le préfixe ix-).
export interface KeywordMap {
  containers?: Record<string, string[]>;
  projects?: Record<string, string[]>;
}

export async function loadKeywords(file: string): Promise<KeywordMap> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as KeywordMap;
  } catch {
    return {};
  }
}

// Un conteneur reçoit ses mots-clés propres, ceux de son projet, et le nom et les mots-clés du service qui pointe sur lui.
export function withKeywords(containers: ContainerInfo[], tiles: ServiceTile[], kw: KeywordMap): ContainerInfo[] {
  const tileOf = new Map(tiles.filter((t) => t.container).map((t) => [t.container!, t]));
  return containers.map((c) => {
    const project = c.project?.replace(/^ix-/, "");
    const tile = tileOf.get(c.name);
    const words = [
      ...(kw.containers?.[c.name] ?? []),
      ...(project ? (kw.projects?.[project] ?? []) : []),
      ...(tile ? [tile.name, ...(tile.keywords ?? [])] : []),
    ];
    return words.length ? { ...c, keywords: [...new Set(words)] } : c;
  });
}

export function withStatus(tiles: ServiceTile[], containers: ContainerInfo[] | null): ServiceWithStatus[] {
  const byName = new Map((containers ?? []).map((c) => [c.name, c]));
  return tiles.map((tile) => {
    if (!tile.container || !containers) return { ...tile, status: "unknown" };
    const c = byName.get(tile.container);
    if (!c) return { ...tile, status: "crit" };
    if (c.state !== "running" || c.health === "unhealthy") return { ...tile, status: "crit" };
    if (c.health === "starting") return { ...tile, status: "warn" };
    return { ...tile, status: "ok" };
  });
}
