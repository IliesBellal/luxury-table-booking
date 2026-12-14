import { useCallback, useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CalendarClock, CreditCard, Loader2, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuaranteeCheckout } from "@/components/GuaranteeCheckout";
import { toast } from "@/hooks/use-toast";
import {
  ApiError,
  formatBookingDate,
  getGuaranteePaymentUrl,
  getGuaranteeStatus,
  retryGuarantee,
  type GuaranteeView,
  type PaymentDue,
} from "@/lib/api";
import { openOutside } from "@/lib/embed";
import { cardLabel, formatEuros, guaranteeOutcome } from "@/lib/guarantee";

/** Session d'enregistrement de la carte à afficher */
export interface CheckoutSession {
  clientSecret: string;
  stripeAccountId: string;
}

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 60000;

type Phase = "start" | "checkout" | "validating" | "slow" | "expired";

interface GuaranteePendingProps {
  slug: string;
  bookingNumber: string;
  guarantee?: GuaranteeView;
  /** Session ouverte à la création de la réservation */
  initialCheckout?: CheckoutSession | null;
  /** Retour de Stripe après une redirection (?guarantee=return) */
  returning?: boolean;
  /** La réservation a changé (carte enregistrée, annulée) : à relire. */
  onChanged: () => void;
}

/**
 * Réservation qui attend la carte bancaire : formulaire Stripe intégré, puis
 * attente de la confirmation (toutes les 2 s pendant 60 s au plus).
 */
