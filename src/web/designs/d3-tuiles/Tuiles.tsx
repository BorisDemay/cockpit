import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/600.css";
import "@fontsource/public-sans/800.css";
import { useEffect, useState } from "react";
import { ActionError, AlertList, factItems, greeting, ServiceTiles, summary, TodoList, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./tuiles.css";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Tout en grandes tuiles, faciles à viser au doigt : pensé pour une tablette ou un écran tactile.
export default function Tuiles({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  const now = useClock();
  const [showAlerts, setShowAlerts] = useState(false);
  const hot = f.urgent.length > 0;

  return (
    <div className="cm-root d3">
      <header className="d3-top">
        <h1>{greeting(now)}.</h1>
        <div className="d3-clock">
          <span>{now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
          <small>{now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</small>
        </div>
      </header>

      <button className={`d3-status ${hot ? "d3-status-hot" : ""}`} onClick={() => setShowAlerts((v) => !v)} aria-expanded={showAlerts} disabled={f.alerts.length === 0}>
        <span>{summary(cockpit, f)}</span>
        {f.alerts.length > 0 && <span className="d3-status-action">{showAlerts ? "Masquer" : "Voir"}</span>}
      </button>
      {showAlerts && (
        <div className="d3-alerts">
          <AlertList alerts={[...f.urgent, ...f.infos]} />
        </div>
      )}
      <ActionError c={cockpit} />

      {f.o && (
        <div className="d3-facts">
          {factItems(f)
            .filter((it) => it.key !== "alerts")
            .map((it) => (
              <div key={it.key} className="d3-fact">
                <span className="d3-fact-label">{it.label}</span>
                <span className={`d3-fact-value ${it.hot ? "cm-hot" : ""}`}>{it.value}</span>
                {it.sub && <span className="d3-fact-sub">{it.sub}</span>}
              </div>
            ))}
        </div>
      )}

      <section className="d3-section">
        <ServiceTiles services={cockpit.services} big />
      </section>

      <section className="d3-section">
        <h2 className="d3-h2">À faire</h2>
        <div className="d3-todos">
          <TodoList c={cockpit} />
        </div>
      </section>
    </div>
  );
}
