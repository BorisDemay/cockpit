import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

export const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

// En HTTPS, le préfixe __Host- oblige le navigateur à n'envoyer le cookie qu'à cet hôte exact, en HTTPS.
export const sessionCookieName = (secure: boolean) => (secure ? "__Host-cockpit_session" : "cockpit_session");

// Format : scrypt:N:r:p:selBase64:hashBase64 (sans « $ », que docker compose interpréterait)
export async function hashPassword(password: string): Promise<string> {
  // Profil OWASP pour 32 Mo de mémoire par vérification : N=2^15, r=8, p=3.
  const N = 2 ** 15, r = 8, p = 3;
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join(":");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const N = Number(n), R = Number(r), P = Number(p);
  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(hashB64, "base64");
  // Un hash aux paramètres absurdes (coût énorme, sel ou empreinte trop courts) est refusé.
  const sane = Number.isInteger(Math.log2(N)) && N >= 2 ** 14 && N <= 2 ** 17 && R >= 8 && R <= 16 && P >= 1 && P <= 4;
  if (!sane || salt.length < 16 || expected.length !== 32) return false;
  const actual = await scryptAsync(password, salt, expected.length, { N, r: R, p: P, maxmem: 256 * 1024 * 1024 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSession(secret: string, now = Date.now()): string {
  const payload = `${now + SESSION_TTL_MS}.${randomBytes(9).toString("base64url")}`;
  return `${payload}.${sign(payload, secret)}`;
}

// notBefore : les sessions ouvertes avant cette date (changement de mot de passe) sont refusées.
export function isValidSession(token: string | undefined, secret: string, now = Date.now(), notBefore = 0): boolean {
  if (!token) return false;
  const i = token.lastIndexOf(".");
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const given = Buffer.from(token.slice(i + 1));
  const expected = Buffer.from(sign(payload, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  const expires = Number(payload.split(".")[0]);
  return Number.isFinite(expires) && expires > now && expires - SESSION_TTL_MS >= notBefore;
}

// Identifiant et expiration d'une session (à n'appeler que sur un jeton déjà validé), pour la révoquer.
export function sessionId(token: string): { id: string; expires: number } {
  const [expires, id] = token.split(".");
  return { id, expires: Number(expires) };
}

// Limite les tentatives de connexion : 5 par IP sur 15 minutes.
// Une tentative est comptée dès son arrivée, avant la vérification (lente) du mot de passe :
// une rafale de requêtes parallèles ne peut donc pas dépasser la limite.
export class LoginLimiter {
  private failures = new Map<string, number[]>();
  constructor(private max = 5, private windowMs = 15 * 60 * 1000, private maxIps = 10_000) {}

  blocked(ip: string, now = Date.now()): boolean {
    return this.recent(ip, now).length >= this.max;
  }

  // Réserve une tentative ; faux si la limite est atteinte. Un succès la rend avec reset().
  attempt(ip: string, now = Date.now()): boolean {
    if (this.blocked(ip, now)) return false;
    this.fail(ip, now);
    return true;
  }

  fail(ip: string, now = Date.now()): void {
    if (!this.failures.has(ip) && this.failures.size >= this.maxIps) this.prune(now);
    this.failures.set(ip, [...this.recent(ip, now), now]);
  }

  private prune(now: number): void {
    for (const [ip] of this.failures) if (!this.recent(ip, now).length) this.failures.delete(ip);
    // Encore plein : on oublie les plus anciennes IP plutôt que de grossir sans fin.
    for (const [ip] of this.failures) {
      if (this.failures.size < this.maxIps) break;
      this.failures.delete(ip);
    }
  }

  reset(ip: string): void {
    this.failures.delete(ip);
  }

  clear(): void {
    this.failures.clear();
  }

  private recent(ip: string, now: number): number[] {
    return (this.failures.get(ip) ?? []).filter((t) => now - t < this.windowMs);
  }
}
