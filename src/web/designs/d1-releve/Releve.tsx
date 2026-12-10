import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/400-italic.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/newsreader/700.css";
import { useState, type FormEvent } from "react";
import type { Alert, ContainerInfo } from "../../../shared/types";
import { countByLevel, groupContainers, levelOf } from "../../containers";
import { ago, bytes, eur, nf } from "../../format";
import type { Cockpit } from "../useCockpit";
import "./releve.css";

const MODES: Record<string, string> = { heat: "chauffe", cool: "rafraîchit", dry: "assèche", fan: "ventile", auto: "auto" };
const SOURCE: Record<Alert["source"], string> = {
  conteneurs: "Conteneurs",
  stockage: "Stockage",
  backups: "Sauvegardes",
  système: "Système",
  énergie: "Énergie",
  climat: "Climat",
};

function headline(alerts: Alert[]): { kicker: string; title: string; level: "crit" | "warn" | "calm" } {
  const crit = alerts.filter((a) => a.level === "crit");
  const warn = alerts.filter((a) => a.level === "warn");
  if (crit.length) return { kicker: "Urgent", title: crit[0].title, level: "crit" };
  if (warn.length) return { kicker: `${warn.length} point${warn.length > 1 ? "s" : ""} à surveiller`, title: warn[0].title, level: "warn" };
  return { kicker: "Calme plat", title: "Rien à signaler sur le NAS", level: "calm" };
}

