// Accès d'un assistant (programme) : un jeton à lui, qui n'ouvre que l'état du serveur et la todo.
import { createHash, timingSafeEqual } from "node:crypto";

const ALLOWED: [method: string, path: RegExp][] = [
  ["GET", /^\/api\/(overview|todos)$/],
  ["POST", /^\/api\/todos$/],
  ["PATCH", /^\/api\/todos\/[0-9a-f-]{36}$/],
];

/** Seule l'empreinte du jeton est sur le serveur : lire le .env ne suffit pas pour s'en servir. */
export function isAssistant(authorization: string | undefined, tokenHash: string | null): boolean {
  const token = /^Bearer (\S{32,200})$/.exec(authorization ?? "")?.[1];
  if (!token || !tokenHash) return false;
  return timingSafeEqual(createHash("sha256").update(token).digest(), Buffer.from(tokenHash, "hex"));
}

export function assistantMay(method: string, path: string): boolean {
  return ALLOWED.some(([m, p]) => m === method && p.test(path));
}
