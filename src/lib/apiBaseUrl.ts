// Adresse de l'API d'après VITE_API_BASE_URL, sans barre finale. À part de
// apiBase.ts : vite.config.ts s'en sert aussi, hors du navigateur.

const DEFAULT_API_BASE_URL = "https://welloresto-api-staging.onrender.com";

export function resolveApiBase(value: string | undefined): string {
  return (value || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, "");
}
