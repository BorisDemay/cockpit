import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Réinitialisation du mot de passe par lien : un jeton aléatoire, à usage unique, valable une heure.
// Seule son empreinte SHA-256 est écrite sur disque (dans /state, lisible par le seul uid 3000).
// Le jeton est créé hors du serveur (`docker exec cockpit node dist/server/reset-link.js`),
// donc le fichier est relu à chaque tentative.

export const RESET_TTL_MS = 60 * 60 * 1000;
export const MIN_PASSWORD_LENGTH = 12;
const RESET_FILE = "password-reset.json";

interface ResetFile {
  sha256: string;
  expires: number;
}

const digest = (token: string) => createHash("sha256").update(token).digest();

export async function createResetToken(stateDir: string, now = Date.now()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const content: ResetFile = { sha256: digest(token).toString("hex"), expires: now + RESET_TTL_MS };
  await mkdir(stateDir, { recursive: true });
  const file = join(stateDir, RESET_FILE);
  await writeFile(`${file}.tmp`, JSON.stringify(content), { mode: 0o600 });
  await rename(`${file}.tmp`, file);
  return token;
}

let queue: Promise<unknown> = Promise.resolve();

// Vrai si le jeton est le bon et n'a pas expiré ; il est alors effacé (usage unique).
// Les appels passent l'un après l'autre, pour qu'un même jeton ne serve jamais deux fois.
export function consumeResetToken(stateDir: string, token: unknown, now = Date.now()): Promise<boolean> {
  const run = queue.then(async () => {
    if (typeof token !== "string" || !token) return false;
    const file = join(stateDir, RESET_FILE);
    let stored: ResetFile;
    try {
      stored = JSON.parse(await readFile(file, "utf8")) as ResetFile;
    } catch {
      return false;
    }
    if (!(stored.expires > now)) {
      await rm(file, { force: true });
      return false;
    }
    const expected = Buffer.from(stored.sha256, "hex");
    const actual = digest(token);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return false;
    await rm(file, { force: true });
    return true;
  });
  queue = run.catch(() => {});
  return run;
}
