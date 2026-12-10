import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Alert, ContainerInfo, ServiceWithStatus, Todo } from "../../../shared/types";
import { countByLevel, levelOf, shortPort, stateText } from "../../containers";
import { ago, nf } from "../../format";
import type { Cockpit } from "../useCockpit";
import "./lanceur.css";

type Result =
  | { kind: "add"; key: string; text: string }
  | { kind: "service"; key: string; s: ServiceWithStatus }
  | { kind: "container"; key: string; c: ContainerInfo }
  | { kind: "todo"; key: string; t: Todo }
  | { kind: "alert"; key: string; a: Alert };

const GROUP_LABEL: Record<Result["kind"], string> = { add: "Noter", service: "Ouvrir", container: "Conteneurs", todo: "Tâches", alert: "Alertes" };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Tous les mots de la requête doivent apparaître ; un début de mot compte plus qu'un milieu.
function score(hay: string, q: string): number {
  const h = norm(hay);
  let total = 0;
  for (const w of norm(q).split(/\s+/).filter(Boolean)) {
    const i = h.indexOf(w);
    if (i < 0) return -1;
    total += i === 0 ? 3 : /[\s\-_/.]/.test(h[i - 1]) ? 2 : 1;
  }
  return total;
}

function greeting(d: Date) {
  const h = d.getHours();
  return h < 6 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
}

