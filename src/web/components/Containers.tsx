import { useMemo, useState } from "react";
import type { ContainerInfo, Level, SourceResult } from "../../shared/types";
import { ago } from "../format";
import { Card, Dot, SourceError } from "./ui";

function levelOf(c: ContainerInfo): Level {
  if (c.health === "unhealthy" || c.state === "restarting" || c.state === "dead") return "crit";
  if (c.state === "exited") return "info";
  if (c.health === "starting" || c.state === "paused" || c.state === "created") return "warn";
  return "ok";
}

function stateText(c: ContainerInfo): string {
  if (c.state === "running") return c.health === "healthy" ? "Sain" : c.health === "unhealthy" ? "Unhealthy" : c.health === "starting" ? "Démarre" : "Actif";
  if (c.state === "exited") return `Arrêté (${c.exitCode ?? "?"})`;
  return { restarting: "Redémarre", paused: "En pause", created: "Créé", dead: "Mort" }[c.state] ?? c.state;
}

// « nas.local:8086 » → « LAN 8086 », « 127.0.0.1:4100 » → « local 4100 », « 30013 » → « tous 30013 »
function shortPort(p: string): string {
  const i = p.lastIndexOf(":");
  if (i < 0) return `tous ${p}`;
  const ip = p.slice(0, i);
  const where = ip === "127.0.0.1" ? "local" : ip.startsWith("192.168.") ? "LAN" : ip;
  return `${where} ${p.slice(i + 1)}`;
}

const RANK: Record<Level, number> = { crit: 0, warn: 1, info: 2, ok: 3 };

export function Containers({ source }: { source: SourceResult<ContainerInfo[]> }) {
  const [query, setQuery] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [showStopped, setShowStopped] = useState(false);
  const all = source.data ?? [];

  const counts = useMemo(() => {
    const c = { ok: 0, warn: 0, crit: 0, info: 0 };
    for (const x of all) c[levelOf(x)]++;
    return c;
  }, [all]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = all.filter(
      (c) =>
        (!onlyIssues || levelOf(c) !== "ok") &&
        (showStopped || c.state !== "exited") &&
        (!q || c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q) || (c.project ?? "").toLowerCase().includes(q)),
    );
    const projectSize = new Map<string, number>();
    for (const c of shown) if (c.project) projectSize.set(c.project, (projectSize.get(c.project) ?? 0) + 1);
    // Un projet n'a son propre groupe que s'il compte plusieurs conteneurs.
    const map = new Map<string, ContainerInfo[]>();
    for (const c of shown) {
      const key = c.project && (projectSize.get(c.project) ?? 0) > 1 ? c.project.replace(/^ix-/, "") : "Autres";
      map.set(key, [...(map.get(key) ?? []), c]);
    }
    return [...map.entries()]
      .map(([name, items]) => ({ name, items: items.sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)]), worst: Math.min(...items.map((i) => RANK[levelOf(i)])) }))
      .sort((a, b) => a.worst - b.worst || Number(a.name === "Autres") - Number(b.name === "Autres") || a.name.localeCompare(b.name));
  }, [all, query, onlyIssues, showStopped]);

  return (
    <Card
      title={`Conteneurs · ${all.length}`}
      aside={
        <div className="ctr-tools">
          <label className="toggle">
            <input type="checkbox" checked={showStopped} onChange={(e) => setShowStopped(e.target.checked)} />
            Arrêtés
          </label>
          <label className="toggle">
            <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
            Problèmes seulement
          </label>
          <input type="search" placeholder="Filtrer…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filtrer les conteneurs" />
        </div>
      }
    >
      <SourceError error={source.error} />
      <div className="counts">
        <span><Dot level="ok" /> {counts.ok} sains</span>
        <span><Dot level="warn" /> {counts.warn} à surveiller</span>
        <span><Dot level="crit" /> {counts.crit} en panne</span>
        {counts.info > 0 && <span><Dot level="info" /> {counts.info} arrêtés</span>}
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>État</th>
              <th>Nom</th>
              <th>Image</th>
              <th>Depuis</th>
              <th className="num">Redém.</th>
              <th>Ports</th>
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => [
              <tr key={`g-${g.name}`} className="group">
                <td colSpan={6}>
                  {g.name} <span className="muted">· {g.items.length}</span>
                </td>
              </tr>,
              ...g.items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span className="state"><Dot level={levelOf(c)} />{stateText(c)}</span>
                  </td>
                  <td className="nowrap">{c.name}</td>
                  <td className="image mono" title={c.image}>{c.image}</td>
                  <td className="muted small nowrap" title={c.status}>
                    {c.state === "running" ? ago(c.startedAt) : c.finishedAt ? `arrêté ${ago(c.finishedAt)}` : "—"}
                  </td>
                  <td className="num">{c.restartCount || ""}</td>
                  <td className="mono">
                    {c.ports.map((p) => (
                      <span key={p} className="port" title={p}>{shortPort(p)}</span>
                    ))}
                  </td>
                </tr>
              )),
            ])}
            {groups.length === 0 && (
              <tr><td colSpan={6} className="muted">Aucun conteneur ne correspond.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
