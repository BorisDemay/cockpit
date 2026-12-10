import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ContainerInfo, Level } from "../../../shared/types";
import { countByLevel, levelOf, RANK, shortPort } from "../../containers";
import { ago, bytes, duration, eur, nf } from "../../format";
import type { Cockpit } from "../useCockpit";
import "./console.css";

const TABS = ["vue", "conteneurs", "stockage", "maison", "tâches"] as const;
type Tab = (typeof TABS)[number];

const TAG: Record<Level | "unknown", string> = { crit: "CRIT", warn: "WARN", info: "INFO", ok: " OK ", unknown: " ?? " };
const SPARK = "▁▂▃▄▅▆▇█";

function bar(pct: number, width: number) {
  const n = Math.round((Math.max(0, Math.min(100, pct)) / 100) * width);
  return (
    <span className="d2-bar" aria-hidden>
      <span className={pct >= 90 ? "d2-red" : pct >= 80 ? "d2-amber" : "d2-green"}>{"█".repeat(n)}</span>
      <span className="d2-dim">{"░".repeat(width - n)}</span>
    </span>
  );
}

function spark(values: number[]) {
  // Échelle min → max : sur des valeurs proches, partir de zéro donnerait une ligne plate.
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  return values.map((v) => SPARK[Math.min(7, Math.floor(((v - min) / span) * 7.999))]).join("");
}

function Box({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`d2-box ${className ?? ""}`}>
      <h2>
        <span>{title}</span>
        {right && <span className="d2-box-right">{right}</span>}
      </h2>
      {children}
    </section>
  );
}

