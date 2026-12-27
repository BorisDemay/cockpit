import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/500.css";
import "@fontsource/bricolage-grotesque/700.css";
import { useEffect, useState, type FormEvent } from "react";
import { api, Unauthorized } from "./api";
import { Alerts, Containers, ErrorLine, Services, summary, TopBar, useFacts } from "./blocks";
import { CiPage } from "./ci";
import { SearchBox, SearchResults, useSearch } from "./search";
import { Logo } from "./icons";
import { useCockpit } from "./useCockpit";
import "./styles.css";

type AuthState = "checking" | "in" | "out";

// Lien de réinitialisation : /reset#<jeton>. Le jeton est lu puis retiré de l'adresse.
function takeResetToken(): string | null {
  if (location.pathname !== "/reset") return null;
  const token = location.hash.slice(1);
  history.replaceState(null, "", "/");
  return token || null;
}

export function App() {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [resetToken, setResetToken] = useState(takeResetToken);

  useEffect(() => {
    if (resetToken) return;
    api("/api/me")
      .then(() => setAuth("in"))
      .catch((err) => setAuth(err instanceof Unauthorized ? "out" : "in"));
  }, [resetToken]);

  if (resetToken) {
    return (
      <Reset
        token={resetToken}
        onDone={() => {
          setResetToken(null);
          setAuth("in");
        }}
      />
    );
  }
  if (auth === "checking") return null;
  if (auth === "out") return <Login onDone={() => setAuth("in")} />;
  const out = () => setAuth("out");
  const logout = async () => {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    out();
  };
  if (/^\/ci\/?$/.test(location.pathname)) return <CiPage onLogout={logout} onUnauthorized={out} />;
  return <Dashboard onLogout={logout} onUnauthorized={out} />;
}

// En haut, sur toute la largeur : la barre (chiffres, todo, recherche), la phrase d'état et les alertes.
// Dessous : tous les services rangés par catégorie, puis les conteneurs.
// Pendant une recherche, la page s'estompe et les résultats s'affichent au centre.
function Dashboard({ onLogout, onUnauthorized }: { onLogout: () => void; onUnauthorized: () => void }) {
  const c = useCockpit(onUnauthorized);
  const f = useFacts(c);
  const s = useSearch(c);

  return (
    <div className={`page ${s.active ? "searching" : ""}`}>
      <div className="head">
        <TopBar c={c} f={f} search={<SearchBox s={s} />} onLogout={onLogout} />
        {s.active && <SearchResults s={s} />}
      </div>
      {s.active && <div className="backdrop" onClick={s.close} />}
      {c.actionError && <ErrorLine onClose={c.clearActionError}>{c.actionError}</ErrorLine>}
      <div className="dimmable">
        <div className="top">
          <h1 className="summary">{summary(c, f)}</h1>
          <Alerts f={f} />
        </div>
        <main className="main">
          <Services services={c.services} />
          <Containers f={f} />
        </main>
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
        <h1 className="brand">
            <Logo size={34} /> cockpit
          </h1>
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

function Reset({ token, onDone }: { token: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tooShort = password.length < 12;
  const mismatch = confirm.length > 0 && confirm !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (tooShort || password !== confirm) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/reset", { method: "POST", body: { token, password } });
      onDone();
    } catch (err) {
      setError(err instanceof Unauthorized ? "Lien invalide." : err instanceof Error ? err.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1 className="brand">
          <Logo size={34} /> cockpit
        </h1>
        <label htmlFor="new-password">Nouveau mot de passe</label>
        <input id="new-password" type="password" autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        <label htmlFor="confirm-password">Encore une fois</label>
        <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <p className="hint">Au moins 12 caractères.</p>
        {mismatch && <p className="error">Les deux mots de passe sont différents.</p>}
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={busy || tooShort || password !== confirm}>
          {busy ? "Enregistrement…" : "Changer le mot de passe"}
        </button>
      </form>
    </main>
  );
}
