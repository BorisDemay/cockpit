import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import type { CiResponse, Overview, Todo } from "../shared/types.js";
import { assistantMay, isAssistant } from "./assistant.js";
import { computeAlerts, HOST_STALE_MS, updateCrcHistory, type CrcHistory } from "./alerts.js";
import {
  createSession,
  isValidSession,
  LoginLimiter,
  SESSION_TTL_MS,
  hashPassword,
  sessionCookieName,
  sessionId,
  verifyPassword,
} from "./auth.js";
import { rejectMutation } from "./guard.js";
import { cached } from "./cache.js";
import { consumeResetToken, MIN_PASSWORD_LENGTH } from "./reset.js";
import { config } from "./config.js";
import { createCiLoader } from "./github.js";
import { loadClimate, loadContainers, loadEnergy, loadHost } from "./sources.js";
import { loadKeywords, loadServices, withKeywords, withStatus } from "./services.js";
import { JsonStore } from "./store.js";
import { cleanText, createTodoStore } from "./todos.js";

const containers = cached(15_000, () => loadContainers(config.dockerApi));
const host = cached(30_000, () => loadHost(config.hostStatusFile));
const energy = cached(5 * 60_000, () => loadEnergy(config.edfUrl));
const climate = cached(60_000, () => loadClimate(config.climatUrl));
const ci = config.githubToken ? cached(10_000, createCiLoader(config.githubToken)) : null;
const todos = createTodoStore(config.stateDir, config.todoSeedFile);
const crcStore = JsonStore.in<CrcHistory>(config.stateDir, "crc-history.json", () => ({}));
const limiter = new LoginLimiter();
// Mot de passe choisi via un lien de réinitialisation : il remplace COCKPIT_PASSWORD_HASH du .env.
const passwordStore = JsonStore.in<{ hash: string | null; changedAt: number }>(config.stateDir, "password.json", () => ({
  hash: null,
  changedAt: 0,
}));
// Sessions fermées par « Se déconnecter » : identifiant → date d'expiration (oubliées une fois expirées).
const revokedStore = JsonStore.in<Record<string, number>>(config.stateDir, "revoked-sessions.json", () => ({}));
const SESSION_COOKIE = sessionCookieName(config.cookieSecure);
// Vérifications scrypt simultanées au plus (chacune prend ~100 ms de CPU et 32 Mo de mémoire).
const MAX_VERIFICATIONS = 2;
const MAX_TODOS = 500;
let verifying = 0;

void passwordStore.get().then(({ hash }) => {
  if (hash) console.log("Mot de passe défini par un lien de réinitialisation (state/password.json) : COCKPIT_PASSWORD_HASH du .env est ignoré.");
});

const app = new Hono();

app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
  }),
);

// Aucune requête de l'API n'a besoin de plus de quelques Ko : un gros corps ne doit pas remplir la mémoire.
app.use(
  "/api/*",
  bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "Requête trop grande." }, 413) }),
);

// Toute requête qui modifie quelque chose : JSON exact, et venue de la page du cockpit.
app.use("/api/*", async (c, next) => {
  const error = rejectMutation(c.req.method, {
    contentType: c.req.header("content-type"),
    secFetchSite: c.req.header("sec-fetch-site"),
    origin: c.req.header("origin"),
    host: c.req.header("host"),
  });
  if (error) return c.json({ error }, error === "JSON attendu." ? 415 : 403);
  await next();
});

// Les réponses de l'API sont privées : jamais gardées en cache par le navigateur ou un proxy.
app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.post("/api/login", async (c) => {
  const ip = getConnInfo(c).remote.address ?? "unknown";
  // La tentative est comptée avant la vérification : une rafale parallèle ne contourne pas la limite.
  if (!limiter.attempt(ip)) return c.json({ error: "Trop de tentatives, réessaie dans 15 minutes." }, 429);
  if (verifying >= MAX_VERIFICATIONS) return c.json({ error: "Trop de tentatives en même temps, réessaie." }, 429);
  const body = await c.req.json<{ password?: unknown }>().catch(() => ({}) as { password?: unknown });
  const password = typeof body.password === "string" ? body.password : "";
  const stored = await passwordStore.get();
  verifying++;
  try {
    if (!password || !(await verifyPassword(password, stored.hash ?? config.passwordHash))) {
      return c.json({ error: "Mot de passe incorrect." }, 401);
    }
  } finally {
    verifying--;
  }
  limiter.reset(ip);
  openSession(c);
  return c.json({ ok: true });
});

// Nouveau mot de passe via le lien de réinitialisation (voir reset-link.ts).
app.post("/api/reset", async (c) => {
  const body = await c.req.json<{ token?: unknown; password?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return c.json({ error: `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères.` }, 400);
  }
  if (!(await consumeResetToken(config.stateDir, body.token))) {
    return c.json({ error: "Lien invalide, expiré ou déjà utilisé." }, 400);
  }
  const hash = await hashPassword(password);
  await passwordStore.update(() => ({ hash, changedAt: Date.now() }));
  limiter.clear();
  console.log("Mot de passe réinitialisé par lien.");
  openSession(c);
  return c.json({ ok: true });
});

