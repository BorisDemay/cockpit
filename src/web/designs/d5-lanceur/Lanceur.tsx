import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useState } from "react";
import { FactRow, factItems, Hello, Search, ServiceTiles, useFacts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./lanceur.css";

// La page de démarrage d'origine : une phrase, une recherche, les services, cinq chiffres.
export default function Lanceur({ cockpit }: { cockpit: Cockpit }) {
  const [q, setQ] = useState("");
  const f = useFacts(cockpit);
  const items = factItems(f, () => setQ("!")).filter((it) => it.key !== "disk");
  items.push({ key: "todos", value: String(f.openTodos.length), label: "à faire", sub: f.openTodos[0]?.text });

  return (
    <div className="cm-root d5">
      <div className="d5-col">
        <Hello c={cockpit} f={f} />
        <Search c={cockpit} query={q} setQuery={setQ} autoFocus>
          <div className="d5-tiles">
            <ServiceTiles services={cockpit.services} />
          </div>
          {f.o && <FactRow items={items} className="d5-facts" />}
        </Search>
      </div>
    </div>
  );
}
