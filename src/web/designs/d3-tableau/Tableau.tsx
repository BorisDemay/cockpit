import "@fontsource/archivo/400.css";
import "@fontsource/archivo/500.css";
import "@fontsource/archivo/700.css";
import "@fontsource/archivo/800.css";
import { useState, type FormEvent, type ReactNode } from "react";
import type { ContainerInfo, Level } from "../../../shared/types";
import { countByLevel, groupContainers, levelOf, stateText } from "../../containers";
import { ago, bytes, eur, nf } from "../../format";
import type { Cockpit } from "../useCockpit";
import "./tableau.css";

const LEVEL_WORD: Record<Level, string> = { crit: "Critique", warn: "Attention", info: "Info", ok: "OK" };

function Section({ n, title, aside, children }: { n: number; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="d3-section">
      <header className="d3-section-head">
        <span className="d3-section-n">{String(n).padStart(2, "0")}</span>
        <h2>{title}</h2>
        {aside && <div className="d3-section-aside">{aside}</div>}
      </header>
      <div className="d3-section-body">{children}</div>
    </section>
  );
}

export default function Tableau({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview;
  const now = new Date();
  return (
    <div className="d3">
      <header className="d3-top">
        <strong>cockpit</strong>
        <span>{o?.host.data?.hostname ?? ""}</span>
        <span>{now.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
        <span className="d3-grow" />
        <span>{o ? `Données de ${new Date(o.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : ""}</span>
        <button onClick={cockpit.refresh} disabled={cockpit.loading}>{cockpit.loading ? "…" : "Actualiser"}</button>
      </header>
      {cockpit.error && <p className="d3-error">Chargement impossible : {cockpit.error}</p>}
      {cockpit.actionError && (
        <p className="d3-error">
          {cockpit.actionError} <button onClick={cockpit.clearActionError}>OK</button>
        </p>
      )}
      {o && <Body cockpit={cockpit} />}
    </div>
  );
}

function Body({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview!;
  const ctrs = o.containers.data ?? [];
  const counts = countByLevel(ctrs);
  const host = o.host.data;
  const pool = host?.pools.find((p) => p.name !== "boot-pool") ?? host?.pools[0];
  const e = o.energy.data;
  const urgent = o.alerts.filter((a) => a.level !== "info").length;

  return (
    <>
      <div className="d3-hero">
        <Figure label="Alertes" value={String(urgent)} red={urgent > 0} sub={`${o.alerts.length - urgent} info en plus`} />
        <Figure label="Conteneurs actifs" value={String(ctrs.filter((c) => c.state === "running").length)} unit={`/${ctrs.length}`} sub={counts.crit ? `${counts.crit} en panne` : "aucun en panne"} red={counts.crit > 0} />
        <Figure label={pool ? `Pool ${pool.name}` : "Stockage"} value={pool ? String(pool.capacityPct) : "—"} unit="%" sub={pool ? `${bytes(pool.sizeBytes - pool.allocBytes)} libres` : ""} red={(pool?.capacityPct ?? 0) >= 80} />
        <Figure label="Puissance" value={e?.currentPowerW != null ? nf(e.currentPowerW / 1000, 2) : "—"} unit="kW" sub={e ? `hier ${nf(e.yesterdayKwh, 1)} kWh` : ""} />
      </div>

      <Section n={1} title="Alertes" aside={o.alerts.length === 0 ? "Aucune" : `${o.alerts.length}`}>
        {o.alerts.length === 0 ? (
          <p className="d3-quiet">Rien à signaler.</p>
        ) : (
          <table className="d3-table d3-alerts">
            <tbody>
              {o.alerts.map((a) => (
                <tr key={a.id}>
                  <td className={`d3-lvl d3-lvl-${a.level}`}>{LEVEL_WORD[a.level]}</td>
                  <td>
                    <div className="d3-strong">{a.title}</div>
                    {a.detail && <div className="d3-gray">{a.detail}</div>}
                  </td>
                  <td className="d3-gray d3-right">{a.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section n={2} title="Conteneurs" aside={<Legend />}>
        <Matrix containers={ctrs} />
      </Section>

      <Section n={3} title="Stockage" aside={host ? `Collecte ${ago(host.collectedAt)}` : undefined}>
        {!host ? (
          <p className="d3-quiet">Pas de données du collecteur.</p>
        ) : (
          <>
            <div className="d3-pools">
              {host.pools.map((p) => {
                const errs = p.errors.read + p.errors.write + p.errors.cksum;
                return (
                  <div key={p.name} className="d3-pool">
                    <div className="d3-pool-n">
                      {p.capacityPct}
                      <small>%</small>
                    </div>
                    <div className="d3-pool-meta">
                      <div className="d3-strong">{p.name}</div>
                      <div className="d3-gray">
                        {bytes(p.allocBytes)} / {bytes(p.sizeBytes)} · {p.health}
                        {errs > 0 && <span className="d3-red"> · {errs} erreurs</span>}
                      </div>
                      <div className="d3-track">
                        <div style={{ width: `${p.capacityPct}%` }} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <table className="d3-table">
              <thead>
                <tr>
                  <th>Disque</th>
                  <th>Modèle</th>
                  <th>SMART</th>
                  <th className="d3-right">Temp.</th>
                  <th className="d3-right">CRC</th>
                  <th className="d3-right">Heures</th>
                </tr>
              </thead>
              <tbody>
                {host.disks.map((d) => (
                  <tr key={d.device}>
                    <td className="d3-strong">{d.device}</td>
                    <td>{d.model}</td>
                    <td className={d.passed === false ? "d3-red" : ""}>{d.passed === null ? "—" : d.passed ? "OK" : "Échec"}</td>
                    <td className="d3-right">{d.temperatureC ?? "—"} °C</td>
                    <td className={`d3-right ${d.crcErrors ? "d3-red" : ""}`}>{d.crcErrors ?? "—"}</td>
                    <td className="d3-right">{d.powerOnHours != null ? nf(d.powerOnHours) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="d3-kv">
              <div>
                <dt>Snapshots planifiés</dt>
                <dd className={host.snapshots.tasksEnabled ? "" : "d3-red"}>{host.snapshots.tasksEnabled || "Aucun"}</dd>
              </div>
              <div>
                <dt>Dernier snapshot</dt>
                <dd>{ago(host.snapshots.newestAt)}</dd>
              </div>
              <div>
                <dt>Backup Vaultwarden</dt>
                <dd className={host.vaultBackup?.ok ? "" : "d3-red"}>{host.vaultBackup ? `${host.vaultBackup.ok ? "OK" : "Échec"}, ${ago(host.vaultBackup.at)}` : "Aucun"}</dd>
              </div>
              <div>
                <dt>Apps à mettre à jour</dt>
                <dd>{host.apps.filter((a) => a.upgradeAvailable).length}</dd>
              </div>
            </dl>
          </>
        )}
      </Section>

      <Section n={4} title="Électricité" aside={e?.priceKwh ? `${nf(e.priceKwh, 4)} €/kWh` : undefined}>
        {e ? <Energy e={e} /> : <p className="d3-red">{o.energy.error}</p>}
      </Section>

      <Section n={5} title="Climatisation" aside={o.climate.data?.outdoorTemp != null ? `Extérieur ${nf(o.climate.data.outdoorTemp, 1)} °C` : undefined}>
        {o.climate.data ? (
          <div className="d3-rooms">
            {o.climate.data.units.map((u) => (
              <div key={u.name} className={u.power ? "" : "d3-room-off"}>
                <div className="d3-room-t">
                  {u.roomTemp ?? "—"}
                  <small>°</small>
                </div>
                <div className="d3-strong">{u.name}</div>
                <div className="d3-gray">{!u.online ? "Hors ligne" : u.fault ? <span className="d3-red">{u.fault}</span> : u.power ? `${u.mode === "heat" ? "Chauffe" : u.mode === "cool" ? "Froid" : u.mode} → ${u.targetTemp} °` : "Éteinte"}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="d3-red">{o.climate.error}</p>
        )}
      </Section>

      <Section n={6} title="Services" aside={`${cockpit.services.length}`}>
        <div className="d3-services">
          {[...new Set(cockpit.services.map((s) => s.group))].map((g) => (
            <div key={g}>
              <h3>{g}</h3>
              <ul>
                {cockpit.services
                  .filter((s) => s.group === g)
                  .map((s) => (
                    <li key={s.name}>
                      <a href={s.url} target="_blank" rel="noreferrer noopener">
                        {s.name}
                      </a>
                      {s.status === "crit" && <span className="d3-red"> ●</span>}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section n={7} title="À faire" aside={`${cockpit.todos.filter((t) => !t.done).length} ouvertes`}>
        <Todos cockpit={cockpit} />
      </Section>
    </>
  );
}

function Figure({ label, value, unit, sub, red }: { label: string; value: string; unit?: string; sub?: string; red?: boolean }) {
  return (
    <div className="d3-figure">
      <div className="d3-figure-label">{label}</div>
      <div className={`d3-figure-value ${red ? "d3-red" : ""}`}>
        {value}
        {unit && <span className="d3-figure-unit">{unit}</span>}
      </div>
      {sub && <div className="d3-figure-sub">{sub}</div>}
    </div>
  );
}

function Legend() {
  return (
    <span className="d3-legend">
      <span><i className="d3-sq d3-sq-ok" /> actif</span>
      <span><i className="d3-sq d3-sq-warn" /> transitoire</span>
      <span><i className="d3-sq d3-sq-crit" /> en panne</span>
      <span><i className="d3-sq d3-sq-info" /> arrêté</span>
    </span>
  );
}

// Une ligne par projet, un carré par conteneur : on voit d'un coup d'œil où sont les trous.
function Matrix({ containers }: { containers: ContainerInfo[] }) {
  const [hover, setHover] = useState<ContainerInfo | null>(null);
  const groups = groupContainers(containers).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
  return (
    <div className="d3-matrix-wrap">
      <div className="d3-matrix">
        {groups.map((g) => (
          <div key={g.name} className="d3-matrix-row">
            <span className="d3-matrix-name">{g.name}</span>
            <span className="d3-matrix-cells">
              {g.items.map((c) => (
                <i
                  key={c.id}
                  className={`d3-sq d3-sq-${levelOf(c)} ${hover?.id === c.id ? "d3-sq-on" : ""}`}
                  title={`${c.name} · ${stateText(c)}`}
                  onMouseEnter={() => setHover(c)}
                  onMouseLeave={() => setHover(null)}
                />
              ))}
            </span>
            <span className="d3-matrix-count">{g.items.length}</span>
          </div>
        ))}
      </div>
      <div className="d3-matrix-detail" aria-live="polite">
        {hover ? (
          <>
            <div className="d3-strong">{hover.name}</div>
            <div>{stateText(hover)}</div>
            <div className="d3-gray">{hover.image}</div>
            <div className="d3-gray">{hover.state === "running" ? `Démarré ${ago(hover.startedAt)}` : hover.finishedAt ? `Arrêté ${ago(hover.finishedAt)}` : hover.status}</div>
          </>
        ) : (
          <div className="d3-gray">Survolez un carré pour voir le conteneur.</div>
        )}
      </div>
    </div>
  );
}

function Energy({ e }: { e: NonNullable<Cockpit["overview"]>["energy"]["data"] & object }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 900, H = 170, P = 4;
  const vals = e.daily.map((d) => d.kwh);
  const max = Math.ceil(Math.max(...vals, e.avgDailyKwh) / 10) * 10;
  const x = (i: number) => P + (i / Math.max(1, vals.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const path = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const i = hover ?? vals.length - 1;
  return (
    <div className="d3-energy">
      <div className="d3-energy-stats">
        <div>
          <div className="d3-gray">{hover === null ? "Hier" : new Date(e.daily[i].date + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</div>
          <div className="d3-mid">{nf(vals[i], 1)} kWh</div>
          {hover === null && <div className="d3-gray">{eur(e.yesterdayCostEur)}</div>}
        </div>
        <div>
          <div className="d3-gray">Ce mois-ci</div>
          <div className="d3-mid">{nf(e.monthKwh)} kWh</div>
          <div className="d3-gray">{eur(e.monthCostEur)}</div>
        </div>
        <div>
          <div className="d3-gray">Cette année</div>
          <div className="d3-mid">{nf(e.yearKwh)} kWh</div>
          <div className="d3-gray">{eur(e.yearCostEur)}</div>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="d3-line" role="img" aria-label={`Consommation des ${vals.length} derniers jours`} onMouseLeave={() => setHover(null)}>
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={0} x2={W} y1={y(t)} y2={y(t)} className="d3-grid" />
            <text x={W} y={y(t) - 4} textAnchor="end" className="d3-tick">{t} kWh</text>
          </g>
        ))}
        <line x1={0} x2={W} y1={y(e.avgDailyKwh)} y2={y(e.avgDailyKwh)} className="d3-avg" />
        <path d={path} className="d3-path" />
        <circle cx={x(i)} cy={y(vals[i])} r={5} className="d3-point" />
        {vals.map((_, j) => (
          <rect key={j} x={x(j) - (W / vals.length) / 2} y={0} width={W / vals.length} height={H} fill="transparent" onMouseEnter={() => setHover(j)} />
        ))}
      </svg>
      <div className="d3-gray d3-caption">{vals.length} derniers jours · ligne fine : moyenne de {nf(e.avgDailyKwh, 1)} kWh/jour</div>
    </div>
  );
}

function Todos({ cockpit }: { cockpit: Cockpit }) {
  const [text, setText] = useState("");
  const open = cockpit.todos.filter((t) => !t.done);
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (await cockpit.addTodo(text)) setText("");
  }
  return (
    <>
      <ol className="d3-todos">
        {open.map((t) => (
          <li key={t.id}>
            <button className="d3-check" onClick={() => cockpit.toggleTodo(t)} aria-label={`Marquer « ${t.text} » comme fait`} />
            <span>{t.text}</span>
            <span className="d3-gray">{t.tag}</span>
          </li>
        ))}
      </ol>
      <form className="d3-add" onSubmit={submit}>
        <input value={text} onChange={(ev) => setText(ev.target.value)} placeholder="#tag Nouvelle tâche" aria-label="Nouvelle tâche" maxLength={330} />
        <button type="submit" disabled={!text.trim()}>Ajouter</button>
      </form>
    </>
  );
}
