import { useCallback, useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CalendarClock, CreditCard, Loader2, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GuaranteeCheckout } from "@/components/GuaranteeCheckout";
import { toast } from "@/hooks/use-toast";
import { t } from "@/i18n";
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
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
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
    <div className="space-y-4 border-t border-border pt-5" data-testid="guarantee-pending">
      <div className="flex items-center gap-2">
        <CreditCard className="h-[18px] w-[18px] text-muted-foreground" strokeWidth={1.5} />
        <p className="text-sm font-medium text-foreground">{t("guarantee.title")}</p>
      </div>

      {phase === "validating" && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">{t("guarantee.validating")}</p>
          <p className="text-xs text-muted-foreground">{t("guarantee.validatingHint")}</p>
        </div>
      )}

      {phase === "slow" && (
        <div className="space-y-3 py-2">
          <p className="text-sm text-muted-foreground">{t("guarantee.slow")}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setPhase("validating")}>
              {t("guarantee.checkAgain")}
            </Button>
            <Button size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
              {retry.isPending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {t("common.retry")}
            </Button>
          </div>
        </div>
      )}

      {phase === "expired" && (
        <p className="text-sm text-muted-foreground py-2">{t("guarantee.expired")}</p>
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
          <p className="text-sm text-muted-foreground">{t("guarantee.start")}</p>
          {guarantee?.policy_text && (
            <p className="text-xs text-muted-foreground">{guarantee.policy_text}</p>
          )}
          <Button size="lg" className="w-full" onClick={() => retry.mutate()} disabled={retry.isPending}>
            {retry.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {t("guarantee.saveCard")}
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
    <div className="space-y-2" data-testid="guarantee-card">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-[18px] w-[18px] text-[hsl(152,94%,30%)]" strokeWidth={1.5} />
        <p className="text-sm font-medium text-foreground">
          {t("guarantee.cardSaved", { card: cardLabel(guarantee.card_brand, guarantee.card_last4) })}
        </p>
      </div>
      {autoChargeOn && (
        <div className="flex items-start gap-2" data-testid="guarantee-auto-charge">
          <CalendarClock className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[hsl(45,93%,37%)]" strokeWidth={1.5} />
          <p className="text-sm text-foreground">{t("guarantee.autoChargeOn", { date: autoChargeOn })}</p>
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
        title: paid ? t("guarantee.alreadyPaid") : t("guarantee.paymentUnavailable"),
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
      className="space-y-3 rounded-xl border border-[hsl(45,93%,47%)]/60 p-4"
      data-testid="payment-due"
    >
      <div className="flex items-center gap-2">
        <Wallet className="h-[18px] w-[18px] text-[hsl(45,80%,35%)]" strokeWidth={1.5} />
        <p className="text-sm font-medium text-foreground">{due.fee_label}</p>
      </div>
      <p className="text-[22px] font-medium tracking-tight tabular-nums">
        {formatEuros(due.amount_cents)}
      </p>
      <p className="text-xs text-muted-foreground">{t("guarantee.linkValidUntil", { date: expires })}</p>
      <Button size="lg" className="w-full" onClick={() => pay.mutate()} disabled={pay.isPending}>
        {pay.isPending && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
        {t("guarantee.payFees")}
      </Button>
    </div>
  );
}
