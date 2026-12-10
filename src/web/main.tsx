import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";

// /designs et /designs/N : maquettes d'interface, chargées à part pour ne pas embarquer
// les styles du tableau de bord (ni l'inverse).
const isDesigns = /^\/designs(\/|$)/.test(location.pathname);
const Root = isDesigns
  ? lazy(() => import("./designs/DesignsRoot").then((m) => ({ default: m.DesignsRoot })))
  : lazy(() => import("./App").then((m) => ({ default: m.App })));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <Root />
    </Suspense>
  </StrictMode>,
);
