import { useState, type FormEvent } from "react";
import type { Todo } from "../../shared/types";
import { api } from "../api";
import { Card } from "./ui";

interface Props {
  todos: Todo[];
  onChange: (todos: Todo[]) => void;
  onError: (message: string) => void;
}

export function Todos({ todos, onChange, onError }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const open = todos.filter((t) => !t.done);
  const done = todos.filter((t) => t.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));

  // « #nas Changer le câble » → tag « nas »
  async function add(e: FormEvent) {
    e.preventDefault();
    const m = text.trim().match(/^#(\S+)\s+(.+)$/);
    const body = m ? { tag: m[1], text: m[2] } : { text: text.trim() };
    if (!body.text) return;
    setBusy(true);
    try {
      const todo = await api<Todo>("/api/todos", { method: "POST", body });
      onChange([...todos, todo]);
      setText("");
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(t: Todo) {
    const optimistic = todos.map((x) => (x.id === t.id ? { ...x, done: !x.done, doneAt: !x.done ? new Date().toISOString() : undefined } : x));
    onChange(optimistic);
    try {
      const updated = await api<Todo>(`/api/todos/${t.id}`, { method: "PATCH", body: { done: !t.done } });
      onChange(optimistic.map((x) => (x.id === t.id ? updated : x)));
    } catch (err) {
      onChange(todos);
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  async function remove(t: Todo) {
    onChange(todos.filter((x) => x.id !== t.id));
    try {
      await api(`/api/todos/${t.id}`, { method: "DELETE" });
    } catch (err) {
      onChange(todos);
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  const item = (t: Todo) => (
    <li key={t.id} className={`todo ${t.done ? "done" : ""}`}>
      <input type="checkbox" checked={t.done} onChange={() => toggle(t)} aria-label={t.done ? "Marquer comme à faire" : "Marquer comme fait"} />
      <span className="todo-text">
        {t.text}
        {t.tag && <span className="tag">{t.tag}</span>}
      </span>
      <button className="icon" onClick={() => remove(t)} aria-label={`Supprimer « ${t.text} »`} title="Supprimer">
        ✕
      </button>
    </li>
  );

  return (
    <Card title="À faire" aside={<span className="muted small">{open.length} en cours</span>}>
      <form className="todo-form" onSubmit={add}>
        <input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="#nas Ajouter une tâche…" maxLength={330} aria-label="Nouvelle tâche" />
        <button type="submit" disabled={busy || !text.trim()}>Ajouter</button>
      </form>
      {open.length === 0 ? <p className="muted">Rien à faire. Profite.</p> : <ul className="todo-list">{open.map(item)}</ul>}
      {done.length > 0 && (
        <details className="done-list">
          <summary>{done.length} terminée{done.length > 1 ? "s" : ""}</summary>
          <ul className="todo-list">{done.map(item)}</ul>
        </details>
      )}
    </Card>
  );
}
