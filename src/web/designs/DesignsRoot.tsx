import { Suspense, useEffect, useState, type FormEvent } from "react";
import { api, Unauthorized } from "../api";
import { DESIGNS } from "./catalog";
import { useCockpit } from "./useCockpit";
import "./shell.css";

type AuthState = "checking" | "in" | "out";

export function DesignsRoot() {
  const [auth, setAuth] = useState<AuthState>("checking");
  useEffect(() => {
    api("/api/me")
      .then(() => setAuth("in"))
      .catch((err) => setAuth(err instanceof Unauthorized ? "out" : "in"));
  }, []);

  const m = location.pathname.match(/^\/designs\/(\d+)\/?$/);
  const design = m ? DESIGNS.find((d) => d.id === Number(m[1])) : undefined;

  if (auth === "checking") return null;
  if (auth === "out") return <ShellLogin onDone={() => setAuth("in")} />;
  if (!design) return <Index />;
  return <DesignPage id={design.id} onLogout={() => setAuth("out")} />;
}

function DesignPage({ id, onLogout }: { id: number; onLogout: () => void }) {
  const cockpit = useCockpit(onLogout);
  const design = DESIGNS.find((d) => d.id === id)!;
  useEffect(() => {
    document.title = `${design.name} · designs · cockpit`;
  }, [design.name]);
  return (
    <>
      <Suspense fallback={null}>
        <design.Component cockpit={cockpit} />
      </Suspense>
      <Switcher current={id} />
    </>
  );
}

// Petit sélecteur en bas à gauche, commun à toutes les maquettes.
function Switcher({ current }: { current: number }) {
  return (
    <nav className="dz-switcher" aria-label="Maquettes">
      <a href="/designs">designs</a>
      {DESIGNS.map((d) => (
        <a key={d.id} href={`/designs/${d.id}`} aria-current={d.id === current ? "page" : undefined} title={d.name}>
          {d.id}
        </a>
      ))}
      <a href="/" title="Tableau de bord actuel">actuel</a>
    </nav>
  );
}

function Index() {
  useEffect(() => {
    document.title = "designs · cockpit";
  }, []);
  return (
    <main className="dz-index">
      <header>
        <h1>cockpit / designs</h1>
        <p>
          Cinq mises en page de « Clair », toutes branchées sur les vraies données : alertes, chiffres et tous les services
          visibles sans faire défiler, les conteneurs en dessous, la todo sur le côté. Le tableau de bord actuel reste sur <a href="/">/</a>.
        </p>
      </header>
      <ol>
        {DESIGNS.map((d) => (
          <li key={d.id}>
            <a href={`/designs/${d.id}`}>
              <span className="dz-num">{d.id}</span>
              <span className="dz-name">{d.name}</span>
              <span className="dz-structure">{d.structure}</span>
              <span className="dz-look">{d.look}</span>
            </a>
          </li>
        ))}
      </ol>
    </main>
  );
}

function ShellLogin({ onDone }: { onDone: () => void }) {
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
    <main className="dz-login">
      <form onSubmit={submit}>
        <h1>cockpit / designs</h1>
        <label htmlFor="dz-password">Mot de passe</label>
        <input id="dz-password" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy || !password}>{busy ? "Connexion…" : "Entrer"}</button>
      </form>
    </main>
  );
}
