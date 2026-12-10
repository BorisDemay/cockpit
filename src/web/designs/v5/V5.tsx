import { Alerts, Containers, Root, Services, Stats, TodoPanel, TopLine, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./v5.css";

// Todo à gauche. Alertes et chiffres en haut, puis les services en grandes icônes, groupes côte à côte.
export default function V5({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  return (
    <Root className="v5">
      <aside className="cm-side">
        <div className="cm-side-in">
          <TodoPanel c={cockpit} />
        </div>
      </aside>
      <main className="v5-main">
        <TopLine c={cockpit} f={f} />
        <Alerts f={f} />
        <Stats f={f} />
        <Services services={cockpit.services} layout="icons" />
        <Containers f={f} view="table" />
      </main>
    </Root>
  );
}
