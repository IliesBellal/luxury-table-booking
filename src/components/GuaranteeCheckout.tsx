import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { Button } from "@/components/ui/button";
import { getStripe } from "@/lib/stripe";

interface GuaranteeCheckoutProps {
  /** Session Stripe d'enregistrement de la carte (création ou « Réessayer ») */
  clientSecret: string;
  stripeAccountId: string;
  /** Carte enregistrée chez Stripe : la page attend la confirmation de l'API. */
  onComplete: () => void;
  /** Le formulaire n'a pas pu s'afficher : nouvelle session. */
  onRetry: () => void;
  retrying?: boolean;
}

// Stripe n'accepte qu'un formulaire intégré à la fois : chaque ouverture attend
// que la précédente soit terminée (et détruite si elle n'est plus affichée).
let previous: Promise<unknown> = Promise.resolve();

/** Formulaire Stripe intégré (Embedded Checkout) d'enregistrement de la carte. */
export function GuaranteeCheckout({
  clientSecret,
  stripeAccountId,
  onComplete,
  onRetry,
  retrying,
}: GuaranteeCheckoutProps) {
  const container = useRef<HTMLDivElement>(null);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let cancelled = false;
    let checkout: StripeEmbeddedCheckout | null = null;
    setState("loading");

    const open = async () => {
      const stripe = await getStripe(stripeAccountId);
      if (cancelled) return;
      if (!stripe) {
        setState("failed");
        return;
      }
      try {
        checkout = await stripe.initEmbeddedCheckout({
          fetchClientSecret: () => Promise.resolve(clientSecret),
          onComplete: () => completeRef.current(),
        });
      } catch (err) {
        console.error("Formulaire Stripe non ouvert", err);
        if (!cancelled) setState("failed");
        return;
      }
      if (cancelled || !container.current) {
        checkout.destroy();
        checkout = null;
        return;
      }
      checkout.mount(container.current);
      setState("ready");
    };

    previous = previous.then(open, open);
    return () => {
      cancelled = true;
      checkout?.destroy();
      checkout = null;
    };
  }, [clientSecret, stripeAccountId]);

  return (
    <div className="space-y-3">
      {state === "loading" && (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Chargement du paiement sécurisé…
        </div>
      )}
      {state === "failed" && (
        <div className="space-y-3 py-6 text-center">
          <p className="text-sm text-muted-foreground">
            Le paiement sécurisé n'a pas pu s'afficher. Vérifiez votre connexion puis réessayez.
          </p>
          <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
            {retrying && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Réessayer
          </Button>
        </div>
      )}
      {/* Toujours affiché : Stripe mesure le conteneur au montage. */}
      <div ref={container} data-testid="guarantee-checkout" />
    </div>
  );
}
