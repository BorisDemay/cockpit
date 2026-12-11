import assert from "node:assert/strict";
import { test } from "node:test";
import { rejectMutation } from "./guard.js";

const json = "application/json";

test("une requête JSON de la page du cockpit passe", () => {
  assert.equal(rejectMutation("POST", { contentType: json, secFetchSite: "same-origin" }), null);
  assert.equal(rejectMutation("POST", { contentType: "application/json; charset=utf-8", origin: "http://nas:8080", host: "nas:8080" }), null);
  assert.equal(rejectMutation("GET", { contentType: "text/plain", secFetchSite: "cross-site" }), null);
});

test("un type qui contient seulement « application/json » est refusé", () => {
  assert.equal(rejectMutation("POST", { contentType: "text/plain; charset=application/json", secFetchSite: "same-origin" }), "JSON attendu.");
  assert.equal(rejectMutation("POST", { contentType: "application/x-www-form-urlencoded", secFetchSite: "same-origin" }), "JSON attendu.");
  assert.equal(rejectMutation("DELETE", { secFetchSite: "same-origin" }), "JSON attendu.");
});

test("une requête venue d'un autre port ou d'un autre site est refusée", () => {
  assert.equal(rejectMutation("POST", { contentType: json, secFetchSite: "same-site" }), "Origine refusée.");
  assert.equal(rejectMutation("POST", { contentType: json, secFetchSite: "cross-site" }), "Origine refusée.");
  assert.equal(rejectMutation("POST", { contentType: json, origin: "http://nas:9000", host: "nas:8080" }), "Origine refusée.");
  assert.equal(rejectMutation("POST", { contentType: json, origin: "null", host: "nas:8080" }), "Origine refusée.");
});