export default function Lanceur({ cockpit }: { cockpit: Cockpit }) {
  const [q, setQ] = useState("");
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const o = cockpit.overview;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement !== input.current) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo<Result[]>(() => {
    const query = q.trim();
    if (!query) return [];
    if (query === "!") return (o?.alerts ?? []).map((a): Result => ({ kind: "alert", key: `a-${a.id}`, a }));
    if (query.startsWith("+")) return query.length > 1 ? [{ kind: "add", key: "add", text: query.slice(1).trim() }] : [];
    const ranked = <T,>(items: T[], text: (x: T) => string) =>
      items
        .map((x) => ({ x, s: score(text(x), query) }))
        .filter((r) => r.s >= 0)
        .sort((a, b) => b.s - a.s)
        .map((r) => r.x);
    return [
      ...ranked(cockpit.services, (s) => `${s.name} ${s.group} ${s.description ?? ""}`).map((s): Result => ({ kind: "service", key: `s-${s.name}`, s })),
      ...ranked(o?.containers.data ?? [], (c) => `${c.name} ${c.project ?? ""} ${c.image}`).slice(0, 8).map((c): Result => ({ kind: "container", key: `c-${c.id}`, c })),
      ...ranked(cockpit.todos, (t) => `${t.text} ${t.tag ?? ""}`).map((t): Result => ({ kind: "todo", key: `t-${t.id}`, t })),
      ...ranked(o?.alerts ?? [], (a) => `${a.title} ${a.detail ?? ""} ${a.source}`).map((a): Result => ({ kind: "alert", key: `a-${a.id}`, a })),
      { kind: "add", key: "add", text: query },
    ];
  }, [q, cockpit.services, cockpit.todos, o]);

  useEffect(() => setCur(0), [q]);

  async function activate(r: Result) {
    if (r.kind === "service") window.open(r.s.url, "_blank", "noopener,noreferrer");
    else if (r.kind === "todo") await cockpit.toggleTodo(r.t);
    else if (r.kind === "add") {
      if (await cockpit.addTodo(r.text)) setQ("");
    } else setOpen((k) => (k === r.key ? null : r.key));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") setCur((c) => Math.min(results.length - 1, c + 1));
    else if (e.key === "ArrowUp") setCur((c) => Math.max(0, c - 1));
    else if (e.key === "Enter" && results[cur]) void activate(results[cur]);
    else if (e.key === "Escape") {
      setQ("");
      input.current?.blur();
    } else return;
    e.preventDefault();
  }

  const urgent = o?.alerts.filter((a) => a.level !== "info") ?? [];
  const counts = countByLevel(o?.containers.data ?? []);
  const temps = o?.climate.data?.units.map((u) => u.roomTemp).filter((t): t is number => t !== null) ?? [];
  const inside = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
  const openTodos = cockpit.todos.filter((t) => !t.done);

  return (
    <div className="d5">
      <div className="d5-col">
        <h1 className="d5-hello">
          {greeting(new Date())}.{" "}
          <span className="d5-soft">
            {!o
              ? cockpit.error
                ? `Le tableau de bord ne répond pas (${cockpit.error}).`
                : "Je regarde le NAS…"
              : urgent.length === 0
                ? "Tout tourne, rien à signaler."
                : counts.crit > 0
                  ? `${counts.crit} conteneur${counts.crit > 1 ? "s" : ""} en panne, et ${urgent.length} point${urgent.length > 1 ? "s" : ""} à voir.`
                  : `Tout tourne, mais ${urgent.length} point${urgent.length > 1 ? "s" : ""} ${urgent.length > 1 ? "méritent" : "mérite"} un œil.`}
          </span>
        </h1>

        <div className="d5-search">
          <input
            ref={input}
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ouvrir un service, chercher un conteneur… (+ noter, ! alertes)"
            aria-label="Rechercher"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls="d5-results"
            aria-activedescendant={results[cur] ? `d5-r-${results[cur].key}` : undefined}
            spellCheck={false}
          />
          <kbd>/</kbd>
        </div>
        {cockpit.actionError && (
          <p className="d5-error">
            {cockpit.actionError} <button onClick={cockpit.clearActionError}>ok</button>
          </p>
        )}

        {q.trim() ? (
          <ul className="d5-results" id="d5-results" role="listbox">
            {results.map((r, i) => (
              <li key={r.key}>
                {(i === 0 || results[i - 1].kind !== r.kind) && <div className="d5-results-group">{GROUP_LABEL[r.kind]}</div>}
                <div
                  id={`d5-r-${r.key}`}
                  role="option"
                  aria-selected={i === cur}
                  className={`d5-result ${i === cur ? "d5-result-on" : ""}`}
                  onMouseMove={() => setCur(i)}
                  onClick={() => activate(r)}
                >
                  <ResultRow r={r} expanded={open === r.key} />
                </div>
              </li>
            ))}
            {results.length === 0 && <li className="d5-soft">Tape la suite de la tâche après le +.</li>}
          </ul>
        ) : (
          <>
            <Tiles services={cockpit.services} />
            {o && (
              <div className="d5-facts">
                <Fact label="alertes" value={String(urgent.length)} hot={urgent.length > 0} onClick={() => setQ("!")} sub={o.alerts.length > urgent.length ? `+ ${o.alerts.length - urgent.length} info · voir tout` : "voir tout"} />
                <Fact label="conteneurs actifs" value={`${counts.ok + counts.warn}`} sub={`sur ${o.containers.data?.length ?? 0}`} hot={counts.crit > 0} />
                <Fact label="en ce moment" value={o.energy.data?.currentPowerW != null ? `${nf(o.energy.data.currentPowerW)} W` : "—"} sub={o.energy.data ? `hier ${nf(o.energy.data.yesterdayKwh, 1)} kWh` : undefined} />
                <Fact label="à l'intérieur" value={inside != null ? `${nf(inside, 1)}°` : "—"} sub={o.climate.data?.outdoorTemp != null ? `dehors ${nf(o.climate.data.outdoorTemp, 1)}°` : undefined} />
                <Fact label="à faire" value={String(openTodos.length)} sub={openTodos[0]?.text} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function ResultRow({ r, expanded }: { r: Result; expanded: boolean }) {
  switch (r.kind) {
    case "service":
      return (
        <>
          <span className="d5-icon">{r.s.icon ?? "•"}</span>
          <span className="d5-main">
            {r.s.name} <span className="d5-soft">{r.s.description ?? r.s.group}</span>
          </span>
          <span className="d5-soft d5-url">{r.s.url.replace(/^https?:\/\//, "")}</span>
          <span className={`d5-pill d5-pill-${r.s.status}`}>{r.s.status === "ok" ? "en ligne" : r.s.status === "crit" ? "hors ligne" : r.s.status === "warn" ? "démarre" : "—"}</span>
        </>
      );
    case "container": {
      const l = levelOf(r.c);
      return (
        <>
          <span className="d5-icon">▣</span>
          <span className="d5-main">
            {r.c.name} <span className="d5-soft">{r.c.project?.replace(/^ix-/, "") ?? ""}</span>
            {expanded && (
              <span className="d5-more">
                {r.c.image} · {r.c.status}
                {r.c.ports.length > 0 && ` · ${r.c.ports.map(shortPort).join(", ")}`}
                {r.c.state === "running" ? ` · démarré ${ago(r.c.startedAt)}` : r.c.finishedAt ? ` · arrêté ${ago(r.c.finishedAt)}` : ""}
              </span>
            )}
          </span>
          <span className={`d5-pill d5-pill-${l === "ok" ? "ok" : l === "info" ? "unknown" : l}`}>{stateText(r.c)}</span>
        </>
      );
    }
    case "todo":
      return (
        <>
          <span className="d5-icon">{r.t.done ? "☑" : "☐"}</span>
          <span className={`d5-main ${r.t.done ? "d5-done" : ""}`}>{r.t.text}</span>
          <span className="d5-soft">{r.t.done ? "⏎ rouvrir" : "⏎ cocher"}</span>
        </>
      );
    case "alert":
      return (
        <>
          <span className="d5-icon">!</span>
          <span className="d5-main">
            {r.a.title}
            {r.a.detail && <span className="d5-more">{r.a.detail}</span>}
          </span>
          <span className={`d5-pill d5-pill-${r.a.level === "info" ? "unknown" : r.a.level}`}>{r.a.source}</span>
        </>
      );
    case "add":
      return (
        <>
          <span className="d5-icon">+</span>
          <span className="d5-main">
            Noter « {r.text} »
          </span>
          <span className="d5-soft">⏎ ajouter à la liste</span>
        </>
      );
  }
}

function Tiles({ services }: { services: ServiceWithStatus[] }) {
  const groups = [...new Set(services.map((s) => s.group))];
  return (
    <div className="d5-tiles">
      {groups.map((g) => (
        <section key={g}>
          <h2>{g}</h2>
          <div className="d5-tile-grid">
            {services
              .filter((s) => s.group === g)
              .map((s) => (
                <a key={s.name} href={s.url} target="_blank" rel="noreferrer noopener" className={`d5-tile ${s.status === "crit" ? "d5-tile-down" : ""}`}>
                  <span className="d5-tile-icon" aria-hidden>{s.icon ?? "•"}</span>
                  <span className="d5-tile-name">{s.name}</span>
                  {s.status === "crit" && <span className="d5-tile-flag">hors ligne</span>}
                </a>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Fact({ label, value, sub, hot, hint, onClick }: { label: string; value: string; sub?: string; hot?: boolean; hint?: string; onClick?: () => void }) {
  const body = (
    <>
      <span className={`d5-fact-value ${hot ? "d5-hot" : ""}`}>{value}</span>
      <span className="d5-fact-label">{label}</span>
      {(sub ?? hint) && <span className="d5-fact-sub">{sub ?? hint}</span>}
    </>
  );
  return onClick ? (
    <button className="d5-fact" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="d5-fact">{body}</div>
  );
}
