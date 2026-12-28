import { existsSync, readFileSync } from "node:fs";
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

// config/<nom>.json s'il existe (configuration réelle, non versionnée), sinon l'exemple versionné.
function configFile(name: string): string {
  const real = resolve(`config/${name}.json`);
  if (existsSync(real)) return real;
  console.warn(`config/${name}.json absent : utilisation de config/${name}.example.json`);
  return resolve(`config/${name}.example.json`);
}

export const config = {
  port: Number(env("PORT", "8080")),
  passwordHash: env("COCKPIT_PASSWORD_HASH"),
  sessionSecret: env("COCKPIT_SESSION_SECRET"),
  cookieSecure: env("COOKIE_SECURE", "false") === "true",
  dockerApi: env("DOCKER_API", "http://docker-reader:2375"),
  edfUrl: env("EDF_URL", "http://localhost:8001"),
  climatUrl: env("CLIMAT_URL", "http://localhost:8002"),
  assistantTokenHash: process.env.ASSISTANT_TOKEN_SHA256?.trim() || null,
  githubToken: process.env.GITHUB_TOKEN?.trim() || null,
  hostStatusFile: env("HOST_STATUS_FILE", "/host/host.json"),
  stateDir: env("STATE_DIR", "/state"),
  servicesFile: env("SERVICES_FILE", configFile("services")),
  keywordsFile: env("KEYWORDS_FILE", configFile("keywords")),
  todoSeedFile: env("TODO_SEED_FILE", configFile("todo-seed")),
  webDir: env("WEB_DIR", "./dist/web"),
  backupLabel: process.env.BACKUP_LABEL ?? "Backup",
  expectedStopped: (process.env.EXPECTED_STOPPED ?? "").split(",").map((s) => s.trim()).filter(Boolean),
};

if (config.assistantTokenHash && !/^[0-9a-f]{64}$/.test(config.assistantTokenHash)) {
  throw new Error("ASSISTANT_TOKEN_SHA256 doit être une empreinte SHA-256 (64 caractères hexadécimaux)");
}
if (config.sessionSecret.length < 32) {
  throw new Error("COCKPIT_SESSION_SECRET doit faire au moins 32 caractères");
}
