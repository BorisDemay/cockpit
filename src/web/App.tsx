import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useEffect, useState, type FormEvent } from "react";
import { api, Unauthorized } from "./api";
import { Alerts, Containers, ErrorLine, Services, summary, Todos, TopBar, useFacts } from "./blocks";
import { useCockpit } from "./useCockpit";
import "./styles.css";

type AuthState = "checking" | "in" | "out";

export function App() {
  const [auth, setAuth] = useState<AuthState>("checking");

  useEffect(() => {
    api("/api/me")
      .then(() => setAuth("in"))
      .catch((err) => setAuth(err instanceof Unauthorized ? "out" : "in"));
  }, []);

  if (auth === "checking") return null;
  if (auth === "out") return <Login onDone={() => setAuth("in")} />;
  return <Dashboard onLogout={() => setAuth("out")} />;
}

// En haut, sur toute la largeur : la barre avec les chiffres, la phrase d'état et les alertes.
// Dessous : tous les services puis les conteneurs, avec la todo à droite.
function Dashboard({ onLogout }: { onLogout: () => void }) {
  const c = useCockpit(onLogout);
  const f = useFacts(c);

  async function logout() {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    onLogout();
  }

  return (
    <div className="page">
      <TopBar c={c} f={f} onLogout={logout} />
      {c.actionError && <ErrorLine onClose={c.clearActionError}>{c.actionError}</ErrorLine>}
      <div className="top">
        <h1 className="summary">{summary(c, f)}</h1>
        <Alerts f={f} />
      </div>
      <div className="layout">
        <main className="main">
          <Services services={c.services} />
          <Containers f={f} />
        </main>
        <Todos c={c} />
      </div>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/login", { method: "POST", body: { password } });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1 className="brand">cockpit</h1>
        <label htmlFor="password">Mot de passe</label>
        <input id="password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || !password}>
          {busy ? "Connexion…" : "Entrer"}
        </button>
      </form>
    </main>
  );
}
