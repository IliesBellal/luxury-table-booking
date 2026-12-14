// Adresse de l'API WelloResto (sans barre finale), commune au parcours, à la
// mesure d'audience et au script du widget. Variable de construction
// VITE_API_BASE_URL (Render) ; à défaut, l'API de staging.

const DEFAULT_API_BASE_URL = "https://welloresto-api-staging.onrender.com";

export const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || DEFAULT_API_BASE_URL
)
  .trim()
  .replace(/\/+$/, "");
