// Les blocs du tableau de bord : barre du haut, alertes, services, conteneurs et todo.
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import type { ContainerInfo, ServiceWithStatus, Todo } from "../shared/types";
import { countByLevel, levelOf, RANK, stateText } from "./containers";
import { ago, bytes, eur, nf } from "./format";
import { LogOut } from "lucide-react";
import { HUES, Logo, ServiceIcon } from "./icons";
import { ThemeToggle } from "./theme";
import type { Cockpit } from "./useCockpit";

export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

// Tous les chiffres dont la page a besoin, calculés une seule fois.
export function useFacts(c: Cockpit) {
  const o = c.overview;
  const alerts = o?.alerts ?? [];
  const containers = o?.containers.data ?? [];
  const host = o?.host.data ?? null;
  const temps = (o?.climate.data?.units ?? []).map((u) => u.roomTemp).filter((t): t is number => t !== null);
  return {
    o,
    urgent: alerts.filter((a) => a.level !== "info").sort((a, b) => Number(b.level === "crit") - Number(a.level === "crit")),
    infos: alerts.filter((a) => a.level === "info"),
    containers,
    counts: countByLevel(containers),
    running: containers.filter((x) => x.state === "running").length,
    pool: host?.pools.find((p) => p.name !== "boot-pool") ?? host?.pools[0] ?? null,
    energy: o?.energy.data ?? null,
    inside: temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
    outside: o?.climate.data?.outdoorTemp ?? null,
  };
}
export type Facts = ReturnType<typeof useFacts>;

export function summary(c: Cockpit, f: Facts): string {
  if (!f.o) return c.error ? `Le tableau de bord ne répond pas (${c.error}).` : "Chargement…";
  const n = f.urgent.length;
  if (f.counts.crit > 0) return `${plural(f.counts.crit, "conteneur est en panne", "conteneurs sont en panne")}, et ${plural(n, "point", "points")} à voir.`;
  if (n === 0) return "Tout tourne, rien à signaler.";
  return `Tout tourne, mais ${plural(n, "point mérite", "points méritent")} un œil.`;
}

/* ---------- Barre du haut ---------- */

const shortDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

function energyDetail(e: NonNullable<Facts["energy"]>): string {
  const split = e.hcKwh > 0 ? ` (heures pleines ${nf(e.hpKwh, 1)}, creuses ${nf(e.hcKwh, 1)})` : "";
  return `${nf(e.kwh, 1)} kWh${split}${e.complete ? "" : ", journée incomplète"}${e.tariff ? ` · ${e.tariff}` : ""}`;
}

