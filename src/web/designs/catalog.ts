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
    name: "Todo à droite",
    structure: "Alertes en lignes, chiffres, puis une colonne par groupe de services. Conteneurs en tableau dessous.",
    look: "Thème Clair. Todo dans une colonne à droite.",
    Component: load(() => import("./v1/V1")),
  },
  {
    id: 2,
    name: "Todo à gauche",
    structure: "Chiffres en cases à côté des alertes, puis une rangée par groupe de services. Conteneurs par projet dessous.",
    look: "Thème Clair. Todo dans une colonne à gauche.",
    Component: load(() => import("./v2/V2")),
  },
  {
    id: 3,
    name: "Barre d'état",
    structure: "Chiffres en pastilles dans la barre du haut, alertes en cartes, tous les services à plat avec leur description. Conteneurs en liste compacte.",
    look: "Thème Clair. Todo à droite.",
    Component: load(() => import("./v3/V3")),
  },
  {
    id: 4,
    name: "Trois colonnes",
    structure: "L'état à gauche (phrase, alertes, chiffres), les services au centre avec les conteneurs dessous, la todo à droite.",
    look: "Thème Clair. Écran large.",
    Component: load(() => import("./v4/V4")),
  },
  {
    id: 5,
    name: "Icônes",
    structure: "Alertes et chiffres en haut, puis les services en grandes icônes, groupes côte à côte. Conteneurs en tableau dessous.",
    look: "Thème Clair. Todo à gauche.",
    Component: load(() => import("./v5/V5")),
  },
];
