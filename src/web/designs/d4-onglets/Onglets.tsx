import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useEffect, useState } from "react";
import type { ContainerInfo } from "../../../shared/types";
import { groupContainers, levelOf, stateText } from "../../containers";
import { ago, bytes, duration, eur, nf } from "../../format";
import { AlertList, EnergyBars, Hello, Pill, Search, ServiceTiles, TodoList, useFacts, type Facts } from "../common";
import type { Cockpit } from "../useCockpit";
import "./onglets.css";

const TABS = ["services", "alertes", "conteneurs", "stockage", "maison", "todo"] as const;
type Tab = (typeof TABS)[number];

// Le Lanceur, plus des onglets sous la recherche pour aller dans le détail d'un sujet à la fois.
export default function Onglets({ cockpit }: { cockpit: Cockpit }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tab>(() => {
    const h = location.hash.slice(1) as Tab;
    return TABS.includes(h) ? h : "services";
  });
  useEffect(() => history.replaceState(null, "", `#${tab}`), [tab]);
  const f = useFacts(cockpit);
  const e = f.energy;

  const labels: Record<Tab, [string, string | null, boolean?]> = {
    services: ["Services", null],
    alertes: ["Alertes", String(f.urgent.length), f.urgent.length > 0],
    conteneurs: ["Conteneurs", `${f.running}/${f.containers.length}`, f.counts.crit > 0],
    stockage: ["Stockage", f.pool ? `${f.pool.capacityPct} %` : null],
    maison: ["Maison", e?.currentPowerW != null ? `${nf(e.currentPowerW)} W` : null],
    todo: ["À faire", String(f.openTodos.length)],
  };

  return (
    <div className="cm-root d4">
      <div className="d4-col">
        <Hello c={cockpit} f={f} />
        <Search c={cockpit} query={q} setQuery={setQ}>
          <nav className="d4-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className="d4-tab" onClick={() => setTab(t)}>
                {labels[t][0]}
                {labels[t][1] && <span className={`d4-tab-n ${labels[t][2] ? "cm-hot" : ""}`}>{labels[t][1]}</span>}
              </button>
            ))}
          </nav>
          <div className="d4-panel" role="tabpanel">
            {tab === "services" && <ServiceTiles services={cockpit.services} />}
            {tab === "alertes" && <AlertList alerts={[...f.urgent, ...f.infos]} />}
            {tab === "conteneurs" && <Containers list={f.containers} />}
            {tab === "stockage" && <Storage f={f} />}
            {tab === "maison" && <Home f={f} />}
            {tab === "todo" && <TodoList c={cockpit} showDone />}
          </div>
        </Search>
      </div>
    </div>
  );
}

