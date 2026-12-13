import { describe, expect, it } from "vitest";
import { cardLabel, guaranteeApplies, guaranteeOutcome, guaranteePolicyText, lateCancelQuestion } from "@/lib/guarantee";

const config = { enabled: true, amount_per_person_cents: 2000, min_party_size: 2, free_cancellation_hours: 24 };

// Les espaces insécables diffèrent entre Intl (U+202F) et l'API (U+00A0).
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("guaranteePolicyText", () => {
  it("reprend le texte de l'API (PolicyText) pour plusieurs personnes", () => {
    expect(plain(guaranteePolicyText(config, 4))).toBe(
      "En cas d'absence ou d'annulation moins de 24 h avant votre réservation, des frais de 20,00 € par personne (80,00 € pour 4 personnes) pourront être prélevés sur cette carte, au plus tard 7 jours après la date de la réservation. Aucun montant n'est prélevé aujourd'hui."
    );
  });

  it("sans délai d'annulation gratuite et pour une personne", () => {
    expect(plain(guaranteePolicyText({ ...config, free_cancellation_hours: 0 }, 1))).toBe(
      "En cas d'absence, des frais de 20,00 € pourront être prélevés sur cette carte, au plus tard 7 jours après la date de la réservation. Aucun montant n'est prélevé aujourd'hui."
    );
  });
});

describe("prélèvement automatique", () => {
  it("annoncé dans le texte (PolicyText avec autoCharge)", () => {
    expect(plain(guaranteePolicyText({ ...config, auto_charge: true, auto_charge_delay_days: 5 }, 1))).toBe(
      "En cas d'absence ou d'annulation moins de 24 h avant votre réservation, des frais de 20,00 € pourront être prélevés sur cette carte, au plus tard 7 jours après la date de la réservation. Sans geste du restaurant, ils le seront automatiquement 5 jours après cette date, après un e-mail pour vous prévenir. Aucun montant n'est prélevé aujourd'hui."
    );
  });

  it("annulation tardive : question selon les conditions acceptées", () => {
    expect(plain(lateCancelQuestion(4000, false))).toBe(
      "Annulation tardive : 40,00 € pourront être prélevés. Annuler quand même ?"
    );
    expect(plain(lateCancelQuestion(4000, true, 5))).toBe(
      "Annulation tardive : 40,00 € seront prélevés automatiquement 5 jours après la date de la réservation, après un e-mail pour vous prévenir. Annuler quand même ?"
    );
    expect(plain(lateCancelQuestion(4000, true))).toContain("automatiquement 5 jours");
  });
});

describe("guaranteeApplies", () => {
  it("dépend du nombre minimum de convives", () => {
    expect(guaranteeApplies(config, 1)).toBe(false);
    expect(guaranteeApplies(config, 2)).toBe(true);
    expect(guaranteeApplies(undefined, 8)).toBe(false);
    expect(guaranteeApplies({ ...config, enabled: false }, 8)).toBe(false);
  });
});

describe("guaranteeOutcome", () => {
  it("attend tant que la carte n'est pas reçue", () => {
    expect(guaranteeOutcome({ booking_status: "awaiting_guarantee", guarantee_status: "awaiting" })).toBe("waiting");
    expect(guaranteeOutcome({ booking_status: "awaiting_guarantee", guarantee_status: "active" })).toBe("waiting");
  });

  it("conclut quand la réservation suit son cours", () => {
    expect(guaranteeOutcome({ booking_status: "confirmed", guarantee_status: "active" })).toBe("done");
    expect(guaranteeOutcome({ booking_status: "pending", guarantee_status: "active" })).toBe("done");
    // Stripe indisponible : réservation confirmée sans empreinte.
    expect(guaranteeOutcome({ booking_status: "confirmed", guarantee_status: "unavailable" })).toBe("done");
  });

  it("signale une réservation abandonnée", () => {
    expect(guaranteeOutcome({ booking_status: "cancelled", guarantee_status: "released" })).toBe("expired");
  });
});

describe("cardLabel", () => {
  it("nomme la carte", () => {
    expect(cardLabel("visa", "4242")).toBe("Carte Visa •••• 4242");
    expect(cardLabel("cartes_bancaires", "0005")).toBe("Carte CB •••• 0005");
    expect(cardLabel(undefined, undefined)).toBe("Carte");
  });
});
