import { Alerts, Containers, Root, Services, Stats, TodoPanel, TopLine, summary, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./v3.css";

// Todo à droite. Une barre d'état avec les chiffres en pastilles, les alertes en cartes,
// puis tous les services à plat, avec leur description.
export default function V3({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  return (
    <Root className="v3">
      <main className="v3-main">
        <div className="v3-bar">
          <TopLine c={cockpit} f={f} hello={false} />
          <Stats f={f} view="chips" />
        </div>
        <p className="v3-summary">{summary(cockpit, f)}</p>
        <Alerts f={f} view="cards" />
        <Services services={cockpit.services} layout="flat" />
        <Containers f={f} view="columns" />
      </main>
      <aside className="cm-side">
        <div className="cm-side-in">
          <TodoPanel c={cockpit} />
        </div>
      </aside>
    </Root>
  );
}
