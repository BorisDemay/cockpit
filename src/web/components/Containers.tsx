import { useMemo, useState } from "react";
import type { SourceResult, ContainerInfo } from "../../shared/types";
import { countByLevel, groupContainers, levelOf, shortPort, stateText } from "../containers";
import { ago } from "../format";
import { Card, Dot, SourceError } from "./ui";

export function Containers({ source }: { source: SourceResult<ContainerInfo[]> }) {
  const [query, setQuery] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [showStopped, setShowStopped] = useState(false);
  const all = source.data ?? [];

  const counts = useMemo(() => countByLevel(all), [all]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = all.filter(
      (c) =>
        (!onlyIssues || levelOf(c) !== "ok") &&
        (showStopped || c.state !== "exited") &&
        (!q || c.name.toLowerCase().includes(q) || c.image.toLowerCase().includes(q) || (c.project ?? "").toLowerCase().includes(q)),
    );
    return groupContainers(shown);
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
