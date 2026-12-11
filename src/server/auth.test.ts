import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession, hashPassword, isValidSession, LoginLimiter, SESSION_TTL_MS, verifyPassword } from "./auth.js";

const SECRET = "x".repeat(40);

test("un mot de passe haché se vérifie, un mauvais est refusé", async () => {
  const hash = await hashPassword("correct horse battery");
  assert.equal(await verifyPassword("correct horse battery", hash), true);
  assert.equal(await verifyPassword("wrong", hash), false);
  assert.equal(await verifyPassword("x", "pas-un-hash"), false);
});

test("une session signée est valide jusqu'à expiration", () => {
  const now = Date.now();
  const token = createSession(SECRET, now);
  assert.equal(isValidSession(token, SECRET, now), true);
  assert.equal(isValidSession(token, SECRET, now + SESSION_TTL_MS + 1), false);
  assert.equal(isValidSession(token, "y".repeat(40), now), false);
});

test("une session modifiée est refusée", () => {
  const token = createSession(SECRET);
  const [, rest] = token.split(/\.(.*)/s);
  const forged = `${Date.now() + 10 * SESSION_TTL_MS}.${rest}`;
  assert.equal(isValidSession(forged, SECRET), false);
  assert.equal(isValidSession(undefined, SECRET), false);
});

test("le limiteur bloque après 5 échecs puis se libère", () => {
  const l = new LoginLimiter(5, 1000);
  for (let i = 0; i < 5; i++) l.fail("ip", 0);
  assert.equal(l.blocked("ip", 10), true);
  assert.equal(l.blocked("autre", 10), false);
  assert.equal(l.blocked("ip", 2000), false);
});

test("une session ouverte avant un changement de mot de passe est refusée", () => {
  const now = Date.now();
  const token = createSession(SECRET, now);
  assert.equal(isValidSession(token, SECRET, now + 10, now), true);
  assert.equal(isValidSession(token, SECRET, now + 10, now + 1), false);
});

test("le limiteur peut être vidé", () => {
  const l = new LoginLimiter(1, 1000);
  l.fail("ip", 0);
  assert.equal(l.blocked("ip", 10), true);
  l.clear();
  assert.equal(l.blocked("ip", 10), false);
});

test("une tentative est comptée avant la vérification : une rafale ne dépasse pas la limite", () => {
  const l = new LoginLimiter(5, 1000);
  const accepted = Array.from({ length: 40 }, () => l.attempt("ip", 0)).filter(Boolean).length;
  assert.equal(accepted, 5);
  l.reset("ip");
  assert.equal(l.attempt("ip", 0), true);
});

test("le limiteur ne garde pas un nombre illimité d'IP", () => {
  const l = new LoginLimiter(5, 1000, 3);
  for (let i = 0; i < 10; i++) l.fail(`ip${i}`, 0);
  assert.equal(l.blocked("ip9", 10), false); // une seule tentative
  assert.equal((l as unknown as { failures: Map<string, number[]> }).failures.size <= 3, true);
});

test("un hash aux paramètres absurdes est refusé sans calcul", async () => {
  const salt = Buffer.alloc(16).toString("base64");
  const hash = Buffer.alloc(32).toString("base64");
  assert.equal(await verifyPassword("x", `scrypt:${2 ** 30}:8:1:${salt}:${hash}`), false);
  assert.equal(await verifyPassword("x", `scrypt:32768:8:1:${Buffer.alloc(4).toString("base64")}:${hash}`), false);
  assert.equal(await verifyPassword("x", `scrypt:32768:8:1:${salt}:${Buffer.alloc(8).toString("base64")}`), false);
});

test("un ancien hash en p=1 reste valide", async () => {
  const { scryptSync, randomBytes } = await import("node:crypto");
  const salt = randomBytes(16);
  const h = scryptSync("ancien mot de passe", salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  assert.equal(await verifyPassword("ancien mot de passe", `scrypt:32768:8:1:${salt.toString("base64")}:${h.toString("base64")}`), true);
});
