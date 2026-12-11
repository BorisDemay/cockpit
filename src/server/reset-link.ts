// Crée un lien de réinitialisation du mot de passe, valable une heure.
// Sur le serveur : docker exec cockpit node dist/server/reset-link.js [url-de-base]
import { createResetToken, RESET_TTL_MS } from "./reset.js";

const base = (process.argv[2] ?? process.env.PUBLIC_URL ?? "http://localhost:8080").replace(/\/+$/, "");
const token = await createResetToken(process.env.STATE_DIR ?? "/state");
console.log(`${base}/reset#${token}`);
console.error(`Lien valable ${RESET_TTL_MS / 60_000} minutes, une seule fois.`);
