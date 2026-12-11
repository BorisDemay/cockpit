import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Petit stockage JSON sur disque, avec écriture atomique (fichier temporaire + rename).
export class JsonStore<T> {
  private value: T | null = null;
  private loading: Promise<T> | null = null;
  private queue: Promise<void> = Promise.resolve();

  constructor(private file: string, private initial: () => Promise<T> | T) {}

  static in<T>(dir: string, name: string, initial: () => Promise<T> | T): JsonStore<T> {
    return new JsonStore(join(dir, name), initial);
  }

  async get(): Promise<T> {
    if (this.value !== null) return this.value;
    // Un seul chargement à la fois : des requêtes simultanées au premier démarrage
    // créeraient sinon le fichier en parallèle.
    this.loading ??= this.load().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private async load(): Promise<T> {
    let value: T;
    try {
      value = JSON.parse(await readFile(this.file, "utf8")) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      value = await this.initial();
      await this.persist(value);
    }
    this.value = value;
    return value;
  }

  async update(fn: (current: T) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const current = await this.get();
      const next = fn(current);
      if (next === current) return;
      // Écrit d'abord : si le disque refuse, la mémoire garde l'état réellement enregistré.
      await this.persist(next);
      this.value = next;
    });
    this.queue = run.catch(() => {});
    await run;
    return this.value as T;
  }

  private async persist(value: T): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
    await writeFile(tmp, JSON.stringify(value, null, 2));
    await rename(tmp, this.file);
  }
}