export default function Console({ cockpit }: { cockpit: Cockpit }) {
  const [tab, setTab] = useState<Tab>("vue");
  const [sel, setSel] = useState({ conteneurs: 0, tâches: 0 });
  const [filter, setFilter] = useState("");
  const [mode, setMode] = useState<"normal" | "filtre" | "ajout">("normal");
  const [draft, setDraft] = useState("");
  const [showStopped, setShowStopped] = useState(false);
  const [detail, setDetail] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const inputRef = useRef<HTMLInputElement>(null);
  const o = cockpit.overview;

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const containers = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (o?.containers.data ?? [])
      .filter((c) => (showStopped || c.state !== "exited") && (!q || `${c.name} ${c.image} ${c.project ?? ""}`.toLowerCase().includes(q)))
      .sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)] || a.name.localeCompare(b.name));
  }, [o, filter, showStopped]);

  const todos = useMemo(
    () => [...cockpit.todos].sort((a, b) => Number(a.done) - Number(b.done) || (b.doneAt ?? "").localeCompare(a.doneAt ?? "")),
    [cockpit.todos],
  );

  const listLen = tab === "conteneurs" ? containers.length : tab === "tâches" ? todos.length : 0;
  const cur = tab === "conteneurs" || tab === "tâches" ? Math.min(sel[tab], Math.max(0, listLen - 1)) : 0;

  // Raccourcis clavier façon outil de terminal.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (mode !== "normal" || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).tagName === "INPUT") return;
      const move = (d: number) => {
        if (tab !== "conteneurs" && tab !== "tâches") return;
        setSel((s) => ({ ...s, [tab]: Math.max(0, Math.min(listLen - 1, cur + d)) }));
      };
      const k = e.key;
      if (k >= "1" && k <= "5") setTab(TABS[Number(k) - 1]);
      else if (k === "j" || k === "ArrowDown") move(1);
      else if (k === "k" || k === "ArrowUp") move(-1);
      else if (k === "g") move(-Infinity);
      else if (k === "G") move(Infinity);
      else if (k === "r") cockpit.refresh();
      else if (k === "/" ) {
        setTab("conteneurs");
        setMode("filtre");
      } else if (k === "a" && tab === "conteneurs") setShowStopped((v) => !v);
      else if (k === "Enter" && tab === "conteneurs") setDetail((v) => !v);
      else if ((k === "x" || k === " ") && tab === "tâches" && todos[cur]) cockpit.toggleTodo(todos[cur]);
      else if (k === "o") {
        setTab("tâches");
        setMode("ajout");
      } else if (k === "Escape") {
        setFilter("");
        setDetail(false);
      } else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, tab, cur, listLen, todos, cockpit]);

  useEffect(() => {
    if (mode !== "normal") inputRef.current?.focus();
  }, [mode]);

  useEffect(() => {
    document.querySelector(".d2-row-sel")?.scrollIntoView({ block: "nearest" });
  }, [cur, tab]);

  const host = o?.host.data;
  const memPct = host ? Math.round(((host.memory.totalBytes - host.memory.availableBytes) / host.memory.totalBytes) * 100) : 0;
  const counts = countByLevel(o?.containers.data ?? []);
  const openTodos = cockpit.todos.filter((t) => !t.done).length;

  return (
    <div className="d2">
      <header className="d2-title">
        <span className="d2-amber">cockpit</span>
        {host && (
          <>
            <span>{host.hostname}</span>
            <span>{host.truenas.version?.replace("TrueNAS-", "truenas ")}</span>
            <span>up {duration(host.uptimeSeconds)}</span>
            <span>load {host.load.map((l) => l.toFixed(2)).join(" ")}</span>
            <span>
              mem {bar(memPct, 10)} {memPct}%
            </span>
          </>
        )}
        <span className="d2-spacer" />
        <span>{clock.toLocaleTimeString("fr-FR")}</span>
      </header>

      <nav className="d2-tabs" role="tablist">
        {TABS.map((t, i) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "d2-tab-on" : ""} onClick={() => setTab(t)}>
            <span className="d2-dim">{i + 1}</span> {t}
            {t === "vue" && o && o.alerts.length > 0 && <span className={o.alerts.some((a) => a.level === "crit") ? "d2-red" : "d2-amber"}> !{o.alerts.length}</span>}
            {t === "conteneurs" && <span className="d2-dim"> {o?.containers.data?.length ?? ""}</span>}
            {t === "tâches" && <span className="d2-dim"> {openTodos}</span>}
          </button>
        ))}
      </nav>

      <main className="d2-main">
        {!o ? (
          <p className="d2-dim">{cockpit.error ? `erreur: ${cockpit.error}` : "chargement…"}</p>
        ) : tab === "vue" ? (
          <Overview cockpit={cockpit} memPct={memPct} counts={counts} />
        ) : tab === "conteneurs" ? (
          <ContainersPane list={containers} cur={cur} detail={detail} onPick={(i) => setSel((s) => ({ ...s, conteneurs: i }))} total={o.containers.data?.length ?? 0} showStopped={showStopped} filter={filter} />
        ) : tab === "stockage" ? (
          <StoragePane cockpit={cockpit} />
        ) : tab === "maison" ? (
          <HomePane cockpit={cockpit} />
        ) : (
          <TodosPane cockpit={cockpit} todos={todos} cur={cur} onPick={(i) => setSel((s) => ({ ...s, tâches: i }))} />
        )}
      </main>

      <footer className="d2-status">
        {mode === "normal" ? (
          <>
            <span className="d2-mode">NORMAL</span>
            {cockpit.actionError ? (
              <span className="d2-red">E: {cockpit.actionError}</span>
            ) : filter ? (
              <span>
                filtre <span className="d2-amber">/{filter}</span> <span className="d2-dim">(échap pour effacer)</span>
              </span>
            ) : (
              <span className="d2-dim">{cockpit.loading ? "rafraîchissement…" : `données ${ago(o?.generatedAt)}`}</span>
            )}
            <span className="d2-spacer" />
            <span className="d2-keys">
              <b>1-5</b> onglet <b>j/k</b> bouger <b>/</b> filtrer <b>a</b> arrêtés <b>⏎</b> détail <b>x</b> cocher <b>o</b> tâche <b>r</b> rafraîchir
            </span>
          </>
        ) : (
          <form
            className="d2-prompt"
            onSubmit={async (e) => {
              e.preventDefault();
              if (mode === "filtre") setFilter(draft);
              else if (draft.trim()) await cockpit.addTodo(draft);
              setDraft("");
              setMode("normal");
            }}
          >
            <span className="d2-mode d2-mode-insert">{mode === "filtre" ? "FILTRE" : "AJOUT"}</span>
            <span className="d2-amber">{mode === "filtre" ? "/" : ":tâche "}</span>
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (mode === "filtre") setFilter(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  if (mode === "filtre") setFilter("");
                  setDraft("");
                  setMode("normal");
                }
              }}
              onBlur={() => mode === "filtre" && setMode("normal")}
              aria-label={mode === "filtre" ? "Filtrer les conteneurs" : "Nouvelle tâche (#tag texte)"}
              spellCheck={false}
            />
          </form>
        )}
      </footer>
    </div>
  );
}

