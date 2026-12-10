import { useEffect, useState } from "react";
import type { Overview, ServiceWithStatus, Todo } from "../shared/types";
import { api, Unauthorized } from "./api";
import { Alerts } from "./components/Alerts";
import { Climate } from "./components/Climate";
import { Containers } from "./components/Containers";
import { Energy } from "./components/Energy";
import { Header } from "./components/Header";
import { Login } from "./components/Login";
import { Services } from "./components/Services";
import { Storage } from "./components/Storage";
import { Todos } from "./components/Todos";
import { usePoll } from "./usePoll";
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

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const overview = usePoll<Overview>("/api/overview", 30_000, onLogout);
  const services = usePoll<ServiceWithStatus[]>("/api/services", 60_000, onLogout);
  const todos = usePoll<Todo[]>("/api/todos", 120_000, onLogout);
  const [actionError, setActionError] = useState<string | null>(null);
  const o = overview.data;

  async function logout() {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    onLogout();
  }

  return (
    <div className="page">
      <Header host={o?.host.data ?? null} generatedAt={o?.generatedAt ?? null} loading={overview.loading} onRefresh={overview.refresh} onLogout={logout} />
      {overview.error && <p className="source-error">Impossible de charger le tableau de bord : {overview.error}</p>}
      {actionError && (
        <p className="source-error" role="alert">
          {actionError} <button className="ghost" onClick={() => setActionError(null)}>OK</button>
        </p>
      )}
      {o && (
        <main className="grid">
          <Alerts alerts={o.alerts} />
          <div className="col">
            {services.data && services.data.length > 0 && <Services services={services.data} />}
            <Containers source={o.containers} />
          </div>
          <div className="col">
            {todos.data && <Todos todos={todos.data} onChange={todos.setData} onError={setActionError} />}
            <Storage source={o.host} />
            <Energy source={o.energy} />
            <Climate source={o.climate} />
          </div>
        </main>
      )}
    </div>
  );
}
