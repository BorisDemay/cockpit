import assert from "node:assert/strict";
import { test } from "node:test";
import type { HostStatus } from "../shared/types.js";
import { computeAlerts, updateCrcHistory } from "./alerts.js";

const now = new Date("2026-12-09T22:00:00Z");

function host(over: Partial<HostStatus> = {}): HostStatus {
  return {
    collectedAt: "2026-12-09T21:58:00Z",
    hostname: "nas",
    uptimeSeconds: 1000,
    load: [0.3, 0.3, 0.3],
    memory: { totalBytes: 1, availableBytes: 1 },
    pools: [{ name: "tank", health: "ONLINE", capacityPct: 63, sizeBytes: 1, allocBytes: 1, errors: { read: 0, write: 0, cksum: 0 } }],
    disks: [{ device: "sdb", model: "SSD", serial: "S1", passed: true, temperatureC: 30, powerOnHours: 1, crcErrors: 158, reallocated: 0, pending: 0 }],
    snapshots: { tasksEnabled: 1, total: 10, newestAt: "2026-12-09T00:00:00Z" },
    backup: { at: "2026-12-09T02:30:00Z", ok: true, message: "OK" },
    truenas: { version: "25.04.0", updateAvailable: null },
    apps: [],
    ...over,
  };
}

const ok = <T>(data: T) => ({ data, error: null, fetchedAt: now.toISOString() });
const base = { containers: ok([]), climate: ok({ updatedAt: null, outdoorTemp: null, units: [] }), energyError: null, crcHistory: {} };

test("un NAS sain ne produit aucune alerte", () => {
  assert.deepEqual(computeAlerts({ ...base, host: ok(host()) }, now), []);
});

test("absence de tâche de snapshot et backup en retard", () => {
  const h = host({
    snapshots: { tasksEnabled: 0, total: 0, newestAt: null },
    backup: { at: "2026-12-07T02:30:00Z", ok: true, message: "OK" },
  });
  const ids = computeAlerts({ ...base, host: ok(h) }, now).map((a) => a.id);
  assert.deepEqual(ids, ["backup-old", "no-snapshot-task"]);
});

test("une hausse du compteur CRC déclenche une alerte pendant 7 jours", () => {
  let hist = updateCrcHistory({}, host(), now);
  assert.equal(hist.S1.lastIncreaseAt, null);
  const later = host({ disks: [{ ...host().disks[0], crcErrors: 162 }] });
  hist = updateCrcHistory(hist, later, now);
  assert.equal(hist.S1.value, 162);
  const alerts = computeAlerts({ ...base, host: ok(later), crcHistory: hist }, now);
  assert.ok(alerts.some((a) => a.id === "crc-sdb"));
  const in8days = new Date(now.getTime() + 8 * 24 * 3600 * 1000);
  const fresh = host({ collectedAt: in8days.toISOString(), disks: later.disks, snapshots: { ...host().snapshots, newestAt: in8days.toISOString() }, backup: { at: in8days.toISOString(), ok: true, message: "OK" } });
  assert.ok(!computeAlerts({ ...base, host: ok(fresh), crcHistory: hist }, in8days).some((a) => a.id === "crc-sdb"));
});

test("conteneurs : unhealthy, crash récent, vieux arrêts regroupés", () => {
  const c = (name: string, state: string, health: "unhealthy" | null, exitCode: number | null, finishedAt: string | null = null) => ({
    id: name, name, image: "img", project: null, state, health, status: "", startedAt: null, finishedAt, restartCount: 0, exitCode, ports: [],
  });
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const alerts = computeAlerts(
    {
      ...base,
      host: ok(host()),
      containers: ok([
        c("a", "running", "unhealthy", null),
        c("b", "exited", null, 1, hoursAgo(2)),
        c("init", "exited", null, 0, hoursAgo(2)),
        c("vieux", "exited", null, 137, hoursAgo(24 * 60)),
        c("attendu", "exited", null, 1, hoursAgo(1)),
      ]),
      expectedStopped: ["attendu"],
    },
    now,
  );
  assert.deepEqual(alerts.map((a) => [a.id, a.level]), [["unhealthy-a", "crit"], ["exited-b", "warn"], ["abandoned-containers", "info"]]);
  assert.match(alerts[2].detail ?? "", /vieux/);
});

test("pool dégradé et erreurs d'E/S", () => {
  const h = host({ pools: [{ name: "boot-pool", health: "DEGRADED", capacityPct: 12, sizeBytes: 1, allocBytes: 1, errors: { read: 5, write: 19, cksum: 0 } }] });
  const alerts = computeAlerts({ ...base, host: ok(h) }, now);
  assert.deepEqual(alerts.map((a) => a.id), ["pool-boot-pool", "pool-errors-boot-pool"]);
});

test("les noms d'image sont raccourcis", async () => {
  const { shortImage } = await import("./sources.js");
  assert.equal(shortImage("ghcr.io/home-operations/sonarr:5.0.0@sha256:abcdef0123"), "home-operations/sonarr:5.0.0");
  assert.equal(shortImage("nginx:alpine"), "nginx:alpine");
  assert.equal(shortImage("sha256:0123456789abcdef0123"), "0123456789ab");
});

test("l'historique CRC reste le même objet quand rien ne change (aucune écriture)", () => {
  const h1 = updateCrcHistory({}, host(), now);
  assert.equal(updateCrcHistory(h1, host(), now), h1);
});
