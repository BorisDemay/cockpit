import assert from "node:assert/strict";
import { test } from "node:test";
import { createCiLoader, pickRun, runState, type GithubRepo, type GithubRun } from "./github.js";

const run = (over: Partial<GithubRun> = {}): GithubRun => ({
  id: 1, name: "CI", display_title: "feat: essai", event: "push", head_branch: "main", head_sha: "abcdef0123456789",
  status: "completed", conclusion: "success", html_url: "https://github.com/moi/alpha/actions/runs/1",
  created_at: "2026-01-05T10:00:00Z", run_started_at: "2026-01-05T10:00:00Z", updated_at: "2026-01-05T10:02:00Z", ...over,
});
const repo = (name: string, over: Partial<GithubRepo> = {}): GithubRepo => ({
  name, full_name: `moi/${name}`, html_url: `https://github.com/moi/${name}`, private: true, archived: false,
  pushed_at: "2026-01-05T10:00:00Z", ...over,
});

// Faux GitHub : une réponse par chemin, avec ETag, et la liste des appels reçus.
function fakeGithub(repos: GithubRepo[], runs: Record<string, GithubRun[] | number>) {
  const calls: { path: string; status: number }[] = [];
  const fetcher = (async (url: string, init: { headers: Record<string, string> }) => {
    const { pathname } = new URL(url);
    const answer = pathname === "/user/repos" ? repos : runs[pathname.split("/")[3]];
    let status = typeof answer === "number" ? answer : 200;
    const body = JSON.stringify(pathname === "/user/repos" ? answer : { workflow_runs: answer ?? [] });
    const etag = `"${body.length}-${body}"`.replace(/[^\x21-\x7e]/g, "");
    if (status === 200 && init.headers["if-none-match"] === etag) status = 304;
    calls.push({ path: pathname, status });
    return new Response(status === 200 ? body : null, { status, headers: { etag } });
  }) as unknown as typeof fetch;
  return { calls, fetcher };
}
const LATER = () => Date.parse("2026-01-06T10:00:00Z");

test("une CI en cours remplace la dernière terminée, même plus récente", () => {
  const picked = pickRun([
    run({ id: 3, run_started_at: "2026-01-05T12:00:00Z" }),
    run({ id: 2, status: "in_progress", conclusion: null, run_started_at: "2026-01-05T11:00:00Z" }),
  ]);
  assert.equal(picked?.id, 2);
});

test("une CI qui tourne passe devant une CI en attente", () => {
  const picked = pickRun([
    run({ id: 3, status: "queued", conclusion: null, run_started_at: "2026-01-05T12:00:00Z" }),
    run({ id: 2, status: "in_progress", conclusion: null }),
  ]);
  assert.equal(picked?.id, 2);
});

test("sans CI en cours, la dernière démarrée gagne : une relance compte", () => {
  const picked = pickRun([
    run({ id: 9, created_at: "2026-01-05T12:00:00Z", run_started_at: "2026-01-05T12:00:00Z" }),
    run({ id: 4, created_at: "2026-01-04T08:00:00Z", run_started_at: "2026-01-05T15:00:00Z" }),
  ]);
  assert.equal(picked?.id, 4);
});

test("les tâches internes de Dependabot ne sont pas des CI", () => {
  assert.equal(pickRun([run({ event: "dynamic" })]), null);
  assert.equal(pickRun([]), null);
});

test("les états GitHub sont ramenés à cinq", () => {
  const s = (status: string, conclusion: string | null = null) => runState({ status, conclusion });
  assert.equal(s("in_progress"), "running");
  assert.equal(s("waiting"), "queued");
  assert.equal(s("completed", "success"), "success");
  assert.equal(s("completed", "timed_out"), "failure");
  assert.equal(s("completed", "cancelled"), "neutral");
});

test("tous les dépôts avec une CI sortent, l'exécution en cours en premier", async () => {
  const gh = fakeGithub([repo("alpha"), repo("beta"), repo("sans-ci"), repo("vieux", { archived: true })], {
    alpha: [run({ run_started_at: "2026-01-05T12:00:00Z" })],
    beta: [run({ status: "in_progress", conclusion: null })],
    vieux: [run()],
  });
  const { projects, failed } = await createCiLoader("t", gh.fetcher, LATER)();
  assert.deepEqual(projects.map((p) => [p.repo, p.state]), [["beta", "running"], ["alpha", "success"]]);
  assert.equal(projects[0].finishedAt, null);
  assert.equal(projects[1].sha, "abcdef0");
  assert.deepEqual(failed, []);
});

test("au passage suivant : ETag partout, et un dépôt sans CI n'est relu qu'après un push", async () => {
  const repos = [repo("alpha"), repo("sans-ci")];
  const runs: Record<string, GithubRun[]> = { alpha: [run()] };
  const gh = fakeGithub(repos, runs);
  const load = createCiLoader("t", gh.fetcher, LATER);
  await load();
  gh.calls.length = 0;
  assert.equal((await load()).projects.length, 1);
  assert.deepEqual(gh.calls, [{ path: "/user/repos", status: 304 }, { path: "/repos/moi/alpha/actions/runs", status: 304 }]);

  repos[1] = repo("sans-ci", { pushed_at: "2026-01-06T09:59:00Z" });
  runs["sans-ci"] = [run()];
  assert.equal((await load()).projects.length, 2);
});

test("un dépôt en erreur garde sa dernière CI connue et est signalé", async () => {
  const runs: Record<string, GithubRun[] | number> = { alpha: [run()], beta: [run()] };
  const load = createCiLoader("t", fakeGithub([repo("alpha"), repo("beta")], runs).fetcher, LATER);
  await load();
  runs.beta = 502;
  const { projects, failed } = await load();
  assert.equal(projects.length, 2);
  assert.deepEqual(failed, ["beta"]);
});

test("si tout échoue, l'erreur remonte (jeton expiré)", async () => {
  const load = createCiLoader("t", fakeGithub([repo("alpha")], { alpha: 401 }).fetcher, LATER);
  await assert.rejects(load(), /jeton GitHub refusé/);
});
