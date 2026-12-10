import "@fontsource/ibm-plex-sans-condensed/400.css";
import "@fontsource/ibm-plex-sans-condensed/500.css";
import "@fontsource/ibm-plex-sans-condensed/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Overview, Todo } from "../../../shared/types";
import { countByLevel } from "../../containers";
import { eur, nf } from "../../format";
import type { Cockpit } from "../useCockpit";
import "./chronologie.css";

type Kind = "boot" | "start" | "stop" | "fail" | "backup" | "snapshot" | "todo-new" | "todo-done";

interface Event {
  at: Date;
  kind: Kind;
  text: string;
  detail?: string;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hm = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

// Transforme l'état présent en événements datés : démarrages, arrêts, sauvegardes, tâches.
function buildEvents(o: Overview, todos: Todo[]): Event[] {
  const ev: Event[] = [];
  const host = o.host.data;
  const bootAt = host ? new Date(Date.parse(host.collectedAt) - host.uptimeSeconds * 1000) : null;
  if (bootAt) ev.push({ at: bootAt, kind: "boot", text: "Démarrage du NAS" });

  // Les conteneurs qui démarrent dans la même minute sont regroupés (redémarrage du NAS, déploiement).
  const starts = new Map<string, string[]>();
  for (const c of o.containers.data ?? []) {
    if (c.state === "running" && c.startedAt) {
      const k = c.startedAt.slice(0, 16);
      starts.set(k, [...(starts.get(k) ?? []), c.name]);
    } else if (c.finishedAt) {
      const failed = c.exitCode !== null && c.exitCode !== 0;
      ev.push({ at: new Date(c.finishedAt), kind: failed ? "fail" : "stop", text: `${c.name} s'arrête`, detail: failed ? `code ${c.exitCode}` : undefined });
    }
  }
  for (const [k, names] of starts) {
    const at = new Date(k + ":00Z");
    if (names.length > 3) ev.push({ at, kind: "start", text: `${names.length} conteneurs démarrent`, detail: names.sort().join(", ") });
    else for (const n of names) ev.push({ at, kind: "start", text: `${n} démarre` });
  }

  if (host?.snapshots.newestAt) ev.push({ at: new Date(host.snapshots.newestAt), kind: "snapshot", text: "Dernier snapshot", detail: `${host.snapshots.total} conservés` });
  if (host?.vaultBackup) ev.push({ at: new Date(host.vaultBackup.at), kind: host.vaultBackup.ok ? "backup" : "fail", text: `Backup Vaultwarden ${host.vaultBackup.ok ? "réussi" : "en échec"}`, detail: host.vaultBackup.message });
  // Idem pour les tâches notées d'un coup (import de la liste de départ).
  const noted = new Map<string, Todo[]>();
  for (const t of todos) {
    const k = t.createdAt.slice(0, 16);
    noted.set(k, [...(noted.get(k) ?? []), t]);
    if (t.done && t.doneAt) ev.push({ at: new Date(t.doneAt), kind: "todo-done", text: `Fait : ${t.text}` });
  }
  for (const list of noted.values()) {
    const at = new Date(list[0].createdAt);
    if (list.length > 3) ev.push({ at, kind: "todo-new", text: `${list.length} tâches notées`, detail: list.map((t) => t.text).join(" · ") });
    else for (const t of list) ev.push({ at, kind: "todo-new", text: `Tâche notée : ${t.text}` });
  }
  return ev.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export default function Chronologie({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview;
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="d4">
      {!o ? (
        <p className="d4-dim d4-pad">{cockpit.error ? `Chargement impossible : ${cockpit.error}` : "Chargement…"}</p>
      ) : (
        <>
          <Now cockpit={cockpit} now={now} />
          <Timeline cockpit={cockpit} now={now} />
        </>
      )}
    </div>
  );
}

function Now({ cockpit, now }: { cockpit: Cockpit; now: Date }) {
  const o = cockpit.overview!;
  const e = o.energy.data;
  const c = o.climate.data;
  const counts = countByLevel(o.containers.data ?? []);
  const urgent = o.alerts.filter((a) => a.level !== "info");
  return (
    <aside className="d4-now">
      <div className="d4-now-label">Maintenant</div>
      <div className="d4-clock">{hm(now)}</div>
      <div className="d4-dim">
        {now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} ·{" "}
        <button className="d4-link" onClick={cockpit.refresh} disabled={cockpit.loading}>
          {cockpit.loading ? "actualisation…" : "actualiser"}
        </button>
      </div>

      <section>
        <h2>{urgent.length === 0 ? "Rien d'urgent" : `${urgent.length} point${urgent.length > 1 ? "s" : ""} ouvert${urgent.length > 1 ? "s" : ""}`}</h2>
        <ul className="d4-alerts">
          {o.alerts.map((a) => (
            <li key={a.id} className={`d4-alert-${a.level}`}>
              {a.title}
            </li>
          ))}
        </ul>
      </section>

      <section className="d4-facts">
        <div>
          <span className="d4-dim">Conteneurs</span>
          <span>
            {counts.ok + counts.warn} actifs{counts.crit > 0 && <b className="d4-red"> · {counts.crit} en panne</b>}
          </span>
        </div>
        {e?.currentPowerW != null && (
          <div>
            <span className="d4-dim">Puissance</span>
            <span>{nf(e.currentPowerW)} W</span>
          </div>
        )}
        {c && (
          <div>
            <span className="d4-dim">Dehors</span>
            <span>{c.outdoorTemp != null ? `${nf(c.outdoorTemp, 1)} °C` : "—"}</span>
          </div>
        )}
        {c?.units.map((u) => (
          <div key={u.name}>
            <span className="d4-dim">{u.name}</span>
            <span>
              {u.roomTemp ?? "—"} °C
              <span className={u.power ? "d4-ochre" : "d4-dim"}> {u.power ? `→ ${u.targetTemp}` : "off"}</span>
            </span>
          </div>
        ))}
      </section>

      <section>
        <h2>Accès</h2>
        <div className="d4-services">
          {cockpit.services.map((s) => (
            <a key={s.name} href={s.url} target="_blank" rel="noreferrer noopener" className={s.status === "crit" ? "d4-red" : ""}>
              {s.name}
            </a>
          ))}
        </div>
      </section>
    </aside>
  );
}

function Timeline({ cockpit, now }: { cockpit: Cockpit; now: Date }) {
  const o = cockpit.overview!;
  const events = useMemo(() => buildEvents(o, cockpit.todos), [o, cockpit.todos]);
  const e = o.energy.data;
  const kwhByDay = new Map(e?.daily.map((d) => [d.date, d.kwh]) ?? []);
  const maxKwh = Math.max(...(e?.daily.map((d) => d.kwh) ?? [1]));
  const [text, setText] = useState("");

  const days = Array.from({ length: 30 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
  const byDay = new Map<string, Event[]>();
  for (const ev of events) byDay.set(dayKey(ev.at), [...(byDay.get(dayKey(ev.at)) ?? []), ev]);
  const oldest = days[days.length - 1].getTime();
  const older = events.filter((ev) => ev.at.getTime() < oldest);
  const open = cockpit.todos.filter((t) => !t.done);

  async function add(ev: FormEvent) {
    ev.preventDefault();
    if (await cockpit.addTodo(text)) setText("");
  }

  return (
    <main className="d4-line">
      {cockpit.actionError && (
        <p className="d4-red">
          {cockpit.actionError} <button className="d4-link" onClick={cockpit.clearActionError}>ok</button>
        </p>
      )}
      <section className="d4-future">
        <header className="d4-day-head">
          <div className="d4-date">
            <b>Ensuite</b>
            <span className="d4-dim">{open.length} à faire</span>
          </div>
        </header>
        <ul className="d4-todo">
          {open.map((t) => (
            <li key={t.id}>
              <input type="checkbox" checked={false} onChange={() => cockpit.toggleTodo(t)} aria-label={`Marquer « ${t.text} » comme fait`} />
              <span>{t.text}</span>
              {t.tag && <span className="d4-tag">{t.tag}</span>}
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="d4-add">
          <input value={text} onChange={(ev) => setText(ev.target.value)} placeholder="+ #tag noter une tâche" aria-label="Nouvelle tâche" maxLength={330} />
        </form>
      </section>

      {days.map((d, i) => {
        const key = dayKey(d);
        const list = byDay.get(key) ?? [];
        const kwh = kwhByDay.get(key);
        const label = i === 0 ? "Aujourd'hui" : i === 1 ? "Hier" : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
        const newMonth = i === 0 || d.getDate() === new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        return (
          <div key={key}>
            {newMonth && i > 0 && <div className="d4-month">{d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</div>}
            <section className={`d4-day ${list.length === 0 ? "d4-day-quiet" : ""} ${d.getDay() === 0 || d.getDay() === 6 ? "d4-weekend" : ""}`}>
              <div className="d4-date">
                <b>{label}</b>
                {kwh != null && (
                  <span className="d4-kwh" title={`${nf(kwh, 1)} kWh${e?.priceKwh ? ` · ${eur(kwh * e.priceKwh)}` : ""}`}>
                    <span className="d4-kwh-bar" style={{ width: `${(kwh / maxKwh) * 100}%` }} />
                    <span className="d4-mono">{nf(kwh, 1)} kWh</span>
                  </span>
                )}
                {i === 0 && e?.currentPowerW != null && (
                  <span className="d4-kwh">
                    <span className="d4-mono d4-dim">en cours · {nf(e.currentPowerW)} W</span>
                  </span>
                )}
              </div>
              <ol className="d4-events">
                {list.map((ev, j) => (
                  <li key={j} className={`d4-ev d4-ev-${ev.kind}`}>
                    <time className="d4-mono">{hm(ev.at)}</time>
                    <span className="d4-mark" aria-hidden />
                    <span>
                      {ev.text}
                      {ev.detail && <span className="d4-detail">{ev.detail}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        );
      })}

      {older.length > 0 && (
        <details className="d4-older">
          <summary>
            Plus ancien · {older.length} événement{older.length > 1 ? "s" : ""}
          </summary>
          <ol className="d4-events">
            {older.map((ev, j) => (
              <li key={j} className={`d4-ev d4-ev-${ev.kind}`}>
                <time className="d4-mono">{ev.at.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" })}</time>
                <span className="d4-mark" aria-hidden />
                <span>
                  {ev.text}
                  {ev.detail && <span className="d4-detail">{ev.detail}</span>}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </main>
  );
}
