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
    [ctr("ix-jellyfin-jellyfin-1", "ix-jellyfin")],
    [{ group: "Médias", name: "Jellyfin", url: "http://x", container: "ix-jellyfin-jellyfin-1", keywords: ["films", "vidéo"] }],
    { containers: { "ix-jellyfin-jellyfin-1": ["vidéo", "média"] }, projects: { jellyfin: ["streaming"] } },
  );
  assert.deepEqual(c.keywords, ["vidéo", "média", "streaming", "Jellyfin", "films"]);
});

test("un conteneur sans mot-clé reste tel quel", () => {
  const c = ctr("loki", "security-stack");
  assert.equal(withKeywords([c], [], {})[0], c);
});
