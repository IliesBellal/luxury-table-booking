// Empreinte bancaire des réservations en ligne (API : docs/reservation-empreinte.md
// du dépôt ib-welloresto-api). Textes regroupés ici pour une future traduction :
// une autre langue = un autre objet de textes.

import type { GuaranteeConfig, GuaranteeState } from "@/lib/api";

const fr = {
  leadNoShow: "En cas d'absence",
  leadLate: (hours: number) =>
    `En cas d'absence ou d'annulation moins de ${hours} h avant votre réservation`,
  amountOne: (perPerson: string) => `des frais de ${perPerson}`,
  amountMany: (perPerson: string, total: string, partySize: number) =>
    `des frais de ${perPerson} par personne (${total} pour ${partySize} personnes)`,
  tail: "pourront être prélevés sur cette carte, au plus tard 7 jours après la date de la réservation.",
  autoCharge: (days: number) =>
    ` Sans geste du restaurant, ils le seront automatiquement ${days} jours après cette date, après un e-mail pour vous prévenir.`,
  today: " Aucun montant n'est prélevé aujourd'hui.",
  lateCancel: (fee: string) => `Annulation tardive : ${fee} pourront être prélevés. Annuler quand même ?`,
  lateCancelAuto: (fee: string, days: number) =>
    `Annulation tardive : ${fee} seront prélevés automatiquement ${days} jours après la date de la réservation, après un e-mail pour vous prévenir. Annuler quand même ?`,
};

/** Délai du prélèvement automatique si l'API ne l'a pas donné. */
const AUTO_CHARGE_DELAY_DAYS = 5;

/** Texte de secours si l'API n'a pas renvoyé la politique. */
export const GUARANTEE_POLICY_FALLBACK =
  "En cas d'absence, des frais pourront être prélevés sur cette carte. Aucun montant n'est prélevé aujourd'hui.";

/** Montant en centimes → « 20,00 € » */
export function formatEuros(cents: number): string {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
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
  const lead = config.free_cancellation_hours > 0 ? fr.leadLate(config.free_cancellation_hours) : fr.leadNoShow;
  const perPerson = formatEuros(config.amount_per_person_cents);
  const amount =
    partySize > 1
      ? fr.amountMany(perPerson, formatEuros(config.amount_per_person_cents * partySize), partySize)
      : fr.amountOne(perPerson);
  const auto = config.auto_charge ? fr.autoCharge(config.auto_charge_delay_days || AUTO_CHARGE_DELAY_DAYS) : "";
  return `${lead}, ${amount} ${fr.tail}${auto}${fr.today}`;
}

/**
 * Question avant une annulation tardive : les frais pourront être prélevés
 * par le restaurant, ou le seront automatiquement si les conditions
 * acceptées l'annonçaient.
 */
export function lateCancelQuestion(feeCents: number, autoCharge: boolean, delayDays?: number): string {
  const fee = formatEuros(feeCents);
  return autoCharge ? fr.lateCancelAuto(fee, delayDays || AUTO_CHARGE_DELAY_DAYS) : fr.lateCancel(fee);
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
  return ["Carte", name, last4 ? `•••• ${last4}` : ""].filter(Boolean).join(" ");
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
