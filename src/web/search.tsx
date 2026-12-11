// Recherche : un champ dans la barre du haut ; dès qu'on tape, la page s'estompe et les résultats
// s'affichent en grand au centre, mis à jour à chaque touche.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Alert, ContainerInfo, ServiceWithStatus, Todo } from "../shared/types";
import { levelOf, shortPort, stateText } from "./containers";
import { ago } from "./format";
import { hueClass, ServiceIcon } from "./icons";
import type { Cockpit } from "./useCockpit";

// Le tableau de bord est servi par le NAS lui-même : son adresse est celle de la page.
const NAS = window.location.hostname;

type Result =
  | { kind: "service"; key: string; s: ServiceWithStatus; hue: string }
  | { kind: "container"; key: string; c: ContainerInfo; url: string | null }
  | { kind: "todo"; key: string; t: Todo }
  | { kind: "alert"; key: string; a: Alert }
  | { kind: "add"; key: string; text: string };

const GROUP: Record<Result["kind"], string> = { service: "Services", container: "Conteneurs", todo: "Tâches", alert: "Alertes", add: "Todo" };

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Chaque mot tapé doit se retrouver dans un des champs. Un nom compte plus qu'un mot-clé, qui compte plus
// que le reste ; un début de mot compte plus qu'un milieu. Un milieu de mot n'est accepté que dans le nom
// (« fin » trouve Jellyfin, mais « son » ne trouve pas « maison »). Renvoie 0 si un mot ne se trouve nulle part.
export function score(fields: [string | null | undefined, number][], query: string): number {
  const words = norm(query).split(/\s+/).filter(Boolean);
  let total = 0;
  for (const w of words) {
    let best = 0;
    for (const [text, weight] of fields) {
      if (!text) continue;
      const h = norm(text);
      for (let i = h.indexOf(w); i >= 0; i = h.indexOf(w, i + 1)) {
        const where = i === 0 ? 3 : /[\s\-_/.:·]/.test(h[i - 1]) ? 2 : weight === 3 ? 1 : 0;
        best = Math.max(best, where * weight);
      }
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

// Un conteneur s'ouvre sur son service s'il en a un, sinon sur son port exposé au réseau local.
function containerUrl(c: ContainerInfo, services: ServiceWithStatus[]): string | null {
  const s = services.find((x) => x.container === c.name);
  if (s) return s.url;
  for (const p of c.ports) {
    const i = p.lastIndexOf(":");
    const ip = i < 0 ? null : p.slice(0, i);
    // Tout port publié hors loopback est joignable à l'adresse par laquelle on consulte le NAS
    const loopback = ip !== null && (ip.startsWith("127.") || ip === "::1" || ip === "[::1]");
    if (!loopback) return `http://${NAS}:${p.slice(i + 1)}`;
  }
  return null;
}

function ranked<T>(items: T[], fields: (x: T) => [string | null | undefined, number][], q: string): T[] {
  return items
    .map((x) => ({ x, s: score(fields(x), q) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((r) => r.x);
}

export function useSearch(c: Cockpit) {
  const [query, setQuery] = useState("");
  const [cur, setCur] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = query.trim();

  const results = useMemo<Result[]>(() => {
    if (!q) return [];
    const containers = c.overview?.containers.data ?? [];
    const kw = (k?: string[]) => k?.join(" ");
    return [
      ...ranked(c.services, (s) => [[s.name, 3], [kw(s.keywords), 2], [s.description, 2], [s.group, 1], [s.url, 1]], q).map((s): Result => ({ kind: "service", key: `s-${s.name}`, s, hue: hueClass(c.services, s.group) })),
      ...ranked(containers, (x) => [[x.name, 3], [kw(x.keywords), 2], [x.project, 1], [x.image, 1], [x.ports.join(" "), 1]], q)
        .slice(0, 10)
        .map((x): Result => ({ kind: "container", key: `c-${x.id}`, c: x, url: containerUrl(x, c.services) })),
      ...ranked(c.todos, (t) => [[t.text, 2], [t.tag, 2]], q).slice(0, 6).map((t): Result => ({ kind: "todo", key: `t-${t.id}`, t })),
      ...ranked(c.overview?.alerts ?? [], (a) => [[a.title, 2], [a.detail, 1], [a.source, 1]], q).map((a): Result => ({ kind: "alert", key: `a-${a.id}`, a })),
      { kind: "add", key: "add", text: q },
    ];
  }, [q, c.services, c.todos, c.overview]);

  useEffect(() => setCur(0), [q]);

  // « / » ou Ctrl+K pour aller dans la recherche depuis n'importe où.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const el = document.activeElement;
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable);
      if ((e.key === "/" && !typing) || (e.key === "k" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function close() {
    setQuery("");
    input.current?.blur();
  }

  async function activate(r: Result) {
    if (r.kind === "service") window.open(r.s.url, "_blank", "noopener,noreferrer");
    else if (r.kind === "container" && r.url) window.open(r.url, "_blank", "noopener,noreferrer");
    else if (r.kind === "todo") await c.toggleTodo(r.t);
    else if (r.kind === "add" && (await c.addTodo(r.text))) setQuery("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") setCur((i) => Math.min(results.length - 1, i + 1));
    else if (e.key === "ArrowUp") setCur((i) => Math.max(0, i - 1));
    else if (e.key === "Enter" && results[cur]) void activate(results[cur]);
    else if (e.key === "Escape") close();
    else return;
    e.preventDefault();
  }

  return { query, setQuery, active: q.length > 0, results, cur, setCur, activate, onKeyDown, input, close };
}
export type SearchState = ReturnType<typeof useSearch>;

export function SearchBox({ s }: { s: SearchState }) {
  return (
    <div className="search">
      <input
        ref={s.input}
        type="search"
        value={s.query}
        onChange={(e) => s.setQuery(e.target.value)}
        onKeyDown={s.onKeyDown}
        placeholder="Rechercher…"
        aria-label="Rechercher un service, un conteneur, une tâche"
        role="combobox"
        aria-expanded={s.active}
        aria-controls="search-results"
        aria-activedescendant={s.active && s.results[s.cur] ? `r-${s.results[s.cur].key}` : undefined}
        spellCheck={false}
        autoComplete="off"
      />
      {!s.query && <kbd>/</kbd>}
    </div>
  );
}

export function SearchResults({ s }: { s: SearchState }) {
  const list = useRef<HTMLUListElement>(null);
  // Garde la ligne choisie au clavier visible.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [s.cur]);

  const found = s.results.length - 1; // la dernière ligne est toujours « ajouter à la todo »
  return (
    <div className="results" role="dialog" aria-label="Résultats de la recherche">
      {found === 0 && <p className="results-empty">Rien ne correspond à « {s.query.trim()} ».</p>}
      <ul ref={list} id="search-results" role="listbox">
        {s.results.map((r, i) => (
          <li key={r.key}>
            {(i === 0 || s.results[i - 1].kind !== r.kind) && <div className="results-group">{GROUP[r.kind]}</div>}
            <div
              id={`r-${r.key}`}
              role="option"
              aria-selected={i === s.cur}
              className={`result ${clickable(r) ? "result-link" : ""}`}
              onMouseMove={() => i !== s.cur && s.setCur(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => s.activate(r)}
            >
              <Row r={r} />
            </div>
          </li>
        ))}
      </ul>
      <p className="results-help">↑ ↓ pour choisir · Entrée pour ouvrir · Échap pour fermer</p>
    </div>
  );
}

const clickable = (r: Result) => r.kind === "service" || r.kind === "todo" || r.kind === "add" || (r.kind === "container" && r.url !== null);

function Row({ r }: { r: Result }) {
  switch (r.kind) {
    case "service":
      return (
        <Line icon={<span className={`result-tint ${r.hue}`}><ServiceIcon icon={r.s.icon} name={r.s.name} size={30} /></span>} title={r.s.name} sub={[r.s.description, r.s.group, r.s.url.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ")} keywords={r.s.keywords}>
          <span className={`pill pill-${r.s.status === "unknown" ? "info" : r.s.status}`}>{r.s.status === "crit" ? "hors ligne" : r.s.status === "warn" ? "démarre" : r.s.status === "ok" ? "en ligne" : "lien"}</span>
        </Line>
      );
    case "container": {
      const c = r.c;
      const when = c.state === "running" ? `démarré ${ago(c.startedAt)}` : c.finishedAt ? `arrêté ${ago(c.finishedAt)}` : "";
      const sub = [c.project?.replace(/^ix-/, ""), c.image.split("@")[0], c.ports.map(shortPort).join(", "), when].filter(Boolean).join(" · ");
      return (
        <Line icon={<span className={`dot dot-${levelOf(c)}`} />} title={c.name} sub={sub} keywords={c.keywords}>
          <span className={`pill pill-${levelOf(c)}`}>{stateText(c)}</span>
        </Line>
      );
    }
    case "todo":
      return (
        <Line icon={r.t.done ? "☑" : "☐"} title={r.t.text} sub={r.t.tag ? `#${r.t.tag}` : undefined} done={r.t.done}>
          <span className="result-hint">{r.t.done ? "Entrée : rouvrir" : "Entrée : cocher"}</span>
        </Line>
      );
    case "alert":
      return (
        <Line icon="!" title={r.a.title} sub={r.a.detail}>
          <span className={`pill pill-${r.a.level}`}>{r.a.source}</span>
        </Line>
      );
    case "add":
      return (
        <Line icon="+" title={`Ajouter « ${r.text} » à la todo`}>
          <span className="result-hint">Entrée</span>
        </Line>
      );
  }
}

function Line({ icon, title, sub, keywords, done, children }: { icon: ReactNode; title: string; sub?: string; keywords?: string[]; done?: boolean; children?: ReactNode }) {
  return (
    <>
      <span className="result-icon" aria-hidden>{icon}</span>
      <span className="result-main">
        <span className={`result-title ${done ? "todo-done-text" : ""}`}>{title}</span>
        {sub && <span className="result-sub">{sub}</span>}
        {keywords && keywords.length > 0 && <span className="result-kw">{keywords.slice(0, 6).join(" · ")}</span>}
      </span>
      {children}
    </>
  );
}
