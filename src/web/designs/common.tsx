// Briques communes aux maquettes, toutes tirées de « Clair » : en-tête, alertes, chiffres,
// services, conteneurs et todo. Chaque maquette ne fait que les ranger à sa façon.
import { useState, type FormEvent, type ReactNode } from "react";
import type { ContainerInfo, Level, ServiceWithStatus, Todo } from "../../shared/types";
import { countByLevel, groupContainers, levelOf, RANK, shortPort, stateText } from "../containers";
import { ago, bytes, nf } from "../format";
import type { Cockpit } from "./useCockpit";
import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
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
  const host = o?.host.data ?? null;
  const units = o?.climate.data?.units ?? [];
  const temps = units.map((u) => u.roomTemp).filter((t): t is number => t !== null);
  return {
    o,
    urgent,
    infos: alerts.filter((a) => a.level === "info"),
    containers,
    counts: countByLevel(containers),
    running: containers.filter((x) => x.state === "running").length,
    pool: host?.pools.find((p) => p.name !== "boot-pool") ?? host?.pools[0] ?? null,
    energy: o?.energy.data ?? null,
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

// La racine de chaque maquette : thème clair commun, plus la classe de mise en page.
export function Root({ className, children }: { className: string; children: ReactNode }) {
  return <div className={`cm-root ${className}`}>{children}</div>;
}

// Une ligne : la phrase d'état à gauche, l'heure de mise à jour et « Actualiser » à droite.
export function TopLine({ c, f, hello = true }: { c: Cockpit; f: Facts; hello?: boolean }) {
  const at = f.o ? new Date(f.o.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <header className="cm-topline">
      {hello ? (
        <h1 className="cm-hello">
          {greeting()}. <span className="cm-soft">{summary(c, f)}</span>
        </h1>
      ) : (
        <strong className="cm-brand">cockpit</strong>
      )}
      <span className="cm-refresh">
        {at && <span className="cm-soft">Mis à jour à {at}</span>}
        <button onClick={c.refresh} disabled={c.loading}>
          {c.loading ? "…" : "Actualiser"}
        </button>
      </span>
      {c.actionError && (
        <p className="cm-error" role="alert">
          {c.actionError} <button onClick={c.clearActionError}>OK</button>
        </p>
      )}
    </header>
  );
}

/* ---------- Alertes ---------- */

// rows : une ligne par alerte ; cards : une grille de cartes titre + détail.
export function Alerts({ f, view = "rows" }: { f: Facts; view?: "rows" | "cards" }) {
  if (!f.o) return null;
  const list = (alerts: typeof f.urgent) => (
    <ul className={view === "rows" ? "cm-arows" : "cm-acards"}>
      {alerts.map((a) => (
        <li key={a.id} className={`cm-alert-${a.level}`} title={a.detail}>
          <span className="cm-a-title">{a.title}</span>
          {a.detail && <span className="cm-a-detail">{a.detail}</span>}
          <span className="cm-a-source">{a.source}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="cm-alerts">
      {f.urgent.length > 0 ? list(f.urgent) : <p className="cm-allgood">Aucune alerte.</p>}
      {f.infos.length > 0 && (
        <details className="cm-infos">
          <summary>Et {plural(f.infos.length, "information", "informations")}</summary>
          {list(f.infos)}
        </details>
      )}
    </div>
  );
}

/* ---------- Chiffres ---------- */

export interface Stat {
  key: string;
  value: string;
  label: string;
  sub?: string;
  hot?: boolean;
}

export function stats(f: Facts): Stat[] {
  const e = f.energy;
  return [
    { key: "containers", value: `${f.running}`, label: "conteneurs actifs", sub: `sur ${f.containers.length}`, hot: f.counts.crit > 0 },
    { key: "power", value: e?.currentPowerW != null ? `${nf(e.currentPowerW)} W` : "—", label: "en ce moment", sub: e ? `hier ${nf(e.yesterdayKwh, 1)} kWh` : undefined },
    { key: "inside", value: f.inside != null ? `${nf(f.inside, 1)}°` : "—", label: "à l'intérieur", sub: f.outside != null ? `dehors ${nf(f.outside, 1)}°` : undefined },
    { key: "disk", value: f.pool ? `${f.pool.capacityPct} %` : "—", label: f.pool ? `de ${f.pool.name} utilisé` : "stockage", sub: f.pool ? `${bytes(f.pool.sizeBytes - f.pool.allocBytes)} libres` : undefined, hot: (f.pool?.capacityPct ?? 0) >= 85 },
  ];
}

// row : une rangée séparée par des filets ; boxes : des cases ; chips : une ligne de pastilles.
export function Stats({ f, view = "row" }: { f: Facts; view?: "row" | "boxes" | "chips" }) {
  if (!f.o) return null;
  if (view === "chips")
    return (
      <div className="cm-chips">
        {stats(f).map((s) => (
          <span key={s.key} className="cm-chip" title={s.sub}>
            <strong className={s.hot ? "cm-hot" : ""}>{s.value}</strong> {s.label}
          </span>
        ))}
      </div>
    );
  return (
    <div className={view === "row" ? "cm-stats" : "cm-boxes"}>
      {stats(f).map((s) => (
        <div key={s.key} className="cm-stat">
          <span className={`cm-stat-value ${s.hot ? "cm-hot" : ""}`}>{s.value}</span>
          <span className="cm-stat-label">{s.label}</span>
          {s.sub && <span className="cm-stat-sub">{s.sub}</span>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Services ---------- */

type ServiceLayout = "grid" | "columns" | "rows" | "flat" | "icons";

// Tous les services, rangés de cinq façons possibles. Aucun n'est caché.
export function Services({ services, layout }: { services: ServiceWithStatus[]; layout: ServiceLayout }) {
  const groups = [...new Set(services.map((s) => s.group))].map((g) => ({ g, items: services.filter((s) => s.group === g) }));
  const tile = (s: ServiceWithStatus, desc = false) => (
    <a key={s.name} href={s.url} target="_blank" rel="noreferrer noopener" className={`cm-tile ${s.status === "crit" ? "cm-tile-down" : ""}`} title={s.description}>
      <span className="cm-tile-icon" aria-hidden>{s.icon ?? "•"}</span>
      <span className="cm-tile-text">
        <span className="cm-tile-name">{s.name}</span>
        {desc && s.description && <span className="cm-tile-desc">{s.description}</span>}
      </span>
      {s.status === "crit" && <span className="cm-tile-flag">hors ligne</span>}
    </a>
  );

  if (layout === "flat") return <div className={`cm-svc cm-svc-flat`}>{services.map((s) => tile(s, true))}</div>;
  if (layout === "columns")
    return (
      <div className="cm-svc cm-svc-columns" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
        {groups.map(({ g, items }) => (
          <section key={g}>
            <h3 className="cm-label">{g}</h3>
            <div className="cm-svc-stack">{items.map((s) => tile(s))}</div>
          </section>
        ))}
      </div>
    );
  return (
    <div className={`cm-svc cm-svc-${layout}`}>
      {groups.map(({ g, items }) => (
        <section key={g}>
          <h3 className="cm-label">{g}</h3>
          <div className="cm-svc-grid">{items.map((s) => tile(s))}</div>
        </section>
      ))}
    </div>
  );
}

/* ---------- Conteneurs ---------- */

const sinceText = (c: ContainerInfo) =>
  c.state === "running" ? `depuis ${ago(c.startedAt).replace("il y a ", "")}` : c.finishedAt ? `arrêté ${ago(c.finishedAt)}` : "";

export function Pill({ level, children }: { level: Level; children: ReactNode }) {
  return <span className={`cm-pill cm-pill-${level}`}>{children}</span>;
}

// table : un tableau trié ; groups : une liste par projet ; cards : une carte par projet ; columns : liste compacte en colonnes.
export function Containers({ f, view }: { f: Facts; view: "table" | "groups" | "cards" | "columns" }) {
  const [all, setAll] = useState(false);
  if (!f.o) return null;
  const list = f.containers;
  const stopped = list.filter((c) => levelOf(c) === "info").length;
  const shown = all ? list : list.filter((c) => levelOf(c) !== "info");
  const sorted = [...shown].sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)] || a.name.localeCompare(b.name));
  const project = (c: ContainerInfo) => c.project?.replace(/^ix-/, "") ?? "—";

  return (
    <section className="cm-containers">
      <div className="cm-section-head">
        <h2 className="cm-h2">
          Conteneurs <span className="cm-soft">{f.running} actifs sur {list.length}</span>
        </h2>
        {stopped > 0 && (
          <label className="cm-toggle">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Afficher les {stopped} arrêtés
          </label>
        )}
      </div>

      {view === "table" && (
        <table className="cm-table">
          <thead>
            <tr>
              <th>Nom</th>
              <th>Projet</th>
              <th>Ports</th>
              <th>Depuis</th>
              <th>État</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((c) => (
              <tr key={c.id}>
                <td className="cm-strong">{c.name}</td>
                <td className="cm-soft">{project(c)}</td>
                <td className="cm-soft">{c.ports.map(shortPort).join(", ")}</td>
                <td className="cm-soft">{sinceText(c)}</td>
                <td>
                  <Pill level={levelOf(c)}>{stateText(c)}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {view === "columns" && (
        <ul className="cm-ccols">
          {sorted.map((c) => (
            <li key={c.id} title={`${c.image} · ${c.status}`}>
              <span className={`cm-dot cm-dot-${levelOf(c)}`} aria-label={stateText(c)} />
              <span className="cm-strong">{c.name}</span>
              <span className="cm-soft">{levelOf(c) === "ok" ? sinceText(c) : stateText(c)}</span>
            </li>
          ))}
        </ul>
      )}

      {(view === "groups" || view === "cards") && (
        <div className={view === "groups" ? "cm-cgroups" : "cm-ccards"}>
          {groupContainers(shown).map((g) => (
            <section key={g.name}>
              <h3 className="cm-label">
                {g.name} <span className="cm-soft">{g.items.length}</span>
              </h3>
              <ul>
                {g.items.map((c) => (
                  <li key={c.id}>
                    <span className="cm-strong">{c.name}</span>
                    {view === "groups" && <span className="cm-soft">{sinceText(c)}</span>}
                    <Pill level={levelOf(c)}>{stateText(c)}</Pill>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

/* ---------- Todo ---------- */

// La todo pour une colonne latérale : titre, champ d'ajout, tâches ouvertes, puis les dernières faites.
export function TodoPanel({ c }: { c: Cockpit }) {
  const [showDone, setShowDone] = useState(false);
  const open = c.todos.filter((t) => !t.done);
  const done = c.todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  return (
    <div className="cm-todos">
      <h2 className="cm-h2">
        À faire <span className="cm-count">{open.length}</span>
      </h2>
      <TodoAdd c={c} />
      <ul>
        {open.map((t) => (
          <TodoItem key={t.id} t={t} c={c} />
        ))}
        {showDone && done.slice(0, 10).map((t) => <TodoItem key={t.id} t={t} c={c} />)}
      </ul>
      {open.length === 0 && <p className="cm-soft">Rien à faire.</p>}
      {done.length > 0 && (
        <button className="cm-more" onClick={() => setShowDone((v) => !v)}>
          {showDone ? "Masquer les tâches faites" : `Voir les ${Math.min(done.length, 10)} dernières faites`}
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

function TodoAdd({ c }: { c: Cockpit }) {
  const [text, setText] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await c.addTodo(text)) setText("");
  }
  return (
    <form className="cm-add" onSubmit={submit}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Nouvelle tâche (#nas pour l'étiquette)" aria-label="Nouvelle tâche" />
      <button type="submit" disabled={!text.trim()}>
        Ajouter
      </button>
    </form>
  );
}
