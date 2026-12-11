// Usage : npm run hash-password   (le mot de passe est demandé, sans écho : il ne finit pas dans l'historique du shell)
//         printf '%s' "$MOT_DE_PASSE" | npm run --silent hash-password
import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline";

async function readPassword() {
  if (!process.stdin.isTTY) {
    let data = "";
    for await (const chunk of process.stdin) data += chunk;
    return data.replace(/\r?\n$/, "");
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  // Masque la saisie : readline réécrit la ligne, on n'affiche que l'invite.
  rl._writeToOutput = (s) => {
    if (s.includes("Mot de passe")) process.stderr.write(s);
  };
  const password = await new Promise((resolve) => rl.question("Mot de passe (12 caractères minimum) : ", resolve));
  rl.close();
  process.stderr.write("\n");
  return password;
}

if (process.argv[2] !== undefined) {
  console.error("Le mot de passe ne se passe plus en argument (il resterait dans l'historique du shell) : lance la commande sans argument.");
  process.exit(1);
}
const password = await readPassword();
if (password.length < 12) {
  console.error("Il faut au moins 12 caractères.");
  process.exit(1);
}
const N = 2 ** 15, r = 8, p = 3; // même profil que src/server/auth.ts
const salt = randomBytes(16);
scrypt(password, salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, hash) => {
  if (err) throw err;
  console.log(`COCKPIT_PASSWORD_HASH=${["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join(":")}`);
});
