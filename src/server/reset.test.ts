import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { consumeResetToken, createResetToken, RESET_TTL_MS } from "./reset.js";

const dir = () => mkdtemp(join(tmpdir(), "cockpit-reset-"));

test("un jeton de réinitialisation ne sert qu'une fois", async () => {
  const d = await dir();
  const token = await createResetToken(d, 0);
  assert.equal(await consumeResetToken(d, "mauvais", 10), false);
  assert.equal(await consumeResetToken(d, token, 10), true);
  assert.equal(await consumeResetToken(d, token, 20), false);
});

test("un jeton expiré est refusé, comme un jeton absent", async () => {
  const d = await dir();
  assert.equal(await consumeResetToken(d, "x", 0), false);
  const token = await createResetToken(d, 0);
  assert.equal(await consumeResetToken(d, token, RESET_TTL_MS + 1), false);
  assert.equal(await consumeResetToken(d, undefined, 0), false);
});

test("deux utilisations simultanées : une seule réussit", async () => {
  const d = await dir();
  const token = await createResetToken(d, 0);
  const results = await Promise.all([consumeResetToken(d, token, 1), consumeResetToken(d, token, 1)]);
  assert.deepEqual(results.sort(), [false, true]);
});
