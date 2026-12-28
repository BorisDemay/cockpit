import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { assistantMay, isAssistant } from "./assistant.js";

const token = "j".repeat(43);
const hash = createHash("sha256").update(token).digest("hex");

test("seul le bon jeton est accepté", () => {
  assert.equal(isAssistant(`Bearer ${token}`, hash), true);
  for (const header of [undefined, "", "Bearer ", token, `Bearer ${token}x`, `Basic ${token}`, `Bearer ${hash}`, `Bearer ${token} `]) {
    assert.equal(isAssistant(header, hash), false, String(header));
  }
});

test("sans empreinte configurée, aucun jeton n'est accepté", () => {
  assert.equal(isAssistant(`Bearer ${token}`, null), false);
});

test("l'assistant lit l'état, ajoute et coche des tâches, rien d'autre", () => {
  const todo = `/api/todos/${randomUUID()}`;
  for (const [method, path] of [["GET", "/api/overview"], ["GET", "/api/todos"], ["POST", "/api/todos"], ["PATCH", todo]]) {
    assert.equal(assistantMay(method, path), true, `${method} ${path}`);
  }
  for (const [method, path] of [["DELETE", todo], ["GET", "/api/ci"], ["GET", "/api/services"], ["GET", "/api/me"], ["POST", "/api/overview"], ["PATCH", "/api/todos/../ci"], ["GET", "/api/todos/"]]) {
    assert.equal(assistantMay(method, path), false, `${method} ${path}`);
  }
});
