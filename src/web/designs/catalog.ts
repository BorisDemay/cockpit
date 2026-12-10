import { lazy, type ComponentType } from "react";
import type { Cockpit } from "./useCockpit";

export interface DesignEntry {
  id: number;
  name: string;
  structure: string;
  look: string;
  Component: ComponentType<{ cockpit: Cockpit }>;
}

const load = (f: () => Promise<{ default: ComponentType<{ cockpit: Cockpit }> }>) => lazy(f);

export const DESIGNS: DesignEntry[] = [
  {
    id: 1,
    name: "Le Relevé",
    structure: "Une une de journal : le titre dit ce qui compte, les rubriques suivent par ordre d'importance.",
    look: "Papier crème, encre noire, serif Newsreader, colonnes et filets.",
    Component: load(() => import("./d1-releve/Releve")),
  },
  {
    id: 2,
    name: "Console",
    structure: "Un écran à onglets piloté au clavier (1–5, j/k, /), comme un outil de terminal.",
    look: "Monospace JetBrains Mono, fond quasi noir, ambre, jauges en caractères.",
    Component: load(() => import("./d2-console/Console")),
  },
  {
    id: 3,
    name: "Tableau",
    structure: "Une seule feuille sans cartes : quatre chiffres géants, puis des sections numérotées sur une grille stricte.",
    look: "Style suisse : blanc, noir, un seul rouge, Archivo.",
    Component: load(() => import("./d3-tableau/Tableau")),
  },
  {
    id: 4,
    name: "Chronologie",
    structure: "Tout est rangé dans le temps : l'état présent à gauche, les 30 derniers jours à droite, jour par jour.",
    look: "Sombre et chaud, ocre, IBM Plex Sans Condensed et Plex Mono.",
    Component: load(() => import("./d4-chronologie/Chronologie")),
  },
  {
    id: 5,
    name: "Lanceur",
    structure: "Une page de démarrage : une barre de recherche qui trouve services, conteneurs, tâches et alertes.",
    look: "Vert profond, crème, orange, Bricolage Grotesque en grand.",
    Component: load(() => import("./d5-lanceur/Lanceur")),
  },
];
