import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { JsonStore } from "./store.js";

test("des lectures simultanées au premier démarrage créent le fichier une seule fois", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cockpit-store-"));
  try {
    let created = 0;
    const store = JsonStore.in<{ n: number }>(dir, "s.json", () => ({ n: ++created }));
    const values = await Promise.all(Array.from({ length: 20 }, () => store.get()));
    assert.equal(created, 1);
    assert.ok(values.every((v) => v.n === 1));
    assert.deepEqual(await readdir(dir), ["s.json"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
