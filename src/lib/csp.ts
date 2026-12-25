// Politique de sécurité du site (Content-Security-Policy), posée dans
// index.html à la construction : seuls nos scripts et ceux de Stripe
// s'exécutent, seuls les cadres de Stripe s'affichent. Une page modifiée par un
// tiers ne peut ni charger son script, ni afficher un faux formulaire de carte.
// Tout nouveau service externe (police, mesure, carte…) doit être ajouté ici.
// Origines Stripe : https://docs.stripe.com/security/guide#content-security-policy

/** `apiBase` : adresse de l'API, seule destination de nos appels. */
export function contentSecurityPolicy(apiBase: string): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "https://js.stripe.com", "https://*.js.stripe.com", "https://checkout.stripe.com"],
    // Couleurs du restaurant et animations passent par des attributs style
    "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    "font-src": ["'self'", "https://fonts.gstatic.com"],
    // Logo du restaurant : son adresse n'est pas toujours chez nous
    "img-src": ["'self'", "data:", "https:"],
    "connect-src": [
      "'self'",
      new URL(apiBase).origin,
      "https://api.stripe.com",
      "https://checkout.stripe.com",
      "https://link.com",
      "https://*.link.com",
    ],
    "frame-src": [
      "https://js.stripe.com",
      "https://*.js.stripe.com",
      "https://hooks.stripe.com",
      "https://checkout.stripe.com",
      "https://link.com",
      "https://*.link.com",
    ],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}

const CHARSET = '<meta charset="UTF-8" />';

/** Pose la politique en tête de page, avant toute ressource. */
export function withPolicy(html: string, apiBase: string): string {
  if (!html.includes(CHARSET)) throw new Error("index.html: charset tag not found, security policy not applied");
  return html.replace(
    CHARSET,
    `${CHARSET}\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(apiBase)}" />`
  );
}
