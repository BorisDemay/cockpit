import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useEffect, useState, type FormEvent } from "react";
import { api, Unauthorized } from "./api";
import { Alerts, Containers, ErrorLine, Services, summary, Todos, TopBar, useFacts } from "./blocks";
import { SearchBox, SearchResults, useSearch } from "./search";
import { DesignIndex, DesignNav, TodoBeside, TodoDrawer, TodoMenu, TodoSection, TodoStrip } from "./todo-designs";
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
  // /design et /design/1 à 5 : propositions pour la todo (temporaire).
  const m = location.pathname.match(/^\/designs?(?:\/([1-5]))?\/?$/);
  if (m && !m[1]) return <DesignIndex />;
  const variant = m ? Number(m[1]) : 0;
  return (
    <>
      <Dashboard onLogout={() => setAuth("out")} variant={variant} />
      {m && <DesignNav current={variant} />}
    </>
  );
}

// En haut, sur toute la largeur : la barre avec les chiffres et la recherche, la phrase d'état et les alertes.
// Dessous : tous les services puis les conteneurs, avec la todo à droite.
// Pendant une recherche, la page s'estompe et les résultats s'affichent au centre.
function Dashboard({ onLogout, variant = 0 }: { onLogout: () => void; variant?: number }) {
  const c = useCockpit(onLogout);
  const f = useFacts(c);
  const s = useSearch(c);

  async function logout() {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    onLogout();
  }

  return (
    <div className={`page ${s.active ? "searching" : ""}`}>
      <div className="head">
        <TopBar c={c} f={f} search={<SearchBox s={s} />} extra={variant === 1 && <TodoMenu c={c} />} onLogout={logout} />
        {s.active && <SearchResults s={s} />}
      </div>
      {s.active && <div className="backdrop" onClick={s.close} />}
      {c.actionError && <ErrorLine onClose={c.clearActionError}>{c.actionError}</ErrorLine>}
      <div className="dimmable">
        <div className="top">
          <h1 className="summary">{summary(c, f)}</h1>
          {variant === 3 ? (
            <div className="td3-row">
              <Alerts f={f} />
              <TodoBeside c={c} />
            </div>
          ) : (
            <Alerts f={f} />
          )}
          {variant === 5 && <TodoStrip c={c} />}
        </div>
        <div className={variant ? "layout-full" : "layout"}>
          <main className="main">
            <Services services={c.services} />
            {variant === 4 && <TodoSection c={c} />}
            <Containers f={f} />
          </main>
          {!variant && <Todos c={c} />}
        </div>
      </div>
      {variant === 2 && <TodoDrawer c={c} />}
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
