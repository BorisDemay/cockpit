export function bytes(n: number): string {
  const units = ["o", "Ko", "Mo", "Go", "To"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toLocaleString("fr-FR", { maximumFractionDigits: n < 10 ? 1 : 0 })} ${units[i]}`;
}

export function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} j ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

// Durée courte à la seconde : « 42 s », « 5 min 07 s », puis comme duration().
export function chrono(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
  return duration(seconds);
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "jamais";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "à l'instant";
  const days = s / 86400;
  if (days >= 365) return `il y a ${Math.floor(days / 365)} an${days >= 730 ? "s" : ""}`;
  if (days >= 60) return `il y a ${Math.floor(days / 30)} mois`;
  if (days >= 2) return `il y a ${Math.floor(days)} j`;
  return `il y a ${duration(s)}`;
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export const nf = (n: number, digits = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
export const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
