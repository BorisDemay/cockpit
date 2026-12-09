import type { Alert } from "../../shared/types";
import { Badge, Card } from "./ui";

export function Alerts({ alerts }: { alerts: Alert[] }) {
  const crit = alerts.filter((a) => a.level === "crit").length;
  const warn = alerts.filter((a) => a.level === "warn").length;
  return (
    <Card
      title="Alertes"
      className="alerts"
      aside={
        alerts.length === 0 ? (
          <Badge level="ok" label="Tout va bien" />
        ) : (
          <span className="muted">
            {crit} critique{crit > 1 ? "s" : ""} · {warn} à surveiller · {alerts.length - crit - warn} info
          </span>
        )
      }
    >
      {alerts.length === 0 ? (
        <p className="muted">Aucune alerte : conteneurs, stockage et backups sont au vert.</p>
      ) : (
        <ul className="alert-list">
          {alerts.map((a) => (
            <li key={a.id} className={`alert alert-${a.level}`}>
              <Badge level={a.level} />
              <div>
                <div className="alert-title">{a.title}</div>
                {a.detail && <div className="alert-detail">{a.detail}</div>}
              </div>
              <span className="alert-source">{a.source}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
