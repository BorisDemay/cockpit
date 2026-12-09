import type { ReactNode } from "react";
import type { Level } from "../../shared/types";

const LABEL: Record<Level | "unknown", string> = {
  ok: "OK",
  info: "Info",
  warn: "Attention",
  crit: "Critique",
  unknown: "Inconnu",
};
const ICON: Record<Level | "unknown", string> = { ok: "✓", info: "i", warn: "!", crit: "✕", unknown: "?" };

// Un statut n'est jamais porté par la couleur seule : pastille + icône + libellé.
export function Badge({ level, label }: { level: Level | "unknown"; label?: string }) {
  return (
    <span className={`badge badge-${level}`}>
      <span className="badge-icon" aria-hidden>
        {ICON[level]}
      </span>
      {label ?? LABEL[level]}
    </span>
  );
}

export function Dot({ level, title }: { level: Level | "unknown"; title?: string }) {
  return <span className={`dot dot-${level}`} title={title ?? LABEL[level]} aria-label={title ?? LABEL[level]} role="img" />;
}

export function Card({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className ?? ""}`}>
      <header className="card-head">
        <h2>{title}</h2>
        {aside && <div className="card-aside">{aside}</div>}
      </header>
      {children}
    </section>
  );
}

export function SourceError({ error }: { error: string | null }) {
  if (!error) return null;
  return <p className="source-error">Source indisponible : {error}</p>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