function openSession(c: Context): void {
  setCookie(c, SESSION_COOKIE, createSession(config.sessionSecret), {
    httpOnly: true,
    sameSite: "Strict",
    secure: config.cookieSecure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

async function validSession(c: Context): Promise<string | null> {
  const token = getCookie(c, SESSION_COOKIE);
  const { changedAt } = await passwordStore.get();
  if (!token || !isValidSession(token, config.sessionSecret, Date.now(), changedAt)) return null;
  const revoked = await revokedStore.get();
  return Object.hasOwn(revoked, sessionId(token).id) ? null : token;
}

// La session est révoquée côté serveur : le cookie, même copié avant, ne sert plus.
app.post("/api/logout", async (c) => {
  const token = await validSession(c);
  if (token) {
    const { id, expires } = sessionId(token);
    const now = Date.now();
    await revokedStore.update((r) => ({
      ...Object.fromEntries(Object.entries(r).filter(([, exp]) => exp > now)),
      [id]: expires,
    }));
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/", secure: config.cookieSecure });
  return c.json({ ok: true });
});

// Tout le reste de /api exige une session valide, ou le jeton de l'assistant pour les quelques routes qu'il a.
app.use("/api/*", async (c, next) => {
  if (isAssistant(c.req.header("authorization"), config.assistantTokenHash)) {
    return assistantMay(c.req.method, c.req.path) ? next() : c.json({ error: "Interdit à l'assistant." }, 403);
  }
  if (!(await validSession(c))) return c.json({ error: "Non connecté." }, 401);
  await next();
});

app.get("/api/me", (c) => c.json({ ok: true }));

app.get("/api/overview", async (c) => {
  const [ctr, hst, nrg, clm, tiles, kw] = await Promise.all([
    containers(),
    host(),
    energy(),
    climate(),
    loadServices(config.servicesFile),
    loadKeywords(config.keywordsFile),
  ]);
  const crcHistory = await crcStore.update((h) => updateCrcHistory(h, hst.data));
  const stale = !hst.data || Date.now() - new Date(hst.data.collectedAt).getTime() > HOST_STALE_MS;
  const overview: Overview = {
    generatedAt: new Date().toISOString(),
    alerts: computeAlerts({
      containers: ctr,
      host: hst,
      climate: clm,
      energyError: nrg.error,
      crcHistory,
      expectedStopped: config.expectedStopped,
      backupLabel: config.backupLabel,
    }),
    containers: ctr.data ? { ...ctr, data: withKeywords(ctr.data, tiles, kw) } : ctr,
    host: { ...hst, stale },
    energy: nrg,
    climate: clm,
  };
  return c.json(overview);
});

app.get("/api/services", async (c) => {
  const [tiles, ctr] = await Promise.all([loadServices(config.servicesFile), containers()]);
  return c.json(withStatus(tiles, ctr.data));
});

app.get("/api/ci", async (c) => {
  const body: CiResponse = ci
    ? { configured: true, ...(await ci()) }
    : { configured: false, data: null, error: null, fetchedAt: null };
  return c.json(body);
});

app.get("/api/todos", async (c) => c.json(await todos.get()));

app.post("/api/todos", async (c) => {
  const body = await c.req.json<{ text?: unknown; tag?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  const text = cleanText(body.text, 300);
  if (!text) return c.json({ error: "Texte invalide." }, 400);
  const tag = cleanText(body.tag, 30) ?? undefined;
  const todo: Todo = { id: crypto.randomUUID(), text, tag, done: false, createdAt: new Date().toISOString() };
  let full = false;
  await todos.update((list) => {
    full = list.length >= MAX_TODOS;
    return full ? list : [...list, todo];
  });
  if (full) return c.json({ error: `Pas plus de ${MAX_TODOS} tâches : supprime les anciennes.` }, 409);
  return c.json(todo, 201);
});

app.patch("/api/todos/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<{ done?: unknown; text?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  const text = body.text === undefined ? undefined : cleanText(body.text, 300);
  if (text === null) return c.json({ error: "Texte invalide." }, 400);
  let found: Todo | undefined;
  await todos.update((list) =>
    list.map((t) => {
      if (t.id !== id) return t;
      const done = typeof body.done === "boolean" ? body.done : t.done;
      found = { ...t, text: text ?? t.text, done, doneAt: done ? (t.doneAt ?? new Date().toISOString()) : undefined };
      return found;
    }),
  );
  return found ? c.json(found) : c.json({ error: "Introuvable." }, 404);
});

app.delete("/api/todos/:id", async (c) => {
  const id = c.req.param("id");
  await todos.update((list) => list.filter((t) => t.id !== id));
  return c.json({ ok: true });
});

app.all("/api/*", (c) => c.json({ error: "Introuvable." }, 404));

// Interface web (build Vite), avec repli sur index.html.
app.use("/*", serveStatic({ root: config.webDir }));
app.get("*", serveStatic({ root: config.webDir, path: "index.html" }));

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`cockpit sur http://0.0.0.0:${info.port}`);
});
