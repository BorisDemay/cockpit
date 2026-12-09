import type { ClimateSummary, SourceResult } from "../../shared/types";
import { nf } from "../format";
import { Badge, Card, SourceError } from "./ui";

const MODES: Record<string, string> = { heat: "Chaud", cool: "Froid", dry: "Sec", fan: "Ventilation", auto: "Auto" };

export function Climate({ source }: { source: SourceResult<ClimateSummary> }) {
  const c = source.data;
  const on = c?.units.filter((u) => u.power).length ?? 0;
  return (
    <Card
      title="Clims"
      aside={c && <span className="muted small">{c.outdoorTemp !== null ? `Dehors ${nf(c.outdoorTemp, 1)} °C · ` : ""}{on} allumée{on > 1 ? "s" : ""}</span>}
    >
      <SourceError error={source.error} />
      {c && (
        <div className="units">
          {c.units.map((u) => (
            <div key={u.name} className={`unit ${u.power ? "" : "off"}`}>
              <div className="unit-head">
                {u.name}
                {!u.online ? <Badge level="info" label="Hors ligne" /> : u.fault ? <Badge level="warn" label="Défaut" /> : null}
              </div>
              <div className="unit-temp">{u.roomTemp !== null ? `${nf(u.roomTemp, 0)} °C` : "—"}</div>
              <div className="unit-sub">
                {u.power ? `${MODES[u.mode] ?? u.mode} → ${u.targetTemp ?? "?"} °C` : "Éteinte"}
              </div>
              {u.fault && <div className="unit-sub warn-text">{u.fault}</div>}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
