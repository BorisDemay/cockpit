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
    name: "Clair",
    structure: "Le Lanceur sans recherche : alertes en tête, chiffres, puis services et todo côte à côte. Tout est visible d'un coup.",
    look: "Fond crème, encre vert foncé, orange, Bricolage Grotesque.",
    Component: load(() => import("./d1-clair/Clair")),
  },
  {
    id: 2,
    name: "Deux colonnes",
    structure: "Le Lanceur à gauche, et une colonne fixe à droite avec les alertes et la todo, toujours visibles.",
    look: "Les couleurs du Lanceur : vert profond, crème, orange.",
    Component: load(() => import("./d2-colonnes/Colonnes")),
  },
  {
    id: 3,
    name: "Grandes tuiles",
    structure: "Une bannière d'état, de gros chiffres et de grandes tuiles de services faciles à toucher, pour une tablette.",
    look: "Gris chaud, orange, Public Sans.",
    Component: load(() => import("./d3-tuiles/Tuiles")),
  },
  {
    id: 4,
    name: "Onglets",
    structure: "Le Lanceur, avec un onglet par sujet sous la recherche : services, alertes, conteneurs, stockage, maison, todo.",
    look: "Bleu nuit, crème, orange.",
    Component: load(() => import("./d4-onglets/Onglets")),
  },
  {
    id: 5,
    name: "Lanceur",
    structure: "La page de démarrage d'origine : une phrase, une recherche, les services et cinq chiffres.",
    look: "Vert profond, crème, orange, Bricolage Grotesque.",
    Component: load(() => import("./d5-lanceur/Lanceur")),
  },
];
