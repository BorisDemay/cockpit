import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === "") {
    throw new Error(`Variable d'environnement manquante : ${name}`);
  }
  return value;
}

// Charge un éventuel .env local (dev). En prod, docker compose injecte les variables.
try {
  for (const line of readFileSync(resolve(".env"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
} catch {
  /* pas de .env : normal en prod */
}

export const config = {
  port: Number(env("PORT", "8080")),
  passwordHash: env("COCKPIT_PASSWORD_HASH"),
  sessionSecret: env("COCKPIT_SESSION_SECRET"),
  cookieSecure: env("COOKIE_SECURE", "false") === "true",
  dockerApi: env("DOCKER_API", "http://docker-proxy:2375"),
  edfUrl: env("EDF_URL", "http://nas.local:8094"),
  climatUrl: env("CLIMAT_URL", "http://nas.local:8083"),
  hostStatusFile: env("HOST_STATUS_FILE", "/host/host.json"),
  stateDir: env("STATE_DIR", "/state"),
  servicesFile: env("SERVICES_FILE", resolve("config/services.json")),
  keywordsFile: env("KEYWORDS_FILE", resolve("config/keywords.json")),
  todoSeedFile: env("TODO_SEED_FILE", resolve("config/todo-seed.json")),
  webDir: env("WEB_DIR", "./dist/web"),
  expectedStopped: (process.env.EXPECTED_STOPPED ?? "").split(",").map((s) => s.trim()).filter(Boolean),
};

if (config.sessionSecret.length < 32) {
  throw new Error("COCKPIT_SESSION_SECRET doit faire au moins 32 caractères");
}
