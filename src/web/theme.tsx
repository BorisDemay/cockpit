// Thème clair ou sombre. Le choix est gardé dans le navigateur ; sans choix, on suit le système.
// public/theme.js pose data-theme avant le premier affichage, pour éviter un flash clair.
import { useState } from "react";

type Theme = "light" | "dark";
const KEY = "cockpit-theme";

const current = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(current);
  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* stockage indisponible : le choix vaut pour cette page seulement */
    }
    setTheme(next);
  }
  const label = theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre";
  return (
    <button className="icon-button" onClick={toggle} aria-label={label} title={label}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {theme === "dark" ? (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        ) : (
          <path d="M20.5 14.1A8.5 8.5 0 1 1 9.9 3.5a6.6 6.6 0 0 0 10.6 10.6z" />
        )}
      </svg>
    </button>
  );
}
