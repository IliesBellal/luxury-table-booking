// Empreinte bancaire des réservations en ligne (API : docs/reservation-empreinte.md
// du dépôt ib-welloresto-api). Textes dans le catalogue (src/i18n, policy.*).

import { formatEuros, t } from "@/i18n";
import type { GuaranteeConfig, GuaranteeState } from "@/lib/api";

export { formatEuros };

/** Délai du prélèvement automatique si l'API ne l'a pas donné. */
const AUTO_CHARGE_DELAY_DAYS = 5;

/** Texte de secours si l'API n'a pas renvoyé la politique. */
export function guaranteePolicyFallback(): string {
  return t("policy.fallback");
}

/** L'empreinte s'applique-t-elle à ce nombre de convives ? (l'API a le dernier mot) */
export function guaranteeApplies(config: GuaranteeConfig | undefined, partySize: number): boolean {
  return !!config?.enabled && config.amount_per_person_cents > 0 && partySize >= Math.max(1, config.min_party_size);
}

/**
 * Aperçu du texte de la politique, construit comme l'API (PolicyText) ; le
 * texte renvoyé par l'API le remplace dès qu'il est connu.
 */
export function guaranteePolicyText(config: GuaranteeConfig, partySize: number): string {
  const lead =
    config.free_cancellation_hours > 0
      ? t("policy.leadLate", { hours: config.free_cancellation_hours })
      : t("policy.leadNoShow");
  const perPerson = formatEuros(config.amount_per_person_cents);
  const amount =
    partySize > 1
      ? t("policy.amountMany", {
          perPerson,
          total: formatEuros(config.amount_per_person_cents * partySize),
          count: partySize,
        })
      : t("policy.amountOne", { perPerson });
  const sentences = [`${lead}, ${amount} ${t("policy.tail")}`];
  if (config.auto_charge) {
    sentences.push(t("policy.autoCharge", { days: config.auto_charge_delay_days || AUTO_CHARGE_DELAY_DAYS }));
  }
  sentences.push(t("policy.today"));
  return sentences.join(" ");
}

/**
 * Question avant une annulation tardive : les frais pourront être prélevés
 * par le restaurant, ou le seront automatiquement si les conditions
 * acceptées l'annonçaient.
 */
export function lateCancelQuestion(feeCents: number, autoCharge: boolean, delayDays?: number): string {
  const fee = formatEuros(feeCents);
  return autoCharge
    ? t("policy.lateCancelAuto", { fee, days: delayDays || AUTO_CHARGE_DELAY_DAYS })
    : t("policy.lateCancel", { fee });
}

const CARD_BRANDS: Record<string, string> = {
  visa: "Visa",
  mastercard: "Mastercard",
  amex: "American Express",
  cartes_bancaires: "CB",
  discover: "Discover",
  diners: "Diners Club",
  jcb: "JCB",
  unionpay: "UnionPay",
};

/** « Carte Visa •••• 4242 » */
export function cardLabel(brand?: string, last4?: string): string {
  const name = brand ? CARD_BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1) : "";
  return [t("guarantee.card"), name, last4 ? `•••• ${last4}` : ""].filter(Boolean).join(" ");
}

/**
 * Issue de l'enregistrement de la carte vue par la page qui attend :
 * « waiting » tant que l'API n'a pas reçu la carte, « done » quand la
 * réservation suit son cours (carte enregistrée, ou empreinte abandonnée par
 * le restaurant), « expired » si la réservation a été annulée entre-temps.
 */
export function guaranteeOutcome(state: GuaranteeState): "waiting" | "done" | "expired" {
  if (
    state.booking_status === "cancelled" ||
    state.guarantee_status === "released" ||
    state.guarantee_status === "expired"
  ) {
    return "expired";
  }
  if (state.booking_status === "awaiting_guarantee" || state.guarantee_status === "awaiting") return "waiting";
  return "done";
}
