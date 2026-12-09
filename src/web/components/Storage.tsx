import type { HostStatus, Level, SourceResult } from "../../shared/types";
import { ago, bytes, nf } from "../format";
import { Badge, Card, Dot, SourceError } from "./ui";

export function Storage({ source }: { source: SourceResult<HostStatus> & { stale: boolean } }) {
  const h = source.data;
  return (
    <Card
      title="Stockage et backups"
      aside={h && <span className={`small ${source.stale ? "warn-text" : "muted"}`}>Collecte {ago(h.collectedAt)}</span>}
    >
      <SourceError error={source.error} />
      {!h ? (
        <p className="muted">En attente du collecteur NAS.</p>
      ) : (
        <>
          {h.pools.map((p) => {
            const errs = p.errors.read + p.errors.write + p.errors.cksum;
            const level: Level = p.capacityPct >= 90 ? "crit" : p.capacityPct >= 80 ? "warn" : "ok";
            return (
              <div key={p.name} className="pool">
                <div className="pool-head">
                  <span className="pool-name">
                    <Dot level={p.health === "ONLINE" ? (errs ? "warn" : "ok") : "crit"} title={p.health} />
                    {p.name}
                    {p.health !== "ONLINE" && <Badge level="crit" label={p.health} />}
                  </span>
                  <span className="muted small">
                    {bytes(p.allocBytes)} / {bytes(p.sizeBytes)} · {p.capacityPct} %
                  </span>
                </div>
                <div className={`meter ${level}`} role="meter" aria-valuenow={p.capacityPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} rempli à ${p.capacityPct} %`}>
                  <div style={{ width: `${p.capacityPct}%` }} />
                </div>
                {errs > 0 && (
                  <div className="small warn-text">
                    Erreurs : lecture {p.errors.read}, écriture {p.errors.write}, checksum {p.errors.cksum}
                  </div>
                )}
              </div>
            );
          })}

          <h3>Disques</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Disque</th>
                  <th>SMART</th>
                  <th className="num">Temp.</th>
                  <th className="num">Erreurs CRC</th>
                  <th className="num">Heures</th>
                </tr>
              </thead>
              <tbody>
                {h.disks.map((d) => (
                  <tr key={d.device}>
                    <td>
                      <div>{d.device}</div>
                      <div className="muted small">{d.model}</div>
                    </td>
                    <td>{d.passed === null ? "—" : <Badge level={d.passed ? "ok" : "crit"} label={d.passed ? "OK" : "Échec"} />}</td>
                    <td className="num">{d.temperatureC ?? "—"} °C</td>
                    <td className="num">{d.crcErrors ?? "—"}</td>
                    <td className="num">{d.powerOnHours !== null ? nf(d.powerOnHours) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Protection des données</h3>
          <dl className="kv">
            <dt>Tâches de snapshot</dt>
            <dd>
              <Dot level={h.snapshots.tasksEnabled ? "ok" : "warn"} />
              {h.snapshots.tasksEnabled || "aucune"}
            </dd>
            <dt>Dernier snapshot</dt>
            <dd>{h.snapshots.newestAt ? ago(h.snapshots.newestAt) : "jamais"} · {h.snapshots.total} au total</dd>
            <dt>Backup Vaultwarden (R2)</dt>
            <dd>
              {h.vaultBackup ? (
                <>
                  <Dot level={h.vaultBackup.ok ? "ok" : "crit"} />
                  {h.vaultBackup.ok ? "réussi" : "échec"} {ago(h.vaultBackup.at)}
                </>
              ) : (
                <>
                  <Dot level="crit" /> aucune trace
                </>
              )}
            </dd>
            <dt>Mises à jour</dt>
            <dd>
              {h.truenas.updateAvailable ? `TrueNAS ${h.truenas.updateAvailable}` : "TrueNAS à jour"} · {h.apps.filter((a) => a.upgradeAvailable).length} app(s)
            </dd>
          </dl>
        </>
      )}
    </Card>
  );
}
