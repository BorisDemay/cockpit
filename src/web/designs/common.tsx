// Briques communes aux maquettes, toutes dérivées du Lanceur : phrase d'accueil, recherche,
// tuiles de services, chiffres clés, alertes et todo. Les couleurs viennent des variables CSS
// de chaque maquette (--bg, --card, --card-hi, --line, --fg, --soft, --accent, --red, --ok, --ok-fg).
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Alert, ContainerInfo, ServiceWithStatus, Todo } from "../../shared/types";
import { countByLevel, levelOf, shortPort, stateText } from "../containers";
import { ago, bytes, nf } from "../format";
import type { Cockpit } from "./useCockpit";
import "./common.css";

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 6 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
}

// Tous les chiffres dont les maquettes ont besoin, calculés une seule fois.
export function useFacts(c: Cockpit) {
  const o = c.overview;
  const alerts = o?.alerts ?? [];
  const urgent = alerts.filter((a) => a.level !== "info").sort((a, b) => Number(b.level === "crit") - Number(a.level === "crit"));
  const containers = o?.containers.data ?? [];
  const counts = countByLevel(containers);
  const host = o?.host.data ?? null;
  const pool = host?.pools.find((p) => p.name !== "boot-pool") ?? host?.pools[0] ?? null;
  const units = o?.climate.data?.units ?? [];
  const temps = units.map((u) => u.roomTemp).filter((t): t is number => t !== null);
  return {
    o,
    alerts,
    urgent,
    infos: alerts.filter((a) => a.level === "info"),
    containers,
    counts,
    running: containers.filter((x) => x.state === "running").length,
    host,
    pool,
    energy: o?.energy.data ?? null,
    units,
    inside: temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
    outside: o?.climate.data?.outdoorTemp ?? null,
    openTodos: c.todos.filter((t) => !t.done),
  };
}
export type Facts = ReturnType<typeof useFacts>;

export function summary(c: Cockpit, f: Facts): string {
  if (!f.o) return c.error ? `Le tableau de bord ne répond pas (${c.error}).` : "Je regarde le NAS…";
  const n = f.urgent.length;
  if (f.counts.crit > 0) return `${plural(f.counts.crit, "conteneur est en panne", "conteneurs sont en panne")}, et ${plural(n, "point", "points")} à voir.`;
  if (n === 0) return "Tout tourne, rien à signaler.";
  return `Tout tourne, mais ${plural(n, "point mérite", "points méritent")} un œil.`;
}

export function Hello({ c, f, className = "" }: { c: Cockpit; f: Facts; className?: string }) {
  return (
    <h1 className={`cm-hello ${className}`}>
      {greeting()}. <span className="cm-soft">{summary(c, f)}</span>
    </h1>
  );
}

export function ActionError({ c }: { c: Cockpit }) {
  if (!c.actionError) return null;
  return (
    <p className="cm-error" role="alert">
      {c.actionError} <button onClick={c.clearActionError}>OK</button>
    </p>
  );
}

/* ---------- Services ---------- */

