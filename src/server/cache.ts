import type { SourceResult } from "../shared/types.js";

// Met en cache le résultat d'une source pendant `ttlMs`, et garde la dernière
// valeur connue si la source tombe (l'erreur est remontée à côté).
export function cached<T>(ttlMs: number, load: () => Promise<T>): () => Promise<SourceResult<T>> {
  let last: SourceResult<T> = { data: null, error: null, fetchedAt: null };
  let at = 0;
  let inflight: Promise<SourceResult<T>> | null = null;

  return () => {
    if (Date.now() - at < ttlMs) return Promise.resolve(last);
    inflight ??= load()
      .then((data) => (last = { data, error: null, fetchedAt: new Date().toISOString() }))
      .catch((err: unknown) => (last = { ...last, error: err instanceof Error ? err.message : String(err) }))
      .finally(() => {
        at = Date.now();
        inflight = null;
      });
    return inflight;
  };
}

export async function getJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return (await res.json()) as T;
}
