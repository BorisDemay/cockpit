import { Alerts, Containers, Root, Services, Stats, TodoPanel, TopLine, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./v1.css";

// Todo à droite. En haut : alertes en lignes, chiffres, puis une colonne par groupe de services.
export default function V1({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  return (
    <Root className="v1">
      <main className="v1-main">
        <TopLine c={cockpit} f={f} />
        <Alerts f={f} />
        <Stats f={f} />
        <Services services={cockpit.services} layout="columns" />
        <Containers f={f} view="table" />
      </main>
      <aside className="cm-side">
        <div className="cm-side-in">
          <TodoPanel c={cockpit} />
        </div>
      </aside>
    </Root>
  );
}
