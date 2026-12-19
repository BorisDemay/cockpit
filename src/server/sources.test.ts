import assert from "node:assert/strict";
import { test } from "node:test";
import { toEnergySummary } from "./sources.js";

test("la dépense de la veille est reprise telle que l'API EDF l'a calculée", () => {
  const e = toEnergySummary({
    available: true, date: "2026-01-05", is_yesterday: true, kwh: 19.17, cost_eur: 3.81,
    hp_kwh: 13.78, hc_kwh: 5.39, complete: true, tariff_label: "Tarif test HP/HC",
  });
  assert.deepEqual(e, {
    date: "2026-01-05", isYesterday: true, kwh: 19.17, costEur: 3.81,
    hpKwh: 13.78, hcKwh: 5.39, complete: true, tariff: "Tarif test HP/HC",
  });
});

test("une veille pas encore publiée remonte comme une erreur de la source", () => {
  assert.throws(() => toEnergySummary({ available: false, error: "pas encore publiée" }), /pas encore publiée/);
  assert.throws(() => toEnergySummary({ available: true }), /indisponible/);
});

test("des champs manquants ou invalides donnent 0, jamais NaN", () => {
  const e = toEnergySummary({ available: true, date: "2026-01-05", kwh: Number.NaN });
  assert.equal(e.kwh, 0);
  assert.equal(e.costEur, 0);
  assert.equal(e.isYesterday, false);
  assert.equal(e.tariff, null);
});
