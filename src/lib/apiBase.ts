// Adresse de l'API WelloResto (sans barre finale), commune au parcours, à la
// mesure d'audience et au script du widget. Variable de construction
// VITE_API_BASE_URL (Render) ; à défaut, l'API de staging.

import { resolveApiBase } from "./apiBaseUrl";

export const API_BASE_URL = resolveApiBase(import.meta.env.VITE_API_BASE_URL as string | undefined);
