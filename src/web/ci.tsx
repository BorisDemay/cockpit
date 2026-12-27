// Page /ci : une carte par projet, avec sa CI en cours ou, à défaut, la dernière.
// Les CI en cours sont aussi reprises en haut, chacune sur toute la largeur.
import { useEffect, useState } from "react";
import { ArrowLeft, CircleCheck, CircleMinus, CircleX, Clock, LoaderCircle, LogOut, type LucideIcon } from "lucide-react";
import type { CiProject, CiResponse, CiState } from "../shared/types";
import { ErrorLine, plural } from "./blocks";
import { ago, chrono, dateTime } from "./format";
import { Logo } from "./icons";
import { ThemeToggle } from "./theme";
import { usePoll } from "./usePoll";

const STATES: Record<CiState, { label: string; Icon: LucideIcon }> = {
  running: { label: "En cours", Icon: LoaderCircle },
  queued: { label: "En attente", Icon: Clock },
  success: { label: "Réussie", Icon: CircleCheck },
  failure: { label: "Échouée", Icon: CircleX },
  neutral: { label: "Terminée", Icon: CircleMinus },
};
const CONCLUSIONS: Record<string, string> = { cancelled: "Annulée", skipped: "Ignorée", action_required: "Action requise", timed_out: "Délai dépassé" };
const EVENTS: Record<string, string> = { pull_request: "pull request", schedule: "planifiée", workflow_dispatch: "lancée à la main", release: "release" };

const isActive = (p: CiProject) => p.state === "running" || p.state === "queued";
const seconds = (from: string, to: number) => Math.max(0, Math.round((to - Date.parse(from)) / 1000));

function headline(ci: CiResponse | null, error: string | null): string {
  if (!ci) return error ? `Le cockpit ne répond pas (${error}).` : "Chargement…";
  if (!ci.configured) return "La page CI n'est pas encore configurée.";
  if (!ci.data) return "Les CI sont indisponibles.";
  const { projects } = ci.data;
  if (projects.length === 0) return "Aucune CI trouvée.";
  const active = projects.filter(isActive).length;
  const failed = projects.filter((p) => p.state === "failure").length;
  const parts = [active > 0 && `${active} en cours`, failed > 0 && plural(failed, "échouée", "échouées")].filter(Boolean);
  return `${plural(projects.length, "projet", "projets")} : ${parts.length ? parts.join(", ") : "aucune CI en cours ni échouée"}.`;
}

export function CiPage({ onLogout, onUnauthorized }: { onLogout: () => void; onUnauthorized: () => void }) {
  const ci = usePoll<CiResponse>("/api/ci", 10_000, onUnauthorized);
  const projects = ci.data?.data?.projects ?? [];
  const failed = ci.data?.data?.failed ?? [];
  const active = projects.filter(isActive);
  const now = useNow(active.length > 0);

  useEffect(() => {
    document.title = "CI · cockpit";
    return () => void (document.title = "cockpit");
  }, []);

  return (
    <div className="page">
      <div className="head">
        <header className="bar">
          <a href="/" className="brand" title="Retour au tableau de bord">
            <Logo /> cockpit
          </a>
          <span className="bar-actions">
            <a href="/" className="bar-link">
              <ArrowLeft size={17} aria-hidden /> Tableau de bord
            </a>
            <ThemeToggle />
            <button onClick={ci.refresh} disabled={ci.loading} title={ci.data?.fetchedAt ? `Mis à jour ${dateTime(ci.data.fetchedAt)}` : undefined}>
              Actualiser
            </button>
            <button className="icon-button" onClick={onLogout} aria-label="Déconnexion" title="Déconnexion">
              <LogOut size={19} strokeWidth={2} aria-hidden />
            </button>
          </span>
        </header>
      </div>
      <div className="top">
        <h1 className="summary">{headline(ci.data, ci.error)}</h1>
        {ci.data && ci.error && <ErrorLine>Le cockpit ne répond plus : {ci.error}</ErrorLine>}
        {ci.data?.error && <ErrorLine>GitHub ne répond pas : {ci.data.error}</ErrorLine>}
        {failed.length > 0 && <ErrorLine>Pas à jour : {failed.join(", ")}</ErrorLine>}
        {ci.data && !ci.data.configured && (
          <p className="soft">
            Il manque <code>GITHUB_TOKEN</code> dans le <code>.env</code> du serveur : un jeton GitHub en lecture seule (voir le README).
          </p>
        )}
      </div>
      {active.length > 0 && (
        <ul className="ci-live" aria-label="CI en cours">
          {active.map((p) => (
            <CiCard key={p.repoUrl} p={p} now={now} wide />
          ))}
        </ul>
      )}
      <ul className="ci-grid" aria-label="Tous les projets">
        {projects.map((p) => (
          <CiCard key={p.repoUrl} p={p} now={now} />
        ))}
      </ul>
    </div>
  );
}

function CiCard({ p, now, wide = false }: { p: CiProject; now: number; wide?: boolean }) {
  const { Icon, label } = STATES[p.state];
  const time = p.finishedAt
    ? `${ago(p.finishedAt, now)} · ${chrono(seconds(p.startedAt, Date.parse(p.finishedAt)))}`
    : p.state === "running"
      ? `depuis ${chrono(seconds(p.startedAt, now))}`
      : `demandée ${ago(p.startedAt, now)}`;
  return (
    <li>
      <a href={p.url} target="_blank" rel="noreferrer noopener" className={`ci-card ci-${p.state} ${wide ? "ci-wide" : ""}`}>
        <span className="ci-top">
          <span className="ci-repo">{p.repo}</span>
          <span className="ci-state">
            <Icon size={18} strokeWidth={2.2} aria-hidden /> {(p.conclusion && CONCLUSIONS[p.conclusion]) ?? label}
          </span>
        </span>
        <span className="ci-title" title={p.title}>{p.title}</span>
        <span className="ci-meta">
          <span className="ci-ref" title={`${p.workflow} · ${p.sha}`}>
            {p.branch ?? p.sha}
            {EVENTS[p.event] && ` · ${EVENTS[p.event]}`}
            {wide && ` · ${p.workflow} · ${p.sha}`}
          </span>
          <span className="ci-time" title={dateTime(p.startedAt)}>{time}</span>
        </span>
      </a>
    </li>
  );
}

// L'heure courante : chaque seconde quand une CI tourne (chronomètre), sinon toutes les 30 s.
function useNow(fast: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), fast ? 1000 : 30_000);
    return () => clearInterval(id);
  }, [fast]);
  return now;
}
