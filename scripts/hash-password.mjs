// Usage : npm run hash-password -- 'mon-mot-de-passe'
import { randomBytes, scrypt } from "node:crypto";

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error("Usage : npm run hash-password -- '<mot de passe d'au moins 12 caractères>'");
  process.exit(1);
}
const N = 2 ** 15, r = 8, p = 1;
const salt = randomBytes(16);
scrypt(password, salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 }, (err, hash) => {
  if (err) throw err;
  // Les « $ » doivent être doublés dans un .env lu par docker compose.
  const value = ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$");
  console.log(`COCKPIT_PASSWORD_HASH=${value.replaceAll("$", "$$$$")}`);
});
