import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { AlertList, FactRow, factItems, Hello, ServiceTiles, TodoList, useFacts, plural, ActionError } from "../common";
import type { Cockpit } from "../useCockpit";
import "./clair.css";

// Le Lanceur en clair et sans recherche : tout est visible d'un coup, alertes en tête.
export default function Clair({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  const at = f.o ? new Date(f.o.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <div className="cm-root d1">
      <div className="d1-col">
        <header className="d1-top">
          <span>
            <strong>cockpit</strong> {f.host && <span className="cm-soft">· {f.host.hostname}</span>}
          </span>
          <span className="d1-top-right">
            {at && <span className="cm-soft">Mis à jour à {at}</span>}
            <button onClick={cockpit.refresh} disabled={cockpit.loading}>
              {cockpit.loading ? "…" : "Actualiser"}
            </button>
          </span>
        </header>

        <Hello c={cockpit} f={f} />
        <ActionError c={cockpit} />

        {f.o && (
          <>
            {f.urgent.length > 0 && <AlertList alerts={f.urgent} />}
            {f.infos.length > 0 && (
              <details className="d1-infos">
                <summary>Et {plural(f.infos.length, "information", "informations")}</summary>
                <AlertList alerts={f.infos} />
              </details>
            )}
            <FactRow items={factItems(f).filter((it) => it.key !== "alerts")} className="d1-facts" />
          </>
        )}

        <div className="d1-split">
          <section>
            <h2 className="d1-h2">Services</h2>
            <ServiceTiles services={cockpit.services} />
          </section>
          <section>
            <h2 className="d1-h2">À faire</h2>
            <TodoList c={cockpit} limit={6} />
          </section>
        </div>
      </div>
    </div>
  );
}
