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

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

export async function getJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  // Une source du réseau local en panne (ou hostile) ne doit pas remplir la mémoire du cockpit.
  if (Number(res.headers.get("content-length") ?? 0) > MAX_SOURCE_BYTES) throw new Error(`${url} → réponse trop grande`);
  const text = await res.text();
  if (text.length > MAX_SOURCE_BYTES) throw new Error(`${url} → réponse trop grande`);
  return JSON.parse(text) as T;
}
