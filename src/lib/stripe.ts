import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { currentLocale } from "@/i18n";

// Stripe.js pour l'enregistrement de la carte (empreinte bancaire). Clé publique
// de la plateforme WelloResto (de test sur staging) ; la session Stripe est
// ouverte sur le compte du restaurant, d'où stripeAccount.
// @stripe/stripe-js est gardé en v8 (Stripe.js « clover ») : même version
// d'API que les sessions créées par l'API (stripe-go v84, 2025-12-15.clover).
const PUBLISHABLE_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY as string | undefined;

const instances = new Map<string, Promise<Stripe | null>>();

export function stripeConfigured(): boolean {
  return !!PUBLISHABLE_KEY;
}

/** Instance Stripe.js pour un compte connecté (une seule par compte). null : indisponible. */
export function getStripe(accountId: string): Promise<Stripe | null> {
  if (!PUBLISHABLE_KEY) {
    console.error("VITE_STRIPE_PUBLISHABLE_KEY missing: card form unavailable.");
    return Promise.resolve(null);
  }
  let instance = instances.get(accountId);
  if (!instance) {
    instance = loadStripe(PUBLISHABLE_KEY, { stripeAccount: accountId, locale: currentLocale() }).catch((err) => {
      // Script bloqué ou réseau coupé : on pourra réessayer.
      console.error("Stripe.js non chargé", err);
      instances.delete(accountId);
      return null;
    });
    instances.set(accountId, instance);
  }
  return instance;
}
