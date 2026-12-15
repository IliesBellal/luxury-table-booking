// Traduction du parcours de réservation (docs/reservation-widget.md §8 de
// l'API). La langue est celle de l'adresse (?lang=, transmis par le widget
// depuis data-lang), lue une fois au chargement ; une langue non prise en
// charge retombe sur le français. Une clé absente d'un autre catalogue
// retombe sur le texte français.

import { embedContext } from "@/lib/embed";
import { fr } from "./fr";
import { INTL_LOCALES, resolveLocale, type Locale } from "./locales";

export type MessageKey = keyof typeof fr;
/** Catalogue d'une autre langue : exactement les clés du français. */
export type Messages = Record<MessageKey, string>;
/** Clé d'un texte au pluriel, sans son suffixe (_one, _other). */
export type PluralKey = MessageKey extends infer K ? (K extends `${infer B}_one` ? B : never) : never;
export type Params = Record<string, string | number>;

const catalogs: Record<Locale, Messages> = { fr };

let current: Locale | null = null;

/** Langue du parcours. */
export function currentLocale(): Locale {
  if (!current) current = resolveLocale(embedContext().lang);
  return current;
}

/** Même valeur, pour les composants. */
export function useLocale(): Locale {
  return currentLocale();
}

/** Tests : impose une langue (null = relire l'adresse). */
export function setLocaleForTests(locale: Locale | null) {
  current = locale;
}

/** Étiquette BCP 47 pour Intl (dates, montants). */
export function intlLocale(): string {
  return INTL_LOCALES[currentLocale()];
}

function raw(key: string): string | undefined {
  const own = (catalogs[currentLocale()] as Record<string, string>)[key];
  return own ?? (fr as Record<string, string>)[key];
}

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  );
}

/** Texte d'une clé, valeurs {nom} remplacées. */
export function t(key: MessageKey, params?: Params): string {
  return fill(raw(key) ?? key, params);
}

/** La clé existe-t-elle ? (codes d'erreur venus de l'API) */
export function hasMessage(key: string): key is MessageKey {
  return raw(key) !== undefined;
}

let rules: { locale: string; rules: Intl.PluralRules } | null = null;

function pluralCategory(count: number): string {
  const locale = intlLocale();
  if (!rules || rules.locale !== locale) rules = { locale, rules: new Intl.PluralRules(locale) };
  return rules.rules.select(count);
}

/** Clé à employer pour ce nombre : clé_one, clé_other… selon la langue. */
export function pluralKey(key: PluralKey, count: number): MessageKey {
  const exact = `${key}_${pluralCategory(count)}`;
  return (hasMessage(exact) ? exact : `${key}_other`) as MessageKey;
}

/** Texte au pluriel ; {count} = le nombre. */
export function tp(key: PluralKey, count: number, params?: Params): string {
  return t(pluralKey(key, count), { count, ...params });
}

/** « 4 personnes » */
export function people(count: number): string {
  return tp("common.people", count);
}

/** Date dans la langue du parcours (heure locale de l'appareil). */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(intlLocale(), options).format(date);
}

/** Montant en centimes → « 20,00 € » */
export function formatEuros(cents: number): string {
  return new Intl.NumberFormat(intlLocale(), { style: "currency", currency: "EUR" }).format(cents / 100);
}
