import { useCallback, useEffect, useRef, useState } from "react";
import { api, Unauthorized } from "./api";

// Recharge une ressource à intervalle régulier, en pause quand l'onglet est caché.
export function usePoll<T>(path: string, intervalMs: number, onUnauthorized: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const cb = useRef(onUnauthorized);
  cb.current = onUnauthorized;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError(null);
    } catch (err) {
      if (err instanceof Unauthorized) cb.current();
      else setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, intervalMs]);

  return { data, error, loading, refresh, setData };
}
