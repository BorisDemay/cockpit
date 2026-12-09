import type { ServiceWithStatus } from "../../shared/types";
import { Card, Dot } from "./ui";

const STATUS_TEXT = { ok: "En ligne", warn: "Démarrage", crit: "Hors ligne", info: "", unknown: "Statut inconnu" } as const;

export function Services({ services }: { services: ServiceWithStatus[] }) {
  const groups = [...new Set(services.map((s) => s.group))];
  return (
    <Card title="Services">
      {groups.map((g) => (
        <div key={g} className="service-group">
          <h3>{g}</h3>
          <div className="tiles">
            {services
              .filter((s) => s.group === g)
              .map((s) => (
                <a key={s.name} className="tile" href={s.url} target="_blank" rel="noreferrer noopener">
                  <span className="tile-icon" aria-hidden>{s.icon ?? "•"}</span>
                  <span className="tile-text">
                    <span className="tile-name">{s.name}</span>
                    {s.description && <div className="tile-desc">{s.description}</div>}
                  </span>
                  {s.status !== "unknown" && <Dot level={s.status} title={STATUS_TEXT[s.status]} />}
                </a>
              ))}
          </div>
        </div>
      ))}
    </Card>
  );
}
