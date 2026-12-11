// Lecteur Docker du cockpit : le seul conteneur qui touche au socket Docker.
//
// Il ne répond qu'à GET /containers et ne renvoie, pour chaque conteneur, que ce que le tableau
// de bord affiche : nom, image, état, santé, ports publiés, projet compose, dates et code de sortie.
// Jamais les variables d'environnement, les montages, les labels (sauf le projet), les journaux
// ni les fichiers. Le cockpit ne peut rien demander d'autre au démon Docker, même compromis.
// Aucune dépendance : Node seul, pour garder ce code court et facile à relire.
import { request, createServer } from "node:http";

const SOCKET = process.env.DOCKER_SOCKET ?? "/var/run/docker.sock";
const PORT = Number(process.env.PORT ?? 2375);
const MAX_RESPONSE = 32 * 1024 * 1024;

function docker(path) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: SOCKET, path, method: "GET", timeout: 8000 }, (res) => {
      const chunks = [];
      let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > MAX_RESPONSE) req.destroy(new Error("réponse Docker trop grande"));
        else chunks.push(c);
      });
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(`Docker ${path} → HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("timeout", () => req.destroy(new Error("Docker ne répond pas")));
    req.on("error", reject);
    req.end();
  });
}

const str = (v) => (typeof v === "string" ? v : "");
const int = (v) => (Number.isInteger(v) ? v : null);

function details(d) {
  const s = d?.State ?? {};
  return {
    RestartCount: int(d?.RestartCount) ?? 0,
    State: {
      StartedAt: str(s.StartedAt),
      FinishedAt: str(s.FinishedAt),
      ExitCode: int(s.ExitCode),
      Health: s.Health ? { Status: str(s.Health.Status) } : undefined,
    },
  };
}

async function containers() {
  const list = await docker("/containers/json?all=1");
  return Promise.all(
    list.map(async (c) => {
      const id = str(c.Id);
      // L'identifiant vient du démon, mais on le vérifie avant de l'insérer dans un chemin.
      const inspect = /^[0-9a-f]{64}$/.test(id) ? await docker(`/containers/${id}/json`).catch(() => null) : null;
      const project = c.Labels?.["com.docker.compose.project"];
      return {
        Id: id,
        Names: Array.isArray(c.Names) ? c.Names.map(str) : [],
        Image: str(c.Image),
        State: str(c.State),
        Status: str(c.Status),
        Labels: typeof project === "string" ? { "com.docker.compose.project": project } : {},
        Ports: (Array.isArray(c.Ports) ? c.Ports : []).map((p) => ({
          IP: typeof p.IP === "string" ? p.IP : undefined,
          PrivatePort: int(p.PrivatePort),
          PublicPort: int(p.PublicPort) ?? undefined,
          Type: str(p.Type),
        })),
        Details: inspect ? details(inspect) : null,
      };
    }),
  );
}

createServer(async (req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
  };
  if (req.method !== "GET") return send(405, { error: "lecture seule" });
  if (req.url === "/health") {
    // Sain seulement si le démon répond : le contenu de /version n'est pas relayé.
    return docker("/version").then(() => send(200, { ok: true }), () => send(503, { ok: false }));
  }
  if (req.url !== "/containers") return send(404, { error: "introuvable" });
  try {
    send(200, await containers());
  } catch (err) {
    send(502, { error: err instanceof Error ? err.message : String(err) });
  }
}).listen(PORT, "0.0.0.0", () => console.log(`docker-reader sur :${PORT}`));