export function ServiceTiles({ services, big = false }: { services: ServiceWithStatus[]; big?: boolean }) {
  const groups = [...new Set(services.map((s) => s.group))];
  return (
    <div className={`cm-tiles ${big ? "cm-tiles-big" : ""}`}>
      {groups.map((g) => (
        <section key={g}>
          <h2 className="cm-label">{g}</h2>
          <div className="cm-tile-grid">
            {services
              .filter((s) => s.group === g)
              .map((s) => (
                <a key={s.name} href={s.url} target="_blank" rel="noreferrer noopener" className={`cm-tile ${s.status === "crit" ? "cm-tile-down" : ""}`}>
                  <span className="cm-tile-icon" aria-hidden>{s.icon ?? "•"}</span>
                  <span className="cm-tile-text">
                    <span className="cm-tile-name">{s.name}</span>
                    {big && s.description && <span className="cm-tile-desc">{s.description}</span>}
                  </span>
                  {s.status === "crit" && <span className="cm-tile-flag">hors ligne</span>}
                </a>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/* ---------- Chiffres clés ---------- */

export interface FactItem {
  key: string;
  value: string;
  label: string;
  sub?: string;
  hot?: boolean;
  onClick?: () => void;
}

export function factItems(f: Facts, onAlerts?: () => void): FactItem[] {
  const e = f.energy;
  return [
    { key: "alerts", value: String(f.urgent.length), label: f.urgent.length > 1 ? "alertes" : "alerte", sub: f.infos.length ? `+ ${plural(f.infos.length, "info", "infos")}` : "rien d'autre", hot: f.urgent.length > 0, onClick: onAlerts },
    { key: "containers", value: String(f.running), label: "conteneurs actifs", sub: `sur ${f.containers.length}`, hot: f.counts.crit > 0 },
    { key: "power", value: e?.currentPowerW != null ? `${nf(e.currentPowerW)} W` : "—", label: "en ce moment", sub: e ? `hier ${nf(e.yesterdayKwh, 1)} kWh` : undefined },
    { key: "inside", value: f.inside != null ? `${nf(f.inside, 1)}°` : "—", label: "à l'intérieur", sub: f.outside != null ? `dehors ${nf(f.outside, 1)}°` : undefined },
    { key: "disk", value: f.pool ? `${f.pool.capacityPct} %` : "—", label: f.pool ? `de ${f.pool.name} utilisé` : "stockage", sub: f.pool ? `${bytes(f.pool.sizeBytes - f.pool.allocBytes)} libres` : undefined, hot: (f.pool?.capacityPct ?? 0) >= 85 },
  ];
}

export function FactRow({ items, className = "" }: { items: FactItem[]; className?: string }) {
  return (
    <div className={`cm-facts ${className}`}>
      {items.map((it) => {
        const body = (
          <>
            <span className={`cm-fact-value ${it.hot ? "cm-hot" : ""}`}>{it.value}</span>
            <span className="cm-fact-label">{it.label}</span>
            {it.sub && <span className="cm-fact-sub">{it.sub}</span>}
          </>
        );
        return it.onClick ? (
          <button key={it.key} className="cm-fact" onClick={it.onClick}>
            {body}
          </button>
        ) : (
          <div key={it.key} className="cm-fact">
            {body}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Alertes ---------- */

export function AlertList({ alerts, empty = "Rien à signaler." }: { alerts: Alert[]; empty?: string }) {
  if (alerts.length === 0) return <p className="cm-soft cm-empty">{empty}</p>;
  return (
    <ul className="cm-alerts">
      {alerts.map((a) => (
        <li key={a.id} className={`cm-alert cm-alert-${a.level}`}>
          <span className="cm-alert-title">{a.title}</span>
          {a.detail && <span className="cm-alert-detail">{a.detail}</span>}
          <span className="cm-alert-source">{a.source}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Todo ---------- */

export function TodoList({ c, limit, showDone = false }: { c: Cockpit; limit?: number; showDone?: boolean }) {
  const [all, setAll] = useState(false);
  const open = c.todos.filter((t) => !t.done);
  const done = c.todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  const shown = limit && !all ? open.slice(0, limit) : open;
  return (
    <div className="cm-todos">
      <TodoAdd c={c} />
      <ul>
        {shown.map((t) => (
          <TodoItem key={t.id} t={t} c={c} />
        ))}
        {showDone && done.slice(0, 5).map((t) => <TodoItem key={t.id} t={t} c={c} />)}
      </ul>
      {open.length === 0 && <p className="cm-soft cm-empty">Rien à faire.</p>}
      {limit && open.length > limit && (
        <button className="cm-more" onClick={() => setAll((v) => !v)}>
          {all ? "Moins" : `Voir les ${open.length - limit} autres`}
        </button>
      )}
    </div>
  );
}

function TodoItem({ t, c }: { t: Todo; c: Cockpit }) {
  return (
    <li className={t.done ? "cm-todo-done" : ""}>
      <button className="cm-check" role="checkbox" aria-checked={t.done} onClick={() => c.toggleTodo(t)} aria-label={t.done ? "Rouvrir" : "Cocher"}>
        {t.done ? "✓" : ""}
      </button>
      <span className="cm-todo-text">
        {t.text}
        {t.tag && <span className="cm-tag">{t.tag}</span>}
      </span>
    </li>
  );
}

export function TodoAdd({ c }: { c: Cockpit }) {
  const [text, setText] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await c.addTodo(text)) setText("");
  }
  return (
    <form className="cm-add" onSubmit={submit}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ajouter une tâche (#nas pour l'étiquette)" aria-label="Nouvelle tâche" />
      <button type="submit" disabled={!text.trim()}>
        Ajouter
      </button>
    </form>
  );
}

/* ---------- Recherche ---------- */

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

// La barre de recherche ; quand elle est vide, elle affiche `children` à la place des résultats.
export function Search({ c, query, setQuery, autoFocus = false, children }: { c: Cockpit; query: string; setQuery: (q: string) => void; autoFocus?: boolean; children: ReactNode }) {
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const o = c.overview;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key === "/" && !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo<Result[]>(() => {
    const q = query.trim();
    if (!q) return [];
    if (q === "!") return (o?.alerts ?? []).map((a): Result => ({ kind: "alert", key: `a-${a.id}`, a }));
    if (q.startsWith("+")) return q.length > 1 ? [{ kind: "add", key: "add", text: q.slice(1).trim() }] : [];
    const ranked = <T,>(items: T[], text: (x: T) => string) =>
      items
        .map((x) => ({ x, s: score(text(x), q) }))
        .filter((r) => r.s >= 0)
        .sort((a, b) => b.s - a.s)
        .map((r) => r.x);
    return [
      ...ranked(c.services, (s) => `${s.name} ${s.group} ${s.description ?? ""}`).map((s): Result => ({ kind: "service", key: `s-${s.name}`, s })),
      ...ranked(o?.containers.data ?? [], (x) => `${x.name} ${x.project ?? ""} ${x.image}`).slice(0, 8).map((x): Result => ({ kind: "container", key: `c-${x.id}`, c: x })),
      ...ranked(c.todos, (t) => `${t.text} ${t.tag ?? ""}`).map((t): Result => ({ kind: "todo", key: `t-${t.id}`, t })),
      ...ranked(o?.alerts ?? [], (a) => `${a.title} ${a.detail ?? ""} ${a.source}`).map((a): Result => ({ kind: "alert", key: `a-${a.id}`, a })),
      { kind: "add", key: "add", text: q },
    ];
  }, [query, c.services, c.todos, o]);

  useEffect(() => setCur(0), [query]);

  async function activate(r: Result) {
    if (r.kind === "service") window.open(r.s.url, "_blank", "noopener,noreferrer");
    else if (r.kind === "todo") await c.toggleTodo(r.t);
    else if (r.kind === "add") {
      if (await c.addTodo(r.text)) setQuery("");
    } else setOpen((k) => (k === r.key ? null : r.key));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") setCur((i) => Math.min(results.length - 1, i + 1));
    else if (e.key === "ArrowUp") setCur((i) => Math.max(0, i - 1));
    else if (e.key === "Enter" && results[cur]) void activate(results[cur]);
    else if (e.key === "Escape") {
      setQuery("");
      input.current?.blur();
    } else return;
    e.preventDefault();
  }

  return (
    <>
      <div className="cm-search">
        <input
          ref={input}
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ouvrir un service, chercher un conteneur…"
          aria-label="Rechercher"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls="cm-results"
          aria-activedescendant={results[cur] ? `cm-r-${results[cur].key}` : undefined}
          spellCheck={false}
        />
        <kbd>/</kbd>
      </div>
      <ActionError c={c} />
      {query.trim() ? (
        <ul className="cm-results" id="cm-results" role="listbox">
          {results.map((r, i) => (
            <li key={r.key}>
              {(i === 0 || results[i - 1].kind !== r.kind) && <div className="cm-results-group">{GROUP_LABEL[r.kind]}</div>}
              <div id={`cm-r-${r.key}`} role="option" aria-selected={i === cur} className={`cm-result ${i === cur ? "cm-result-on" : ""}`} onMouseMove={() => setCur(i)} onClick={() => activate(r)}>
                <ResultRow r={r} expanded={open === r.key} />
              </div>
            </li>
          ))}
          {results.length === 0 && <li className="cm-soft cm-empty">Tape la suite de la tâche après le +.</li>}
        </ul>
      ) : (
        children
      )}
    </>
  );
}

function ResultRow({ r, expanded }: { r: Result; expanded: boolean }) {
  switch (r.kind) {
    case "service":
      return (
        <>
          <span className="cm-r-icon">{r.s.icon ?? "•"}</span>
          <span className="cm-r-main">
            {r.s.name} <span className="cm-soft">{r.s.description ?? r.s.group}</span>
          </span>
          <Pill level={r.s.status === "unknown" ? "info" : r.s.status}>{r.s.status === "ok" ? "en ligne" : r.s.status === "crit" ? "hors ligne" : r.s.status === "warn" ? "démarre" : "—"}</Pill>
        </>
      );
    case "container": {
      const l = levelOf(r.c);
      return (
        <>
          <span className="cm-r-icon">▣</span>
          <span className="cm-r-main">
            {r.c.name} <span className="cm-soft">{r.c.project?.replace(/^ix-/, "") ?? ""}</span>
            {expanded && (
              <span className="cm-r-more">
                {r.c.image} · {r.c.status}
                {r.c.ports.length > 0 && ` · ${r.c.ports.map(shortPort).join(", ")}`}
                {r.c.state === "running" ? ` · démarré ${ago(r.c.startedAt)}` : r.c.finishedAt ? ` · arrêté ${ago(r.c.finishedAt)}` : ""}
              </span>
            )}
          </span>
          <Pill level={l}>{stateText(r.c)}</Pill>
        </>
      );
    }
    case "todo":
      return (
        <>
          <span className="cm-r-icon">{r.t.done ? "☑" : "☐"}</span>
          <span className={`cm-r-main ${r.t.done ? "cm-todo-done" : ""}`}>{r.t.text}</span>
          <span className="cm-soft cm-r-hint">{r.t.done ? "Entrée : rouvrir" : "Entrée : cocher"}</span>
        </>
      );
    case "alert":
      return (
        <>
          <span className="cm-r-icon">!</span>
          <span className="cm-r-main">
            {r.a.title}
            {r.a.detail && <span className="cm-r-more">{r.a.detail}</span>}
          </span>
          <Pill level={r.a.level}>{r.a.source}</Pill>
        </>
      );
    case "add":
      return (
        <>
          <span className="cm-r-icon">+</span>
          <span className="cm-r-main">Noter « {r.text} »</span>
          <span className="cm-soft cm-r-hint">Entrée : ajouter</span>
        </>
      );
  }
}

export function Pill({ level, children }: { level: "ok" | "info" | "warn" | "crit"; children: ReactNode }) {
  return <span className={`cm-pill cm-pill-${level}`}>{children}</span>;
}

/* ---------- Électricité : barres des derniers jours ---------- */

export function EnergyBars({ daily, days = 14 }: { daily: { date: string; kwh: number }[]; days?: number }) {
  const list = daily.slice(-days);
  const max = Math.max(1, ...list.map((d) => d.kwh));
  return (
    <div className="cm-bars" role="img" aria-label={`Consommation des ${list.length} derniers jours`}>
      {list.map((d) => {
        const date = new Date(`${d.date}T12:00:00`);
        return (
          <div key={d.date} className="cm-bar" title={`${date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} : ${nf(d.kwh, 1)} kWh`}>
            <span className="cm-bar-value">{nf(d.kwh, 0)}</span>
            <span className="cm-bar-fill" style={{ height: `${(d.kwh / max) * 100}%` }} />
            <span className="cm-bar-day">{date.toLocaleDateString("fr-FR", { weekday: "narrow" })}</span>
          </div>
        );
      })}
    </div>
  );
}
