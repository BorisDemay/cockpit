// Pose le thème avant le premier affichage (fichier à part : la CSP interdit les scripts en ligne).
(function () {
  var t = null;
  try { t = localStorage.getItem("cockpit-theme"); } catch (e) {}
  if (t !== "light" && t !== "dark") t = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = t;
})();
