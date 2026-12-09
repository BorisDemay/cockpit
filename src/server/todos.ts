import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Todo } from "../shared/types.js";
import { JsonStore } from "./store.js";

export function createTodoStore(stateDir: string, seedFile: string): JsonStore<Todo[]> {
  return JsonStore.in<Todo[]>(stateDir, "todos.json", async () => {
    try {
      const seed = JSON.parse(await readFile(seedFile, "utf8")) as { text: string; tag?: string }[];
      const now = new Date().toISOString();
      return seed.map((s) => ({ id: randomUUID(), text: s.text, tag: s.tag, done: false, createdAt: now }));
    } catch {
      return [];
    }
  });
}

export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  return text && text.length <= max ? text : null;
}
