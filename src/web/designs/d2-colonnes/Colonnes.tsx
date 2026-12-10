import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useState } from "react";
import { AlertList, FactRow, factItems, Hello, Search, ServiceTiles, TodoList, plural, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./colonnes.css";

// Le Lanceur à gauche, et une colonne fixe à droite pour ce qui demande une action : alertes et todo.
export default function Colonnes({ cockpit }: { cockpit: Cockpit }) {
  const [q, setQ] = useState("");
  const f = useFacts(cockpit);
  return (
    <div className="cm-root d2">
      <main className="d2-main">
        <Hello c={cockpit} f={f} />
        <Search c={cockpit} query={q} setQuery={setQ} autoFocus>
          <div className="d2-tiles">
            <ServiceTiles services={cockpit.services} />
          </div>
          {f.o && <FactRow items={factItems(f).filter((it) => it.key !== "alerts")} className="d2-facts" />}
        </Search>
      </main>

      <aside className="d2-side">
        <div className="d2-side-in">
        <section>
          <h2 className="d2-h2">
            À regarder {f.urgent.length > 0 && <span className="d2-count d2-count-hot">{f.urgent.length}</span>}
          </h2>
          <AlertList alerts={f.urgent} empty="Rien d'urgent." />
          {f.infos.length > 0 && (
            <details className="d2-infos">
              <summary>Et {plural(f.infos.length, "information", "informations")}</summary>
              <AlertList alerts={f.infos} />
            </details>
          )}
        </section>
        <section>
          <h2 className="d2-h2">
            À faire <span className="d2-count">{f.openTodos.length}</span>
          </h2>
          <TodoList c={cockpit} limit={8} />
        </section>
        </div>
      </aside>
    </div>
  );
}
