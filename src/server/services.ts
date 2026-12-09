import { readFile } from "node:fs/promises";
import type { ContainerInfo, ServiceTile, ServiceWithStatus } from "../shared/types.js";

export async function loadServices(file: string): Promise<ServiceTile[]> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as ServiceTile[];
  } catch {
    return [];
  }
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
