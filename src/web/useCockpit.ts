import { useCallback, useState } from "react";
import type { Overview, ServiceWithStatus, Todo } from "../shared/types";
import { api } from "./api";
import { usePoll } from "./usePoll";

// Les données du tableau de bord (rechargées en continu) et les actions sur la todo.
export function useCockpit(onUnauthorized: () => void) {
  const overview = usePoll<Overview>("/api/overview", 30_000, onUnauthorized);
  const services = usePoll<ServiceWithStatus[]>("/api/services", 60_000, onUnauthorized);
  const todos = usePoll<Todo[]>("/api/todos", 120_000, onUnauthorized);
  const [actionError, setActionError] = useState<string | null>(null);
  const list = todos.data;
  const setList = todos.setData;

  const toggleTodo = useCallback(
    async (t: Todo) => {
      if (!list) return;
      const optimistic = list.map((x) => (x.id === t.id ? { ...x, done: !x.done, doneAt: !x.done ? new Date().toISOString() : undefined } : x));
      setList(optimistic);
      try {
        const updated = await api<Todo>(`/api/todos/${t.id}`, { method: "PATCH", body: { done: !t.done } });
        setList(optimistic.map((x) => (x.id === t.id ? updated : x)));
      } catch (err) {
        setList(list);
        setActionError(err instanceof Error ? err.message : String(err));
      }
    },
    [list, setList],
  );

  const editTodo = useCallback(
    async (t: Todo, text: string) => {
      if (!list) return;
      const optimistic = list.map((x) => (x.id === t.id ? { ...x, text } : x));
      setList(optimistic);
      try {
        const updated = await api<Todo>(`/api/todos/${t.id}`, { method: "PATCH", body: { text } });
        setList(optimistic.map((x) => (x.id === t.id ? updated : x)));
      } catch (err) {
        setList(list);
        setActionError(err instanceof Error ? err.message : String(err));
      }
    },
    [list, setList],
  );

  // « #nas Changer le câble » → tag « nas »
  const addTodo = useCallback(
    async (raw: string) => {
      const m = raw.trim().match(/^#(\S+)\s+(.+)$/);
      const body = m ? { tag: m[1], text: m[2] } : { text: raw.trim() };
      if (!body.text || !list) return false;
      try {
        const todo = await api<Todo>("/api/todos", { method: "POST", body });
        setList([...list, todo]);
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : String(err));
        return false;
      }
    },
    [list, setList],
  );

  return {
    overview: overview.data,
    services: services.data ?? [],
    todos: list ?? [],
    error: overview.error,
    loading: overview.loading,
    refresh: overview.refresh,
    actionError,
    clearActionError: () => setActionError(null),
    toggleTodo,
    editTodo,
    addTodo,
  };
}

export type Cockpit = ReturnType<typeof useCockpit>;
