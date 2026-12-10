// /design : cinq propositions pour la place de la todo dans le tableau de bord.
// Le reste de la page ne change pas ; seule la todo bouge. À supprimer une fois le choix fait.
import { useEffect, useRef, useState } from "react";
import type { Todo } from "../shared/types";
import { plural, TodoAdd, TodoItem } from "./blocks";
import type { Cockpit } from "./useCockpit";
import "./todo-designs.css";

export const TODO_DESIGNS = [
  { id: 1, name: "Bouton dans la barre", text: "Un bouton « À faire 13 » à côté de la recherche. Un clic déroule la liste sous la barre. Ne prend aucune place sur la page." },
  { id: 2, name: "Tiroir", text: "Un onglet discret sur le bord droit de l'écran. Un clic fait glisser la todo par-dessus la page." },
  { id: 3, name: "À côté des alertes", text: "En haut, avec les alertes : tout ce qui demande une action au même endroit. La liste défile dans sa case, sans jamais dépasser la hauteur des alertes." },
  { id: 4, name: "Section sous les services", text: "Une section pleine largeur entre les services et les conteneurs, la liste en trois colonnes compactes." },
  { id: 5, name: "Bandeau de pastilles", text: "Une ligne sous les alertes : chaque tâche est une pastille qu'on coche d'un clic. Les premières seulement, le reste se déplie." },
];

const openOf = (c: Cockpit) => c.todos.filter((t) => !t.done);

function Count({ n }: { n: number }) {
  return n > 0 ? <span className="count">{n}</span> : null;
}

function List({ c, todos }: { c: Cockpit; todos: Todo[] }) {
  return (
    <ul className="td-list">
      {todos.map((t) => (
        <TodoItem key={t.id} t={t} c={c} />
      ))}
      {todos.length === 0 && <li className="soft">Rien à faire.</li>}
    </ul>
  );
}

// Ferme au clic en dehors et sur Échap.
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

/* 1 · Bouton dans la barre, liste déroulante */
export function TodoMenu({ c }: { c: Cockpit }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const todos = openOf(c);
  return (
    <div className="td1" ref={ref}>
      <button className={`td1-button ${open ? "td1-on" : ""}`} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        À faire <Count n={todos.length} />
      </button>
      {open && (
        <div className="td1-panel">
          <TodoAdd c={c} />
          <List c={c} todos={todos} />
        </div>
      )}
    </div>
  );
}

/* 2 · Tiroir sur le bord droit */
export function TodoDrawer({ c }: { c: Cockpit }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const todos = openOf(c);
  return (
    <>
      <button className="td2-tab" onClick={() => setOpen(true)} aria-expanded={open}>
        <span>À faire</span> <Count n={todos.length} />
      </button>
      {open && <div className="td2-shade" />}
      <div className={`td2-drawer ${open ? "td2-open" : ""}`} ref={ref} aria-hidden={!open}>
        <div className="td2-head">
          <h2>
            À faire <Count n={todos.length} />
          </h2>
          <button onClick={() => setOpen(false)} aria-label="Fermer">
            Fermer
          </button>
        </div>
        <TodoAdd c={c} />
        <List c={c} todos={todos} />
      </div>
    </>
  );
}

/* 3 · Une case à côté des alertes, de la même hauteur */
export function TodoBeside({ c }: { c: Cockpit }) {
  const todos = openOf(c);
  return (
    <aside className="td3">
      <div className="td3-in">
        <h2>
          À faire <Count n={todos.length} />
        </h2>
        <TodoAdd c={c} placeholder="Nouvelle tâche" />
        <List c={c} todos={todos} />
      </div>
    </aside>
  );
}

/* 4 · Section pleine largeur sous les services */
export function TodoSection({ c }: { c: Cockpit }) {
  const todos = openOf(c);
  return (
    <section className="td4">
      <div className="section-head">
        <h2>
          À faire <span className="soft">{todos.length ? plural(todos.length, "tâche", "tâches") : "rien en cours"}</span>
        </h2>
        <TodoAdd c={c} />
      </div>
      <List c={c} todos={todos} />
    </section>
  );
}

/* 5 · Bandeau de pastilles sous les alertes */
export function TodoStrip({ c }: { c: Cockpit }) {
  const [all, setAll] = useState(false);
  const todos = openOf(c);
  const shown = all ? todos : todos.slice(0, 6);
  return (
    <div className="td5">
      <strong className="td5-label">
        À faire <Count n={todos.length} />
      </strong>
      <ul className="td5-chips">
        {shown.map((t) => (
          <li key={t.id}>
            <button className="td5-chip" onClick={() => c.toggleTodo(t)} title={`${t.text} : cliquer pour cocher`}>
              <span className="td5-box" aria-hidden />
              <span className="td5-text">{t.text}</span>
            </button>
          </li>
        ))}
        {todos.length > 6 && (
          <li>
            <button className="td5-more" onClick={() => setAll((v) => !v)}>
              {all ? "Moins" : `+ ${todos.length - 6}`}
            </button>
          </li>
        )}
      </ul>
      <div className="td5-add">
        <TodoAdd c={c} placeholder="Ajouter…" />
      </div>
    </div>
  );
}

/* Navigation entre les propositions */
export function DesignNav({ current }: { current: number }) {
  return (
    <nav className="dz-nav" aria-label="Propositions pour la todo">
      <a href="/design">todo</a>
      {TODO_DESIGNS.map((d) => (
        <a key={d.id} href={`/design/${d.id}`} aria-current={d.id === current ? "page" : undefined} title={d.name}>
          {d.id}
        </a>
      ))}
      <a href="/">actuelle</a>
    </nav>
  );
}

export function DesignIndex() {
  useEffect(() => {
    document.title = "todo · propositions · cockpit";
  }, []);
  return (
    <main className="dz-index">
      <h1>Où mettre la todo ?</h1>
      <p className="soft">Cinq propositions. Le reste du tableau de bord est identique ; sans la colonne de droite, les services prennent toute la largeur.</p>
      <ol>
        {TODO_DESIGNS.map((d) => (
          <li key={d.id}>
            <a href={`/design/${d.id}`}>
              <span className="dz-n">{d.id}</span>
              <span>
                <strong>{d.name}</strong>
                <span className="soft">{d.text}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
      <p>
        <a className="dz-back" href="/">
          ← Version actuelle
        </a>
      </p>
    </main>
  );
}
