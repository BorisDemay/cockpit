import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import type { Overview, Todo } from "../shared/types.js";
import { computeAlerts, HOST_STALE_MS, updateCrcHistory, type CrcHistory } from "./alerts.js";
import {
  createSession,
  isValidSession,
  LoginLimiter,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  verifyPassword,
} from "./auth.js";
import { cached } from "./cache.js";
import { config } from "./config.js";
import { loadClimate, loadContainers, loadEnergy, loadHost } from "./sources.js";
import { loadKeywords, loadServices, withKeywords, withStatus } from "./services.js";
import { JsonStore } from "./store.js";
import { cleanText, createTodoStore } from "./todos.js";

const containers = cached(15_000, () => loadContainers(config.dockerApi));
const host = cached(30_000, () => loadHost(config.hostStatusFile));
const energy = cached(5 * 60_000, () => loadEnergy(config.edfUrl));
const climate = cached(60_000, () => loadClimate(config.climatUrl));
const todos = createTodoStore(config.stateDir, config.todoSeedFile);
const crcStore = JsonStore.in<CrcHistory>(config.stateDir, "crc-history.json", () => ({}));
const limiter = new LoginLimiter();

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

app.get("/api/health", (c) => c.json({ ok: true }));

app.post("/api/login", async (c) => {
  const ip = getConnInfo(c).remote.address ?? "unknown";
  if (limiter.blocked(ip)) return c.json({ error: "Trop de tentatives, réessaie dans 15 minutes." }, 429);
  const body = await c.req.json<{ password?: unknown }>().catch(() => ({}) as { password?: unknown });
  const password = typeof body.password === "string" ? body.password : "";
  if (!password || !(await verifyPassword(password, config.passwordHash))) {
    limiter.fail(ip);
    return c.json({ error: "Mot de passe incorrect." }, 401);
  }
  limiter.reset(ip);
  setCookie(c, SESSION_COOKIE, createSession(config.sessionSecret), {
    httpOnly: true,
    sameSite: "Strict",
    secure: config.cookieSecure,
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
  return c.json({ ok: true });
});

app.post("/api/logout", (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  return c.json({ ok: true });
});

// Tout le reste de /api exige une session valide.
app.use("/api/*", async (c, next) => {
  if (!isValidSession(getCookie(c, SESSION_COOKIE), config.sessionSecret)) {
    return c.json({ error: "Non connecté." }, 401);
  }
  // Les requêtes qui modifient quelque chose doivent être du JSON (bloque les formulaires cross-site).
  if (c.req.method !== "GET" && !c.req.header("content-type")?.includes("application/json")) {
    return c.json({ error: "JSON attendu." }, 415);
  }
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

app.get("/api/todos", async (c) => c.json(await todos.get()));

app.post("/api/todos", async (c) => {
  const body = await c.req.json<{ text?: unknown; tag?: unknown }>().catch(() => ({}) as Record<string, unknown>);
  const text = cleanText(body.text, 300);
  if (!text) return c.json({ error: "Texte invalide." }, 400);
  const tag = cleanText(body.tag, 30) ?? undefined;
  const todo: Todo = { id: crypto.randomUUID(), text, tag, done: false, createdAt: new Date().toISOString() };
  await todos.update((list) => [...list, todo]);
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