function Overview({ cockpit, memPct, counts }: { cockpit: Cockpit; memPct: number; counts: Record<Level, number> }) {
  const o = cockpit.overview!;
  const host = o.host.data;
  const e = o.energy.data;
  const c = o.climate.data;
  return (
    <div className="d2-grid">
      <Box title="alertes" right={`${o.alerts.length}`} className="d2-span2">
        {o.alerts.length === 0 ? (
          <p className="d2-green">aucune alerte</p>
        ) : (
          <ul className="d2-list">
            {o.alerts.map((a) => (
              <li key={a.id}>
                <span className={`d2-tag d2-tag-${a.level}`}>{TAG[a.level]}</span> <span className="d2-dim">{a.source.padEnd(10, " ")}</span> {a.title}
                {a.detail && <div className="d2-dim d2-indent">{a.detail}</div>}
              </li>
            ))}
          </ul>
        )}
      </Box>
      <Box title="système">
        {host ? (
          <pre className="d2-pre">
            {"mémoire   "}{bar(memPct, 24)} {String(memPct).padStart(3)}% de {bytes(host.memory.totalBytes)}{"\n"}
            {host.pools.map((p) => (
              <span key={p.name}>
                {p.name.padEnd(10, " ")}{bar(p.capacityPct, 24)} {String(p.capacityPct).padStart(3)}% {p.health === "ONLINE" ? <span className="d2-green">online</span> : <span className="d2-red">{p.health.toLowerCase()}</span>}{"\n"}
              </span>
            ))}
            {"\n"}conteneurs <span className="d2-green">{counts.ok} ok</span>  <span className="d2-amber">{counts.warn} warn</span>  <span className="d2-red">{counts.crit} crit</span>  <span className="d2-dim">{counts.info} arrêtés</span>
          </pre>
        ) : (
          <p className="d2-dim">collecteur muet</p>
        )}
      </Box>
      <Box title="énergie" right={e?.currentPowerW != null ? `${nf(e.currentPowerW)} W` : undefined}>
        {e ? (
          <pre className="d2-pre">
            <span className="d2-amber d2-spark">{spark(e.daily.map((d) => d.kwh))}</span>
            {"\n"}
            <span className="d2-dim">{e.daily.length} jours · moy {nf(e.avgDailyKwh, 1)} kWh/j</span>
            {"\n\n"}hier   {nf(e.yesterdayKwh, 1).padStart(7)} kWh  {eur(e.yesterdayCostEur).padStart(10)}
            {"\n"}mois   {nf(e.monthKwh).padStart(7)} kWh  {eur(e.monthCostEur).padStart(10)}
            {"\n"}année  {nf(e.yearKwh).padStart(7)} kWh  {eur(e.yearCostEur).padStart(10)}
          </pre>
        ) : (
          <p className="d2-red">{o.energy.error}</p>
        )}
      </Box>
      <Box title="clims" right={c?.outdoorTemp != null ? `dehors ${nf(c.outdoorTemp, 1)}°` : undefined}>
        {c ? (
          <pre className="d2-pre">
            {c.units.map((u) => (
              <span key={u.name}>
                {u.power ? <span className="d2-amber">●</span> : <span className="d2-dim">○</span>} {u.name.padEnd(15, " ")}
                {u.roomTemp != null ? `${u.roomTemp}°`.padStart(4) : "  —"}
                <span className="d2-dim">{u.power ? ` → ${u.targetTemp}° ${u.mode}` : ""}</span>
                {!u.online && <span className="d2-red"> hors ligne</span>}
                {u.fault && <span className="d2-red"> {u.fault}</span>}
                {"\n"}
              </span>
            ))}
          </pre>
        ) : (
          <p className="d2-red">{o.climate.error}</p>
        )}
      </Box>
      <Box title="services" right={`${cockpit.services.length}`}>
        <ul className="d2-services">
          {cockpit.services.map((s) => (
            <li key={s.name}>
              <a href={s.url} target="_blank" rel="noreferrer noopener">
                <span className={s.status === "ok" ? "d2-green" : s.status === "crit" ? "d2-red" : s.status === "warn" ? "d2-amber" : "d2-dim"}>{s.status === "unknown" ? "·" : "●"}</span> {s.name}
              </a>
            </li>
          ))}
        </ul>
      </Box>
    </div>
  );
}

