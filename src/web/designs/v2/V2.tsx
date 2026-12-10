import { Alerts, Containers, Root, Services, Stats, TodoPanel, TopLine, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./v2.css";

// Todo à gauche. En haut : chiffres en cases à côté des alertes, puis une rangée par groupe de services.
export default function V2({ cockpit }: { cockpit: Cockpit }) {
  const f = useFacts(cockpit);
  return (
    <Root className="v2">
      <aside className="cm-side">
        <div className="cm-side-in">
          <TodoPanel c={cockpit} />
        </div>
      </aside>
      <main className="v2-main">
        <TopLine c={cockpit} f={f} />
        <div className="v2-top">
          <Stats f={f} view="boxes" />
          <Alerts f={f} />
        </div>
        <Services services={cockpit.services} layout="rows" />
        <Containers f={f} view="groups" />
      </main>
    </Root>
  );
}
