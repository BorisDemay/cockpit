import { useState } from "react";
import type { EnergySummary, SourceResult } from "../../shared/types";
import { eur, nf } from "../format";
import { Card, SourceError, Stat } from "./ui";

export function Energy({ source }: { source: SourceResult<EnergySummary> }) {
  const e = source.data;
  return (
    <Card title="Électricité" aside={e?.priceKwh ? <span className="muted small">{nf(e.priceKwh, 4)} €/kWh</span> : null}>
      <SourceError error={source.error} />
      {e && (
        <>
          <div className="stats">
            <Stat label="Hier" value={`${nf(e.yesterdayKwh, 1)} kWh`} sub={eur(e.yesterdayCostEur)} />
            <Stat label="Ce mois-ci" value={`${nf(e.monthKwh, 0)} kWh`} sub={eur(e.monthCostEur)} />
            <Stat label="Cette année" value={`${nf(e.yearKwh, 0)} kWh`} sub={eur(e.yearCostEur)} />
          </div>
          {e.currentPowerW !== null && (
            <p className="muted small power-now">
              Puissance actuelle : <strong>{nf(e.currentPowerW)} W</strong> · moyenne {nf(e.avgDailyKwh, 1)} kWh/jour
            </p>
          )}
          {e.daily.length > 1 && <DailyChart daily={e.daily} avg={e.avgDailyKwh} />}
        </>
      )}
    </Card>
  );
}

const W = 460, H = 150, PAD_L = 30, PAD_B = 18, PAD_T = 6;

function DailyChart({ daily, avg }: { daily: { date: string; kwh: number }[]; avg: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(...daily.map((d) => d.kwh), avg) * 1.1 || 1;
  const step = niceStep(max / 3);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const plotW = W - PAD_L, plotH = H - PAD_B - PAD_T;
  const slot = plotW / daily.length;
  const barW = Math.max(2, slot - 2); // 2 px d'écart entre les barres
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH;
  const label = (date: string) => new Date(date + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const h = hover !== null ? daily[hover] : null;

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <figcaption className="muted small">Consommation par jour, {daily.length} derniers jours (kWh) · pointillés : moyenne</figcaption>
      <div style={{ position: "relative" }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Consommation quotidienne sur ${daily.length} jours`} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid-line" x1={PAD_L} x2={W} y1={y(t)} y2={y(t)} />
              <text className="axis-label" x={PAD_L - 5} y={y(t) + 3} textAnchor="end">{t}</text>
            </g>
          ))}
          {daily.map((d, i) => {
            const x = PAD_L + i * slot + 1;
            const top = y(d.kwh);
            const bh = Math.max(0, PAD_T + plotH - top);
            const r = Math.min(4, barW / 2, bh);
            // Barre arrondie en haut seulement, posée sur la ligne de base.
            const path = `M${x},${top + bh} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + bh} Z`;
            return (
              <g key={d.date}>
                <path className={`bar ${hover === i ? "active" : ""}`} d={path} />
                {/* zone de survol plus large que la barre */}
                <rect x={PAD_L + i * slot} y={PAD_T} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            );
          })}
          <line className="avg-line" x1={PAD_L} x2={W} y1={y(avg)} y2={y(avg)} />
          {[0, Math.floor(daily.length / 2), daily.length - 1].map((i) => (
            <text key={i} className="axis-label" x={PAD_L + i * slot + slot / 2} y={H - 4} textAnchor={i === 0 ? "start" : i === daily.length - 1 ? "end" : "middle"}>
              {label(daily[i].date)}
            </text>
          ))}
        </svg>
        {h && hover !== null && (
          <div className="tooltip" style={{ left: `${((PAD_L + hover * slot + slot / 2) / W) * 100}%`, top: `${(y(h.kwh) / H) * 100}%` }}>
            {label(h.date)} · {nf(h.kwh, 1)} kWh
          </div>
        )}
      </div>
      <details className="data-table">
        <summary className="muted small">Voir les valeurs</summary>
        <table>
          <tbody>
            {[...daily].reverse().map((d) => (
              <tr key={d.date}>
                <td>{label(d.date)}</td>
                <td className="num">{nf(d.kwh, 1)} kWh</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceStep(raw: number): number {
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}
