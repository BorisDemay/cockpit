// CI GitHub Actions : pour chaque dépôt du compte, l'exécution en cours, sinon la dernière.
import type { CiOverview, CiProject, CiState } from "../shared/types.js";

export interface GithubRepo {
  name: string;
  full_name: string;
  html_url: string;
  private: boolean;
  archived: boolean;
  pushed_at: string | null;
}

export interface GithubRun {
  id: number;
  name: string | null;
  display_title: string;
  event: string;
  head_branch: string | null;
  head_sha: string;
  status: string | null;
  conclusion: string | null;
  html_url: string;
  created_at: string;
  run_started_at?: string | null;
  updated_at: string;
}

const API = "https://api.github.com";
const PARALLEL = 8;
// Une CI apparaît quelques secondes après le push : un dépôt poussé récemment est relu à chaque passage.
const RECENT_PUSH_MS = 10 * 60_000;

export function runState(run: Pick<GithubRun, "status" | "conclusion">): CiState {
  if (run.status === "in_progress") return "running";
  if (run.status !== "completed") return "queued"; // queued, pending, requested, waiting
  switch (run.conclusion) {
    case "success":
      return "success";
    case "failure":
    case "timed_out":
    case "startup_failure":
      return "failure";
    default:
      return "neutral"; // cancelled, skipped, neutral, stale, action_required
  }
}

const startOf = (r: GithubRun): string => r.run_started_at ?? r.created_at;

// L'exécution à afficher : celle qui tourne, sinon celle qui attend, sinon la dernière terminée.
// Une relance garde sa date de création : c'est la date de démarrage qui compte.
export function pickRun(runs: GithubRun[]): GithubRun | null {
  const rank = (r: GithubRun) => ({ running: 0, queued: 1 })[runState(r) as string] ?? 2;
  // « dynamic » : tâches internes de GitHub (recherche de mises à jour Dependabot…), pas une CI du projet.
  return runs.filter((r) => r.event !== "dynamic").sort((a, b) => rank(a) - rank(b) || startOf(b).localeCompare(startOf(a)))[0] ?? null;
}

export function toProject(repo: GithubRepo, run: GithubRun): CiProject {
  const state = runState(run);
  return {
    repo: repo.name,
    private: repo.private,
    workflow: run.name ?? "CI",
    title: run.display_title,
    event: run.event,
    branch: run.head_branch,
    sha: run.head_sha.slice(0, 7),
    state,
    conclusion: run.conclusion,
    startedAt: startOf(run),
    finishedAt: state === "running" || state === "queued" ? null : run.updated_at,
    url: run.html_url,
    repoUrl: repo.html_url,
  };
}

// En cours d'abord, puis de la plus récente à la plus ancienne.
export function sortProjects(projects: CiProject[]): CiProject[] {
  const active = (p: CiProject) => Number(p.state === "running" || p.state === "queued");
  return [...projects].sort((a, b) => active(b) - active(a) || b.startedAt.localeCompare(a.startedAt));
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

// Le jeton ne sert qu'à lire. Les réponses inchangées (ETag, HTTP 304) ne comptent pas dans le quota de GitHub.
export function createCiLoader(token: string, fetcher: typeof fetch = fetch, now: () => number = Date.now) {
  const etags = new Map<string, { etag: string; body: unknown }>();
  const known = new Map<string, { pushedAt: string | null; run: GithubRun | null }>();

  async function get<T>(path: string): Promise<T> {
    const seen = etags.get(path);
    const res = await fetcher(`${API}${path}`, {
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "user-agent": "homelab-cockpit",
        "x-github-api-version": "2022-11-28",
        ...(seen ? { "if-none-match": seen.etag } : {}),
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 304 && seen) return seen.body as T;
    if (res.status === 401) throw new Error("jeton GitHub refusé ou expiré");
    if (res.headers.get("x-ratelimit-remaining") === "0" && !res.ok) throw new Error("quota de l'API GitHub épuisé");
    if (!res.ok) throw new Error(`GitHub → HTTP ${res.status}`);
    const body = (await res.json()) as T;
    const etag = res.headers.get("etag");
    if (etag) etags.set(path, { etag, body });
    return body;
  }

  async function listRepos(): Promise<GithubRepo[]> {
    const all: GithubRepo[] = [];
    for (let page = 1; page <= 10; page++) {
      const batch = await get<GithubRepo[]>(`/user/repos?affiliation=owner&sort=full_name&per_page=100&page=${page}`);
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all.filter((r) => !r.archived);
  }

  return async function loadCi(): Promise<CiOverview> {
    const repos = await listRepos();
    const failed: string[] = [];
    let lastError: unknown = null;

    // Un dépôt sans CI n'est relu qu'après un nouveau push : la plupart n'en ont pas.
    const toRead = repos.filter((r) => {
      const k = known.get(r.full_name);
      return !k || k.run !== null || k.pushedAt !== r.pushed_at || (r.pushed_at !== null && now() - Date.parse(r.pushed_at) < RECENT_PUSH_MS);
    });
    await mapLimit(toRead, PARALLEL, async (repo) => {
      try {
        const { workflow_runs } = await get<{ workflow_runs: GithubRun[] }>(`/repos/${repo.full_name}/actions/runs?per_page=30`);
        known.set(repo.full_name, { pushedAt: repo.pushed_at, run: pickRun(workflow_runs) });
      } catch (err) {
        failed.push(repo.name); // on garde la dernière exécution connue
        lastError = err;
      }
    });
    if (toRead.length > 0 && failed.length === toRead.length) throw lastError;

    const projects = repos.flatMap((repo) => {
      const run = known.get(repo.full_name)?.run;
      return run ? [toProject(repo, run)] : [];
    });
    return { projects: sortProjects(projects), failed: failed.sort() };
  };
}