function ContainersPane({ list, cur, detail, onPick, total, showStopped, filter }: { list: ContainerInfo[]; cur: number; detail: boolean; onPick: (i: number) => void; total: number; showStopped: boolean; filter: string }) {
  const c = list[cur];
  return (
    <Box title="conteneurs" right={`${list.length}/${total}${showStopped ? "" : " · arrêtés masqués"}${filter ? ` · /${filter}` : ""}`} className="d2-fill">
      <div className="d2-table-wrap">
        <table className="d2-table">
          <thead>
            <tr>
              <th>état</th>
              <th>nom</th>
              <th>projet</th>
              <th>image</th>
              <th>depuis</th>
              <th className="d2-r">rst</th>
              <th>ports</th>
            </tr>
          </thead>
          <tbody>
            {list.map((x, i) => {
              const l = levelOf(x);
              return (
                <tr key={x.id} className={i === cur ? "d2-row-sel" : ""} onClick={() => onPick(i)}>
                  <td>
                    <span className={`d2-tag d2-tag-${l}`}>{l === "ok" ? (x.health === "healthy" ? "HLTH" : " RUN") : l === "info" ? "EXIT" : TAG[l]}</span>
                  </td>
                  <td>{x.name}</td>
                  <td className="d2-dim">{x.project?.replace(/^ix-/, "") ?? "-"}</td>
                  <td className="d2-dim d2-ellipsis">{x.image}</td>
                  <td>{x.state === "running" ? ago(x.startedAt).replace("il y a ", "") : x.finishedAt ? ago(x.finishedAt).replace("il y a ", "−") : "-"}</td>
                  <td className="d2-r">{x.restartCount || ""}</td>
                  <td className="d2-dim">{x.ports.map(shortPort).join(" ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <p className="d2-dim">aucun conteneur ne correspond</p>}
      </div>
      {detail && c && (
        <pre className="d2-detail">
          <span className="d2-amber">{c.name}</span> <span className="d2-dim">{c.id}</span>
          {"\n"}image    {c.image}
          {"\n"}statut   {c.status}
          {"\n"}projet   {c.project ?? "-"}
          {"\n"}démarré  {c.startedAt ?? "-"}
          {c.finishedAt && `\narrêté   ${c.finishedAt} (code ${c.exitCode ?? "?"})`}
          {"\n"}ports    {c.ports.join(", ") || "-"}
        </pre>
      )}
    </Box>
  );
}

function StoragePane({ cockpit }: { cockpit: Cockpit }) {
  const src = cockpit.overview!.host;
  const h = src.data;
  if (!h) return <p className="d2-red">collecteur muet {src.error ?? ""}</p>;
  return (
    <div className="d2-grid">
      <Box title="pools" right={`collecte ${ago(h.collectedAt)}${src.stale ? " · PÉRIMÉE" : ""}`} className="d2-span2">
        <pre className="d2-pre">
          {h.pools.map((p) => (
            <span key={p.name}>
              {p.name.padEnd(10, " ")}{bar(p.capacityPct, 40)} {String(p.capacityPct).padStart(3)}%  {bytes(p.allocBytes).padStart(7)} / {bytes(p.sizeBytes).padEnd(7)}{" "}
              {p.health === "ONLINE" ? <span className="d2-green">ONLINE</span> : <span className="d2-red">{p.health}</span>}
              {"  "}
              <span className={p.errors.read + p.errors.write + p.errors.cksum ? "d2-red" : "d2-dim"}>
                r{p.errors.read} w{p.errors.write} c{p.errors.cksum}
              </span>
              {"\n"}
            </span>
          ))}
        </pre>
      </Box>
      <Box title="disques" className="d2-span2">
        <table className="d2-table">
          <thead>
            <tr>
              <th>dev</th>
              <th>modèle</th>
              <th>série</th>
              <th>smart</th>
              <th className="d2-r">temp</th>
              <th className="d2-r">crc</th>
              <th className="d2-r">realloc</th>
              <th className="d2-r">heures</th>
            </tr>
          </thead>
          <tbody>
            {h.disks.map((d) => (
              <tr key={d.device}>
                <td>{d.device}</td>
                <td>{d.model}</td>
                <td className="d2-dim">{d.serial}</td>
                <td>{d.passed === null ? "-" : d.passed ? <span className="d2-green">PASSED</span> : <span className="d2-red">FAILED</span>}</td>
                <td className="d2-r">{d.temperatureC ?? "-"}°</td>
                <td className={`d2-r ${d.crcErrors ? "d2-amber" : ""}`}>{d.crcErrors ?? "-"}</td>
                <td className="d2-r">{d.reallocated ?? "-"}</td>
                <td className="d2-r">{d.powerOnHours != null ? nf(d.powerOnHours) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Box>
      <Box title="protection">
        <pre className="d2-pre">
          tâches snapshot   {h.snapshots.tasksEnabled ? <span className="d2-green">{h.snapshots.tasksEnabled}</span> : <span className="d2-amber">aucune</span>}
          {"\n"}dernier snapshot  {ago(h.snapshots.newestAt)}
          {"\n"}snapshots         {h.snapshots.total}
          {"\n"}backup vault      {h.vaultBackup ? <span className={h.vaultBackup.ok ? "d2-green" : "d2-red"}>{h.vaultBackup.ok ? "ok" : "échec"}</span> : <span className="d2-red">aucun</span>} {h.vaultBackup && <span className="d2-dim">{ago(h.vaultBackup.at)}</span>}
        </pre>
      </Box>
      <Box title="mises à jour" right={`${h.apps.filter((a) => a.upgradeAvailable).length} apps`}>
        <pre className="d2-pre">
          truenas  {h.truenas.updateAvailable ? <span className="d2-amber">{h.truenas.updateAvailable}</span> : <span className="d2-green">à jour</span>}
          {"\n"}
          {h.apps
            .filter((a) => a.upgradeAvailable)
            .map((a) => (
              <span key={a.name}>
                <span className="d2-amber">↑</span> {a.name}
                {"\n"}
              </span>
            ))}
        </pre>
      </Box>
    </div>
  );
}

function HomePane({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview!;
  const e = o.energy.data;
  const c = o.climate.data;
  const ROWS = 12;
  return (
    <div className="d2-grid">
      <Box title="consommation par jour (kWh)" right={e ? `moy ${nf(e.avgDailyKwh, 1)}` : undefined} className="d2-span2">
        {e ? (
          (() => {
            const max = Math.max(...e.daily.map((d) => d.kwh), e.avgDailyKwh) || 1;
            const cells = (v: number) => Math.max(1, Math.round((v / max) * ROWS));
            return (
              <div className="d2-cols" style={{ ["--rows" as string]: ROWS }}>
                <div className="d2-cols-axis d2-dim">
                  <span>{nf(max, 0)}</span>
                  <span>0</span>
                </div>
                <div className="d2-cols-plot">
                  <div className="d2-cols-avg" style={{ bottom: `${(cells(e.avgDailyKwh) / ROWS) * 100}%` }} title={`moyenne ${nf(e.avgDailyKwh, 1)} kWh`} />
                  {e.daily.map((d) => (
                    <div key={d.date} className="d2-col" title={`${d.date} : ${nf(d.kwh, 1)} kWh`}>
                      <div style={{ height: `${(cells(d.kwh) / ROWS) * 100}%` }} />
                      <span className="d2-dim">{d.date.slice(8, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()
        ) : (
          <p className="d2-red">{o.energy.error}</p>
        )}
      </Box>
      <Box title="compteur">
        {e && (
          <pre className="d2-pre">
            puissance  <span className="d2-amber">{e.currentPowerW != null ? `${nf(e.currentPowerW)} W` : "-"}</span>
            {"\n"}tarif      {e.priceKwh ? `${nf(e.priceKwh, 4)} €/kWh` : "-"}
            {"\n"}hier       {nf(e.yesterdayKwh, 1)} kWh · {eur(e.yesterdayCostEur)}
            {"\n"}mois       {nf(e.monthKwh)} kWh · {eur(e.monthCostEur)}
            {"\n"}année      {nf(e.yearKwh)} kWh · {eur(e.yearCostEur)}
            {"\n"}<span className="d2-dim">relevé {ago(e.updatedAt)}</span>
          </pre>
        )}
      </Box>
      <Box title="clims" right={c?.outdoorTemp != null ? `dehors ${nf(c.outdoorTemp, 1)}°` : undefined}>
        {c && (
          <table className="d2-table">
            <thead>
              <tr>
                <th>pièce</th>
                <th className="d2-r">temp</th>
                <th className="d2-r">consigne</th>
                <th>mode</th>
              </tr>
            </thead>
            <tbody>
              {c.units.map((u) => (
                <tr key={u.name} className={u.power ? "" : "d2-dim"}>
                  <td>
                    {u.power ? <span className="d2-amber">●</span> : "○"} {u.name}
                  </td>
                  <td className="d2-r">{u.roomTemp ?? "-"}°</td>
                  <td className="d2-r">{u.power ? `${u.targetTemp}°` : "-"}</td>
                  <td>{!u.online ? <span className="d2-red">hors ligne</span> : u.fault ? <span className="d2-red">{u.fault}</span> : u.power ? u.mode : "off"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Box>
    </div>
  );
}

function TodosPane({ cockpit, todos, cur, onPick }: { cockpit: Cockpit; todos: Cockpit["todos"]; cur: number; onPick: (i: number) => void }) {
  return (
    <Box title="tâches" right={`${todos.filter((t) => !t.done).length} ouvertes · x cocher · o ajouter`} className="d2-fill">
      <ul className="d2-list d2-todos">
        {todos.map((t, i) => (
          <li key={t.id} className={`${i === cur ? "d2-row-sel" : ""} ${t.done ? "d2-dim" : ""}`} onClick={() => onPick(i)} onDoubleClick={() => cockpit.toggleTodo(t)}>
            <span className={t.done ? "d2-green" : ""}>[{t.done ? "x" : " "}]</span> {t.tag && <span className="d2-amber">#{t.tag} </span>}
            <span className={t.done ? "d2-strike" : ""}>{t.text}</span>
          </li>
        ))}
      </ul>
    </Box>
  );
}
