// Langues du site de réservation et du widget (docs/reservation-widget.md §8
// de l'API). Ajouter une langue : un catalogue xx.ts (même forme que fr.ts),
// les textes du widget dans widget.ts, puis la langue ici.

export const SUPPORTED_LOCALES = ["fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fr";

/** Langue demandée (`?lang=`, `data-lang`) ramenée à une langue prise en charge. */
export function resolveLocale(requested?: string | null): Locale {
  const code = (requested ?? "").trim().toLowerCase().slice(0, 2);
  return (SUPPORTED_LOCALES as readonly string[]).includes(code) ? (code as Locale) : DEFAULT_LOCALE;
}

/** Étiquette BCP 47 pour Intl (dates, montants). */
export const INTL_LOCALES: Record<Locale, string> = {
  fr: "fr-FR",
};