function Containers({ list }: { list: ContainerInfo[] }) {
  const [all, setAll] = useState(false);
  const stopped = list.filter((c) => levelOf(c) === "info").length;
  const shown = all ? list : list.filter((c) => levelOf(c) !== "info");
  return (
    <>
      {stopped > 0 && (
        <label className="d4-toggle">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Afficher les {stopped} arrêtés
        </label>
      )}
      <div className="d4-groups">
        {groupContainers(shown).map((g) => (
          <section key={g.name}>
            <h2 className="cm-label">{g.name}</h2>
            <ul className="d4-rows">
              {g.items.map((c) => (
                <li key={c.id}>
                  <span className="d4-row-name">{c.name}</span>
                  <span className="cm-soft d4-row-when">{c.state === "running" ? `depuis ${ago(c.startedAt).replace("il y a ", "")}` : c.finishedAt ? `arrêté ${ago(c.finishedAt)}` : ""}</span>
                  <Pill level={levelOf(c)}>{stateText(c)}</Pill>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

function Storage({ f }: { f: Facts }) {
  const h = f.host;
  if (!h) return <p className="cm-soft">Pas de données du NAS.</p>;
  const memPct = Math.round((1 - h.memory.availableBytes / h.memory.totalBytes) * 100);
  return (
    <div className="d4-stack">
      <div className="d4-pools">
        {h.pools.map((p) => {
          const errors = p.errors.read + p.errors.write + p.errors.cksum;
          return (
            <div key={p.name} className="d4-card">
              <div className="d4-card-head">
                <span className="d4-big">{p.name}</span>
                <Pill level={p.health === "ONLINE" && errors === 0 ? "ok" : "warn"}>{errors ? `${errors} erreurs` : p.health === "ONLINE" ? "en ligne" : p.health}</Pill>
              </div>
              <div className="d4-meter">
                <span style={{ width: `${p.capacityPct}%` }} className={p.capacityPct >= 85 ? "d4-meter-hot" : ""} />
              </div>
              <p>
                <strong>{p.capacityPct} %</strong> utilisé · {bytes(p.sizeBytes - p.allocBytes)} libres sur {bytes(p.sizeBytes)}
              </p>
            </div>
          );
        })}
      </div>

      <section>
        <h2 className="cm-label">Disques</h2>
        <ul className="d4-rows">
          {h.disks.map((d) => (
            <li key={d.device}>
              <span className="d4-row-name">
                {d.device} <span className="cm-soft">{d.model ?? ""}</span>
              </span>
              <span className="cm-soft d4-row-when">
                {d.temperatureC != null ? `${d.temperatureC} °C` : ""}
                {d.crcErrors ? ` · ${d.crcErrors} erreurs CRC` : ""}
              </span>
              <Pill level={d.passed === false ? "crit" : d.crcErrors ? "warn" : d.passed ? "ok" : "info"}>{d.passed === false ? "SMART en échec" : d.crcErrors ? "à surveiller" : d.passed ? "SMART OK" : "inconnu"}</Pill>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="cm-label">Le reste</h2>
        <ul className="d4-rows">
          <li>
            <span className="d4-row-name">Snapshots</span>
            <span className="cm-soft d4-row-when">{h.snapshots.newestAt ? `le dernier ${ago(h.snapshots.newestAt)}` : "aucun récent"}</span>
            <Pill level={h.snapshots.tasksEnabled > 0 ? "ok" : "warn"}>{h.snapshots.tasksEnabled > 0 ? `${h.snapshots.tasksEnabled} tâches` : "aucune tâche"}</Pill>
          </li>
          <li>
            <span className="d4-row-name">Sauvegarde Vaultwarden</span>
            <span className="cm-soft d4-row-when">{h.vaultBackup ? ago(h.vaultBackup.at) : "jamais"}</span>
            <Pill level={h.vaultBackup?.ok ? "ok" : "crit"}>{h.vaultBackup?.ok ? "OK" : "échec"}</Pill>
          </li>
          <li>
            <span className="d4-row-name">NAS {h.hostname}</span>
            <span className="cm-soft d4-row-when">
              allumé depuis {duration(h.uptimeSeconds)} · mémoire {memPct} %
            </span>
            <Pill level={h.truenas.updateAvailable ? "warn" : "ok"}>{h.truenas.updateAvailable ? `MàJ ${h.truenas.updateAvailable}` : `TrueNAS ${(h.truenas.version ?? "").replace(/^TrueNAS-/, "")}`}</Pill>
          </li>
        </ul>
      </section>
    </div>
  );
}

function Home({ f }: { f: Facts }) {
  const e = f.energy;
  return (
    <div className="d4-stack">
      {e && (
        <section>
          <h2 className="cm-label">Électricité</h2>
          <div className="d4-numbers">
            <div>
              <span className="d4-big">{e.currentPowerW != null ? `${nf(e.currentPowerW)} W` : "—"}</span>
              <span className="cm-soft">en ce moment</span>
            </div>
            <div>
              <span className="d4-big">{nf(e.yesterdayKwh, 1)} kWh</span>
              <span className="cm-soft">hier, {eur(e.yesterdayCostEur)}</span>
            </div>
            <div>
              <span className="d4-big">{eur(e.monthCostEur)}</span>
              <span className="cm-soft">ce mois, {nf(e.monthKwh)} kWh</span>
            </div>
          </div>
          <div className="d4-card">
            <EnergyBars daily={e.daily} days={14} />
          </div>
        </section>
      )}
      <section>
        <h2 className="cm-label">Climatisation{f.outside != null && ` · dehors ${nf(f.outside, 1)}°`}</h2>
        <div className="d4-clims">
          {f.units.map((u) => (
            <div key={u.name} className={`d4-card d4-clim ${u.power ? "d4-clim-on" : ""}`}>
              <span className="d4-clim-name">{u.name}</span>
              <span className="d4-big">{u.roomTemp != null ? `${nf(u.roomTemp, 1)}°` : "—"}</span>
              <span className="cm-soft">
                {!u.online ? "hors ligne" : u.fault ? `panne : ${u.fault}` : u.power ? `allumée, vise ${u.targetTemp ?? "—"}°` : "éteinte"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
