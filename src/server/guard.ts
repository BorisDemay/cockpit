// Contrôles des requêtes qui modifient quelque chose (tout sauf GET et HEAD).
//
// Le cookie de session est en SameSite=Strict, mais un autre service servi sur la même adresse
// (même site, autre port) peut encore envoyer des requêtes au cockpit. On exige donc :
// - un corps JSON, avec le type exact (un formulaire ou un text/plain ne passe pas) ;
// - une requête venue de la page du cockpit elle-même (Sec-Fetch-Site, sinon Origin).

export function mediaType(contentType: string | undefined): string {
  return (contentType ?? "").split(";")[0].trim().toLowerCase();
}

export function sameOrigin(headers: { secFetchSite?: string; origin?: string; host?: string }): boolean {
  if (headers.secFetchSite) return headers.secFetchSite === "same-origin";
  if (!headers.origin) return true; // client hors navigateur (curl…) : pas de cookie volé à exploiter
  try {
    return new URL(headers.origin).host === headers.host;
  } catch {
    return false;
  }
}

// Message d'erreur si la requête doit être refusée, sinon null.
export function rejectMutation(method: string, headers: { contentType?: string; secFetchSite?: string; origin?: string; host?: string }): string | null {
  if (method === "GET" || method === "HEAD") return null;
  if (!sameOrigin(headers)) return "Origine refusée.";
  if (mediaType(headers.contentType) !== "application/json") return "JSON attendu.";
  return null;
}
