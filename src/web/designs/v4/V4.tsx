import { Alerts, Containers, greeting, Root, Services, Stats, summary, TodoPanel, TopLine, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./v4.css";

// Trois colonnes : l'état à gauche (phrase, alertes, chiffres), les services au centre, la todo à droite.
export default function V4({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  return (
    <Root className="v4">
      <aside className="v4-state">
        <div className="v4-state-in">
          <h1 className="v4-hello">
            {greeting()}.<span className="cm-soft"> {summary(cockpit, f)}</span>
          </h1>
          <Stats f={f} view="boxes" />
          <Alerts f={f} view="cards" />
        </div>
      </aside>
      <main className="v4-main">
        <TopLine c={cockpit} f={f} hello={false} />
        <Services services={cockpit.services} layout="grid" />
        <Containers f={f} view="cards" />
      </main>
      <aside className="cm-side">
        <div className="cm-side-in">
          <TodoPanel c={cockpit} />
        </div>
      </aside>
    </Root>
  );
}
