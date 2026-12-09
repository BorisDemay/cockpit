import type { HostStatus } from "../../shared/types";
import { bytes, duration } from "../format";

interface Props {
  host: HostStatus | null;
  generatedAt: string | null;
  loading: boolean;
  onRefresh: () => void;
  onLogout: () => void;
}

export function Header({ host, generatedAt, loading, onRefresh, onLogout }: Props) {
  const memUsed = host ? host.memory.totalBytes - host.memory.availableBytes : 0;
  const memPct = host && host.memory.totalBytes ? Math.round((memUsed / host.memory.totalBytes) * 100) : 0;
  return (
    <header className="top">
      <div className="brand">cockpit</div>
      {host && (
        <dl className="host-facts">
          <div><dt>Hôte</dt><dd>{host.hostname}</dd></div>
          <div><dt>TrueNAS</dt><dd>{host.truenas.version?.replace("TrueNAS-", "") ?? "?"}</dd></div>
          <div><dt>Allumé depuis</dt><dd>{duration(host.uptimeSeconds)}</dd></div>
          <div><dt>Charge</dt><dd>{host.load.join(" · ")}</dd></div>
          <div><dt>Mémoire</dt><dd>{memPct} % de {bytes(host.memory.totalBytes)}</dd></div>
        </dl>
      )}
      <div className="top-actions">
        {generatedAt && (
          <span className="muted small">
            Mis à jour à {new Date(generatedAt).toLocaleTimeString("fr-FR", { timeStyle: "short" })}
          </span>
        )}
        <button className="ghost" onClick={onRefresh} disabled={loading} aria-label="Rafraîchir">
          <span className={loading ? "spin" : ""} aria-hidden>↻</span>
        </button>
        <button className="ghost" onClick={onLogout}>Déconnexion</button>
      </div>
    </header>
  );
}
