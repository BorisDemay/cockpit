import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContainerInfo } from "../shared/types.js";
import { withKeywords } from "./services.js";

const ctr = (name: string, project: string | null): ContainerInfo => ({
  id: name, name, image: "img", project, state: "running", health: null, status: "Up",
  startedAt: null, finishedAt: null, restartCount: 0, exitCode: null, ports: [],
});

test("un conteneur reçoit ses mots-clés, ceux de son projet et ceux du service lié, sans doublon", () => {
  const [c] = withKeywords(
    [ctr("ix-plex-plex-1", "ix-plex")],
    [{ group: "Médias", name: "Plex", url: "http://x", container: "ix-plex-plex-1", keywords: ["films", "vidéo"] }],
    { containers: { "ix-plex-plex-1": ["vidéo", "média"] }, projects: { plex: ["streaming"] } },
  );
  assert.deepEqual(c.keywords, ["vidéo", "média", "streaming", "Plex", "films"]);
});

test("un conteneur sans mot-clé reste tel quel", () => {
  const c = ctr("uptime-kuma", "monitoring");
  assert.equal(withKeywords([c], [], {})[0], c);
});

test("un nom de projet ou de conteneur qui vise le prototype ne casse rien", () => {
  const names = ["constructor", "toString", "__proto__", "hasOwnProperty"];
  const out = withKeywords(names.map((n) => ctr(n, n)), [], { containers: {}, projects: {} });
  assert.deepEqual(out.map((c) => c.keywords), names.map(() => undefined));
  const kw = JSON.parse('{"projects": {"__proto__": ["piège"]}, "containers": {"constructor": ["ok"]}}');
  assert.deepEqual(withKeywords([ctr("constructor", "__proto__")], [], kw)[0].keywords, ["ok", "piège"]);
});