export function TopBar({ c, f, search, onLogout }: { c: Cockpit; f: Facts; search: ReactNode; onLogout: () => void }) {
  const e = f.energy;
  const at = f.o ? new Date(f.o.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null;
  const chips = f.o
    ? [
        { key: "c", value: `${f.running}`, label: "conteneurs actifs", title: `sur ${f.containers.length}`, hot: f.counts.crit > 0 },
        { key: "e", value: e ? eur(e.costEur) : "—", label: e && !e.isYesterday ? `le ${shortDay(e.date)}` : "hier", title: e ? energyDetail(e) : undefined },
        { key: "t", value: f.inside != null ? `${nf(f.inside, 1)}°` : "—", label: "à l'intérieur", title: f.outside != null ? `dehors ${nf(f.outside, 1)}°` : undefined },
        { key: "d", value: f.pool ? `${f.pool.capacityPct} %` : "—", label: f.pool ? `de ${f.pool.name} utilisé` : "stockage", title: f.pool ? `${bytes(f.pool.sizeBytes - f.pool.allocBytes)} libres` : undefined, hot: (f.pool?.capacityPct ?? 0) >= 85 },
      ]
    : [];
  return (
    <header className="bar">
      <strong className="brand">
        <Logo /> cockpit
      </strong>
      <div className="chips">
        {chips.map((s) => (
          <span key={s.key} className="chip" title={s.title}>
            <strong className={s.hot ? "hot" : ""}>{s.value}</strong> {s.label}
          </span>
        ))}
      </div>
      <span className="bar-actions">
        <a href="/ci" className="bar-link" title="Les CI de tous les projets">CI</a>
        <TodoMenu c={c} />
        {search}
        <ThemeToggle />
        <button onClick={c.refresh} disabled={c.loading} title={at ? `Mis à jour à ${at}` : undefined}>
          {c.loading ? "…" : "Actualiser"}
        </button>
        <button className="icon-button" onClick={onLogout} aria-label="Déconnexion" title="Déconnexion">
          <LogOut size={19} strokeWidth={2} aria-hidden />
        </button>
      </span>
    </header>
  );
}

/* ---------- Alertes ---------- */

export function Alerts({ f }: { f: Facts }) {
  if (!f.o) return null;
  const list = (alerts: typeof f.urgent) => (
    <ul className="alerts">
      {alerts.map((a) => (
        <li key={a.id} className={`alert-${a.level}`}>
          <span className="alert-source">{a.source}</span>
          <span className="alert-title">{a.title}</span>
          {a.detail && <span className="alert-detail">{a.detail}</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <div>
      {f.urgent.length > 0 && list(f.urgent)}
      {f.infos.length > 0 && (
        <details className="infos">
          <summary>Et {plural(f.infos.length, "information", "informations")}</summary>
          {list(f.infos)}
        </details>
      )}
    </div>
  );
}

/* ---------- Services ---------- */

// Une colonne par catégorie, dans l'ordre de config/services.json, les services empilés dessous.
export function Services({ services }: { services: ServiceWithStatus[] }) {
  const groups = [...new Set(services.map((s) => s.group))];
  return (
    <div className="services" style={{ gridTemplateColumns: `repeat(${groups.length}, minmax(0, 1fr))` }}>
      {groups.map((g, i) => (
        <section key={g} className={`service-group hue-${i % HUES}`}>
          <h3>{g}</h3>
          <div className="service-grid">
            {services.filter((s) => s.group === g).map(tile)}
          </div>
        </section>
      ))}
    </div>
  );
}

function tile(s: ServiceWithStatus) {
  return (
    <a key={s.name} href={s.url} target="_blank" rel="noreferrer noopener" className={`tile ${s.status === "crit" ? "tile-down" : ""}`} title={s.description}>
      <span className="tile-icon">
        <ServiceIcon icon={s.icon} name={s.name} />
      </span>
      <span className="tile-text">
        <span className="tile-name">{s.name}</span>
        {s.description && <span className="tile-desc">{s.description}</span>}
      </span>
      {s.status === "crit" && <span className="tile-flag">hors ligne</span>}
    </a>
  );
}

/* ---------- Conteneurs ---------- */

const sinceText = (c: ContainerInfo) =>
  c.state === "running" ? `depuis ${ago(c.startedAt).replace("il y a ", "")}` : c.finishedAt ? `arrêté ${ago(c.finishedAt)}` : "";

export function Containers({ f }: { f: Facts }) {
  const [all, setAll] = useState(false);
  if (!f.o) return null;
  if (f.o.containers.error) return <p className="error">Conteneurs indisponibles : {f.o.containers.error}</p>;
  const list = f.containers;
  const stopped = list.filter((c) => levelOf(c) === "info").length;
  const shown = (all ? list : list.filter((c) => levelOf(c) !== "info")).sort((a, b) => RANK[levelOf(a)] - RANK[levelOf(b)] || a.name.localeCompare(b.name));
  return (
    <section>
      <div className="section-head">
        <h2>
          Conteneurs <span className="soft">{f.running} actifs sur {list.length}</span>
        </h2>
        {stopped > 0 && (
          <label className="toggle">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Afficher les {stopped} arrêtés
          </label>
        )}
      </div>
      <ul className="ctrs">
        {shown.map((c) => (
          <li key={c.id} title={`${c.image} · ${c.status}`}>
            <span className={`dot dot-${levelOf(c)}`} aria-label={stateText(c)} />
            <span className="ctr-name">{c.name}</span>
            <span className="soft">{levelOf(c) === "ok" ? sinceText(c) : stateText(c)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Todo ---------- */

// La todo tient dans un bouton « À faire » de la barre du haut ; un clic déroule la liste.
// Échap ou un clic en dehors la referme.
export function TodoMenu({ c }: { c: Cockpit }) {
  const [open, setOpen] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const todos = c.todos.filter((t) => !t.done);
  const done = c.todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="todo-menu" ref={ref}>
      <button className={`todo-button ${open ? "todo-button-on" : ""}`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        À faire {todos.length > 0 && <span className="count">{todos.length}</span>}
      </button>
      {open && (
        <div className="todo-panel">
          <TodoAdd c={c} />
          {todos.length > 0 ? (
            <ul className="todo-list">
              {todos.map((t) => (
                <TodoItem key={t.id} t={t} c={c} />
              ))}
            </ul>
          ) : (
            <p className="soft">Rien à faire.</p>
          )}
          {showDone && done.length > 0 && (
            <>
              <p className="todo-done-title">Faites récemment</p>
              <ul className="todo-list">
                {done.slice(0, 10).map((t) => (
                  <TodoItem key={t.id} t={t} c={c} />
                ))}
              </ul>
            </>
          )}
          {done.length > 0 && (
            <button className="more" onClick={() => setShowDone((v) => !v)}>
              {showDone ? "Masquer les tâches faites" : `Voir les ${Math.min(done.length, 10)} dernières faites`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function TodoItem({ t, c }: { t: Todo; c: Cockpit }) {
  return (
    <li className={t.done ? "todo-done" : ""}>
      <button className="check" role="checkbox" aria-checked={t.done} onClick={() => c.toggleTodo(t)} aria-label={t.done ? "Rouvrir" : "Cocher"}>
        {t.done ? "✓" : ""}
      </button>
      <span className="todo-text">
        <TodoText t={t} c={c} />
        {t.tag && <span className="tag">{t.tag}</span>}
      </span>
    </li>
  );
}

// Le texte d'une tâche se modifie sur place : un clic pour écrire, Entrée ou un clic ailleurs enregistre,
// Échap annule. Un texte vidé reprend sa valeur d'avant.
function TodoText({ t, c }: { t: Todo; c: Cockpit }) {
  const ref = useRef<HTMLSpanElement>(null);

  // Le texte reste hors du contrôle de React pendant l'édition : on le remet à jour quand il change ailleurs.
  useLayoutEffect(() => {
    if (ref.current && document.activeElement !== ref.current) ref.current.textContent = t.text;
  }, [t.text]);

  function save() {
    const el = ref.current;
    if (!el) return;
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 300);
    if (!text) el.textContent = t.text;
    else if (text !== t.text) c.editTodo(t, text);
    else el.textContent = t.text;
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLSpanElement>) {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === "Escape") {
      e.stopPropagation(); // ne referme pas le panneau
      e.currentTarget.textContent = t.text;
      e.currentTarget.blur();
    }
  }

  return (
    <span
      ref={ref}
      className="todo-edit"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      role="textbox"
      aria-label="Texte de la tâche"
      onBlur={save}
      onKeyDown={onKeyDown}
    />
  );
}

export function TodoAdd({ c, placeholder = "Nouvelle tâche (#nas pour l'étiquette)" }: { c: Cockpit; placeholder?: string }) {
  const [text, setText] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await c.addTodo(text)) setText("");
  }
  return (
    <form className="add" onSubmit={submit}>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Nouvelle tâche" />
      <button type="submit" disabled={!text.trim()}>
        Ajouter
      </button>
    </form>
  );
}

export function ErrorLine({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <p className="error" role="alert">
      {children} {onClose && <button onClick={onClose}>OK</button>}
    </p>
  );
}