export default function Releve({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview;
  const now = new Date();
  const dayOfYear = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000);

  return (
    <div className="d1">
      <header className="d1-mast">
        <div className="d1-mast-line">
          <span>N° {dayOfYear}</span>
          <span className="d1-date">{now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
          <span>
            Édition de {o ? new Date(o.generatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ") : "—"}
            {" · "}
            <button className="d1-link" onClick={cockpit.refresh} disabled={cockpit.loading}>
              {cockpit.loading ? "mise sous presse…" : "nouvelle édition"}
            </button>
          </span>
        </div>
        <h1>Le Relevé</h1>
        <div className="d1-mast-sub">Quotidien du réseau domestique · {o?.host.data?.hostname ?? "truenas"} · {o?.host.data?.truenas.version?.replace("TrueNAS-", "TrueNAS ") ?? ""}</div>
      </header>

      {cockpit.error && <p className="d1-erratum">Erratum : le tableau de bord n'a pas pu être chargé ({cockpit.error}).</p>}
      {cockpit.actionError && (
        <p className="d1-erratum">
          Erratum : {cockpit.actionError} <button className="d1-link" onClick={cockpit.clearActionError}>compris</button>
        </p>
      )}

      {o && (
        <>
          <Front cockpit={cockpit} />
          <section className="d1-band d1-three">
            <Storage cockpit={cockpit} />
            <Electricity cockpit={cockpit} />
            <Classifieds cockpit={cockpit} />
          </section>
          <Listings containers={o.containers.data ?? []} />
          <Directory cockpit={cockpit} />
          <footer className="d1-foot">
            Données relevées {ago(o.host.data?.collectedAt)} par le collecteur du NAS, {ago(o.energy.data?.updatedAt)} pour le compteur. Tiré à un exemplaire.
          </footer>
        </>
      )}
    </div>
  );
}

function Front({ cockpit }: { cockpit: Cockpit }) {
  const o = cockpit.overview!;
  const h = headline(o.alerts);
  const ctrs = o.containers.data ?? [];
  const counts = countByLevel(ctrs);
  const host = o.host.data;
  const pool = host?.pools.find((p) => p.name !== "boot-pool") ?? host?.pools[0];
  const others = o.alerts.filter((a) => a.title !== h.title);
  const clim = o.climate.data;
  const on = clim?.units.filter((u) => u.power) ?? [];

  return (
    <section className="d1-band d1-front">
      <article className="d1-lead">
        <div className={`d1-kicker d1-kicker-${h.level}`}>{h.kicker}</div>
        <h2>{h.title}</h2>
        <p className="d1-lede">
          {ctrs.length > 0 && (
            <>
              Sur les {ctrs.length} conteneurs du NAS, {counts.ok} tournent sans histoire
              {counts.crit > 0 ? `, ${counts.crit} ${counts.crit > 1 ? "sont" : "est"} en panne` : ""}
              {counts.warn > 0 ? `, ${counts.warn} ${counts.warn > 1 ? "sont" : "est"} dans un état transitoire` : ""}
              {counts.info > 0 ? ` et ${counts.info} ${counts.info > 1 ? "sont" : "est"} à l'arrêt` : ""}.{" "}
            </>
          )}
          {pool && (
            <>
              Le pool {pool.name} est rempli à {pool.capacityPct} %, soit {bytes(pool.allocBytes)} sur {bytes(pool.sizeBytes)}.{" "}
            </>
          )}
          {host && <>La machine tourne depuis {ago(new Date(Date.now() - host.uptimeSeconds * 1000).toISOString()).replace("il y a ", "")}.</>}
        </p>
        {others.length > 0 && (
          <>
            <h3 className="d1-also">Également dans cette édition</h3>
            <ul className="d1-briefs">
              {others.map((a) => (
                <li key={a.id} className={`d1-brief-${a.level}`}>
                  <span className="d1-brief-src">{SOURCE[a.source]}</span>
                  <strong>{a.title}.</strong> {a.detail}
                </li>
              ))}
            </ul>
          </>
        )}
      </article>

      <aside className="d1-side">
        {o.energy.data?.currentPowerW != null && (
          <div className="d1-figure">
            <div className="d1-figure-label">Le chiffre du jour</div>
            <div className="d1-figure-value">
              {nf(o.energy.data.currentPowerW)}
              <small> W</small>
            </div>
            <p>
              tirés en ce moment sur le compteur, pour une moyenne de {nf(o.energy.data.avgDailyKwh, 1)} kWh par jour sur le mois écoulé.
            </p>
          </div>
        )}
        {clim && (
          <div className="d1-weather">
            <h3>Météo de la maison</h3>
            <p className="d1-small">
              Dehors {clim.outdoorTemp != null ? `${nf(clim.outdoorTemp, 1)} °C` : "—"} · {on.length} clim{on.length > 1 ? "s" : ""} en marche
            </p>
            <table>
              <tbody>
                {clim.units.map((u) => (
                  <tr key={u.name} className={u.power ? "" : "d1-off"}>
                    <th scope="row">{u.name}</th>
                    <td className="d1-num">{u.roomTemp != null ? `${nf(u.roomTemp, 0)}°` : "—"}</td>
                    <td>
                      {!u.online ? "hors ligne" : u.fault ? <em className="d1-red">{u.fault}</em> : u.power ? `${MODES[u.mode] ?? u.mode} à ${u.targetTemp}°` : "éteinte"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </aside>
    </section>
  );
}

function Storage({ cockpit }: { cockpit: Cockpit }) {
  const src = cockpit.overview!.host;
  const h = src.data;
  return (
    <article className="d1-col">
      <h3 className="d1-rubric">Stockage</h3>
      {!h ? (
        <p>Le collecteur du NAS n'a encore rien transmis.</p>
      ) : (
        <>
          <h4>
            {h.pools.some((p) => p.health !== "ONLINE")
              ? "Un pool est dégradé"
              : h.pools.some((p) => p.errors.read + p.errors.write + p.errors.cksum > 0)
                ? "Tout est en ligne, mais un pool accumule des erreurs"
                : "Les pools tiennent bon"}
            {src.stale && " (nouvelles datées)"}
          </h4>
          {h.pools.map((p) => {
            const errs = p.errors.read + p.errors.write + p.errors.cksum;
            return (
              <div key={p.name} className="d1-pool">
                <div className="d1-pool-line">
                  <span>{p.name}</span>
                  <span className="d1-num">{p.capacityPct} %</span>
                </div>
                <div className="d1-gauge" role="meter" aria-valuenow={p.capacityPct} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} rempli à ${p.capacityPct} %`}>
                  <div style={{ width: `${p.capacityPct}%` }} />
                </div>
                <div className="d1-small">
                  {p.health.toLowerCase()} · {bytes(p.allocBytes)} sur {bytes(p.sizeBytes)}
                  {errs > 0 && <span className="d1-red"> · {errs} erreurs d'E/S</span>}
                </div>
              </div>
            );
          })}
          <table className="d1-table">
            <thead>
              <tr>
                <th>Disque</th>
                <th className="d1-num">Temp.</th>
                <th className="d1-num">CRC</th>
                <th className="d1-num">Heures</th>
              </tr>
            </thead>
            <tbody>
              {h.disks.map((d) => (
                <tr key={d.device}>
                  <td>
                    {d.device} <span className="d1-muted">{d.model}</span>
                  </td>
                  <td className="d1-num">{d.temperatureC ?? "—"}°</td>
                  <td className={`d1-num ${d.crcErrors ? "d1-red" : ""}`}>{d.crcErrors ?? "—"}</td>
                  <td className="d1-num">{d.powerOnHours != null ? nf(d.powerOnHours) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            Dernier snapshot {ago(h.snapshots.newestAt)}, {h.snapshots.total} conservés,{" "}
            {h.snapshots.tasksEnabled ? `${h.snapshots.tasksEnabled} tâche(s) planifiée(s)` : <span className="d1-red">aucune tâche planifiée</span>}. Sauvegarde de
            Vaultwarden {h.vaultBackup ? `${h.vaultBackup.ok ? "réussie" : "en échec"} ${ago(h.vaultBackup.at)}` : "introuvable"}.
          </p>
        </>
      )}
    </article>
  );
}

function Electricity({ cockpit }: { cockpit: Cockpit }) {
  const src = cockpit.overview!.energy;
  const e = src.data;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <article className="d1-col">
      <h3 className="d1-rubric">Électricité</h3>
      {src.error && <p className="d1-red">Compteur muet : {src.error}</p>}
      {e && (
        <>
          <h4>
            {e.yesterdayKwh > e.avgDailyKwh ? "Hier, au-dessus de la moyenne" : "Hier, sous la moyenne"} : {nf(e.yesterdayKwh, 1)} kWh
          </h4>
          <figure className="d1-chart">
            <svg viewBox={`0 0 ${e.daily.length * 10} 80`} preserveAspectRatio="none" role="img" aria-label={`Consommation des ${e.daily.length} derniers jours`} onMouseLeave={() => setHover(null)}>
              {(() => {
                const max = Math.max(...e.daily.map((d) => d.kwh), e.avgDailyKwh) * 1.08 || 1;
                return (
                  <>
                    {e.daily.map((d, i) => (
                      <rect key={d.date} x={i * 10 + 1} width={8} y={80 - (d.kwh / max) * 80} height={(d.kwh / max) * 80} className={hover === i ? "d1-bar-on" : "d1-bar"} onMouseEnter={() => setHover(i)} />
                    ))}
                    <line x1={0} x2={e.daily.length * 10} y1={80 - (e.avgDailyKwh / max) * 80} y2={80 - (e.avgDailyKwh / max) * 80} className="d1-avg" />
                  </>
                );
              })()}
            </svg>
            <figcaption className="d1-small">
              {hover !== null
                ? `${new Date(e.daily[hover].date + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} : ${nf(e.daily[hover].kwh, 1)} kWh`
                : `Consommation quotidienne, ${e.daily.length} derniers jours. Le filet marque la moyenne.`}
            </figcaption>
          </figure>
          <table className="d1-table">
            <thead>
              <tr>
                <th />
                <th className="d1-num">kWh</th>
                <th className="d1-num">Coût</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Hier</td><td className="d1-num">{nf(e.yesterdayKwh, 1)}</td><td className="d1-num">{eur(e.yesterdayCostEur)}</td></tr>
              <tr><td>Ce mois-ci</td><td className="d1-num">{nf(e.monthKwh)}</td><td className="d1-num">{eur(e.monthCostEur)}</td></tr>
              <tr><td>Cette année</td><td className="d1-num">{nf(e.yearKwh)}</td><td className="d1-num">{eur(e.yearCostEur)}</td></tr>
            </tbody>
          </table>
          {e.priceKwh && <p className="d1-small">Tarif appliqué : {nf(e.priceKwh, 4)} € le kWh.</p>}
        </>
      )}
    </article>
  );
}

function Classifieds({ cockpit }: { cockpit: Cockpit }) {
  const [text, setText] = useState("");
  const open = cockpit.todos.filter((t) => !t.done);
  const done = cockpit.todos.filter((t) => t.done).length;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (await cockpit.addTodo(text)) setText("");
  }
  return (
    <article className="d1-col">
      <h3 className="d1-rubric">Petites annonces</h3>
      <h4>{open.length} travaux cherchent preneur</h4>
      <ul className="d1-ads">
        {open.map((t) => (
          <li key={t.id}>
            <label>
              <input type="checkbox" checked={false} onChange={() => cockpit.toggleTodo(t)} />
              <span>
                {t.tag && <span className="d1-ad-tag">{t.tag}</span>} {t.text}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {done > 0 && <p className="d1-small">{done} annonce{done > 1 ? "s" : ""} déjà pourvue{done > 1 ? "s" : ""}.</p>}
      <form className="d1-ad-form" onSubmit={submit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="#nas Passer une annonce…" aria-label="Nouvelle tâche" maxLength={330} />
        <button type="submit" disabled={!text.trim()}>Publier</button>
      </form>
    </article>
  );
}

function Listings({ containers }: { containers: ContainerInfo[] }) {
  const groups = groupContainers(containers);
  const mark = (c: ContainerInfo) => {
    const l = levelOf(c);
    if (l === "crit") return "en panne";
    if (l === "warn") return c.state === "created" ? "créé" : "démarre";
    if (l === "info") return "à l'arrêt";
    return c.health === "healthy" ? "sain" : "actif";
  };
  return (
    <section className="d1-band">
      <h3 className="d1-rubric">La cote des conteneurs</h3>
      <div className="d1-listings">
        {groups.map((g) => (
          <div key={g.name} className="d1-listing-group">
            <div className="d1-listing-head">{g.name}</div>
            {g.items.map((c) => (
              <div key={c.id} className={`d1-listing d1-listing-${levelOf(c)}`}>
                <span className="d1-listing-name">{c.name}</span>
                <span className="d1-leader" aria-hidden />
                <span>{mark(c)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function Directory({ cockpit }: { cockpit: Cockpit }) {
  const groups = [...new Set(cockpit.services.map((s) => s.group))];
  if (!groups.length) return null;
  return (
    <section className="d1-band">
      <h3 className="d1-rubric">Annuaire des services</h3>
      <div className="d1-directory">
        {groups.map((g) => (
          <div key={g}>
            <div className="d1-listing-head">{g}</div>
            <ul>
              {cockpit.services
                .filter((s) => s.group === g)
                .map((s) => (
                  <li key={s.name}>
                    <a href={s.url} target="_blank" rel="noreferrer noopener">{s.name}</a>
                    {s.status === "crit" && <span className="d1-red"> · fermé</span>}
                    {s.description && <span className="d1-muted"> · {s.description}</span>}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