export function GuaranteePending({
  slug,
  bookingNumber,
  guarantee,
  initialCheckout,
  returning,
  onChanged,
}: GuaranteePendingProps) {
  const [checkout, setCheckout] = useState<CheckoutSession | null>(initialCheckout ?? null);
  const [phase, setPhase] = useState<Phase>(
    returning ? "validating" : initialCheckout ? "checkout" : "start"
  );

  const retry = useMutation({
    mutationFn: () => retryGuarantee(slug, bookingNumber),
    onSuccess: (view) => {
      if (view.client_secret && view.stripe_account_id) {
        setCheckout({ clientSecret: view.client_secret, stripeAccountId: view.stripe_account_id });
        setPhase("checkout");
      }
    },
    onError: (e: ApiError) => {
      if (e.code === "guarantee_not_awaiting" || e.code === "guarantee_not_found") {
        // Carte déjà enregistrée (ou plus demandée) : la page se met à jour.
        onChanged();
        return;
      }
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    },
  });

  // Attente de la confirmation de l'API après l'enregistrement de la carte.
  useEffect(() => {
    if (phase !== "validating") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + POLL_TIMEOUT_MS;

    const tick = async () => {
      try {
        const state = await getGuaranteeStatus(slug, bookingNumber);
        if (stopped) return;
        const outcome = guaranteeOutcome(state);
        if (outcome === "done") {
          setCheckout(null);
          onChanged();
          return;
        }
        if (outcome === "expired") {
          setCheckout(null);
          setPhase("expired");
          onChanged();
          return;
        }
      } catch {
        // Réseau ou API momentanément indisponible : on réessaie jusqu'au délai.
        if (stopped) return;
      }
      if (Date.now() >= deadline) {
        setPhase("slow");
        return;
      }
      timer = setTimeout(tick, POLL_INTERVAL_MS);
    };

    tick();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [phase, slug, bookingNumber, onChanged]);

  const handleComplete = useCallback(() => setPhase("validating"), []);

  return (
    <div className="rounded-xl bg-card p-5 shadow-sm space-y-4" data-testid="guarantee-pending">
      <div className="flex items-center gap-2">
        <CreditCard className="h-4 w-4 text-muted-foreground" />
        <p className="text-sm font-semibold text-foreground">Empreinte bancaire</p>
      </div>

      {phase === "validating" && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">Validation de votre carte…</p>
          <p className="text-xs text-muted-foreground">Cela ne prend que quelques secondes.</p>
        </div>
      )}

      {phase === "slow" && (
        <div className="space-y-3 text-center py-2">
          <p className="text-sm text-muted-foreground">
            La validation de votre carte prend plus de temps que prévu. Si vous avez bien terminé
            l'enregistrement, votre réservation sera confirmée dans quelques instants.
          </p>
          <div className="flex gap-2 justify-center">
            <Button variant="outline" size="sm" onClick={() => setPhase("validating")}>
              Vérifier à nouveau
            </Button>
            <Button size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
              {retry.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Réessayer
            </Button>
          </div>
        </div>
      )}

      {phase === "expired" && (
        <p className="text-sm text-muted-foreground text-center py-2">
          Le délai pour enregistrer votre carte est dépassé : la réservation n'a pas été confirmée.
          Vous pouvez faire une nouvelle réservation.
        </p>
      )}

      {phase === "checkout" && checkout && (
        <>
          {guarantee?.policy_text && (
            <p className="text-sm text-muted-foreground">{guarantee.policy_text}</p>
          )}
          <GuaranteeCheckout
            clientSecret={checkout.clientSecret}
            stripeAccountId={checkout.stripeAccountId}
            onComplete={handleComplete}
            onRetry={() => retry.mutate()}
            retrying={retry.isPending}
          />
        </>
      )}

      {phase === "start" && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Votre réservation n'est pas encore confirmée : enregistrez votre carte bancaire pour
            garantir votre table. Elle vous est gardée 15 minutes.
          </p>
          {guarantee?.policy_text && (
            <p className="text-xs text-muted-foreground">{guarantee.policy_text}</p>
          )}
          <Button className="w-full" onClick={() => retry.mutate()} disabled={retry.isPending}>
            {retry.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Enregistrer ma carte
          </Button>
        </div>
      )}
    </div>
  );
}

/** Carte enregistrée pour une réservation confirmée. */
export function GuaranteeCard({ guarantee, timezone }: { guarantee: GuaranteeView; timezone: string }) {
  if (guarantee.status !== "active") return null;
  const autoChargeOn = guarantee.auto_charge_at
    ? formatBookingDate(guarantee.auto_charge_at, timezone, {
        weekday: "long",
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : "";
  return (
    <div className="rounded-xl bg-card p-4 shadow-sm space-y-2" data-testid="guarantee-card">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-[hsl(152,94%,30%)]" />
        <p className="text-sm font-semibold text-foreground">
          {cardLabel(guarantee.card_brand, guarantee.card_last4)} enregistrée
        </p>
      </div>
      {autoChargeOn && (
        <div className="flex items-start gap-2" data-testid="guarantee-auto-charge">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(45,93%,37%)]" />
          <p className="text-sm text-foreground">
            Les frais seront prélevés sur cette carte le {autoChargeOn}. Pour toute question, contactez le
            restaurant.
          </p>
        </div>
      )}
      {guarantee.policy_text && (
        <p className="text-xs text-muted-foreground">{guarantee.policy_text}</p>
      )}
    </div>
  );
}

/** Frais demandés par le restaurant (lien de paiement) : « Régler les frais ». */
export function PaymentDueCard({
  slug,
  bookingNumber,
  due,
  timezone,
  onChanged,
}: {
  slug: string;
  bookingNumber: string;
  due: PaymentDue;
  timezone: string;
  onChanged: () => void;
}) {
  const pay = useMutation({
    mutationFn: () => getGuaranteePaymentUrl(slug, bookingNumber),
    onSuccess: (url) => {
      // Page de paiement Stripe : nouvel onglet dans le widget
      openOutside(url);
    },
    onError: (e: ApiError) => {
      onChanged();
      const paid = e.code === "guarantee_already_paid";
      toast({
        title: paid ? "Déjà réglé" : "Paiement indisponible",
        description: e.message,
        variant: paid ? undefined : "destructive",
      });
    },
  });

  const expires = formatBookingDate(due.expires_at, timezone, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  return (
    <div
      className="rounded-xl border border-[hsl(45,93%,47%)]/40 bg-card p-5 shadow-sm space-y-3"
      data-testid="payment-due"
    >
      <div className="flex items-center gap-2">
        <Wallet className="h-4 w-4 text-[hsl(45,80%,35%)]" />
        <p className="text-sm font-semibold text-foreground">{due.fee_label}</p>
      </div>
      <p className="text-2xl font-extrabold tracking-tight text-foreground">
        {formatEuros(due.amount_cents)}
      </p>
      <p className="text-xs text-muted-foreground">Lien valable jusqu'au {expires}.</p>
      <Button className="w-full" onClick={() => pay.mutate()} disabled={pay.isPending}>
        {pay.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
        Régler les frais
      </Button>
    </div>
  );
}
