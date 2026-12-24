import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Check, CreditCard, Hourglass, Loader2, Sparkles, Timer, UtensilsCrossed, X } from "lucide-react";
import {
  GuaranteeCard,
  GuaranteePending,
  PaymentDueCard,
  type CheckoutSession,
} from "@/components/BookingGuarantee";
import { BookingPicker } from "@/components/BookingPicker";
import { BookingShell } from "@/components/BookingShell";
import { ConfirmPanel } from "@/components/ConfirmPanel";
import { DetailList, DetailRow, StatusHeading } from "@/components/StatusParts";
import { Field, FieldGroup } from "@/components/FormFields";
import { StatusBadge } from "@/components/StatusBadge";
import { TextButton } from "@/components/TextButton";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAvailability } from "@/hooks/use-availability";
import { useRestaurant, useSlug } from "@/hooks/use-restaurant";
import { toast } from "@/hooks/use-toast";
import { people, t, tp, type MessageKey } from "@/i18n";
import { tx } from "@/i18n/rich";
import {
  ApiError,
  bookingLocalParts,
  cancelBooking,
  formatBookingDate,
  getBooking,
  toDateKey,
  updateBooking,
  type BookingPublic,
  type BookingStatus,
} from "@/lib/api";
import { trackStep } from "@/lib/audience";
import { downloadIcs, googleCalendarUrl } from "@/lib/calendar";
import { restaurantNow } from "@/lib/days";
import { embedContext, embedPath, notifyBookingConfirmed, postToParent, publicUrl } from "@/lib/embed";
import { lateCancelQuestion } from "@/lib/guarantee";
import { forgetBooking } from "@/lib/storage";

interface StatusScreen {
  icon: React.ElementType;
  iconClass: string;
  title: MessageKey;
  subtitle?: MessageKey;
}

const STATUS_SCREENS: Record<BookingStatus, StatusScreen> = {
  pending: {
    icon: Hourglass,
    iconClass: "text-[hsl(45,80%,35%)]",
    title: "screen.pending.title",
    subtitle: "screen.pending.subtitle",
  },
  confirmed: {
    icon: Check,
    iconClass: "text-[hsl(152,94%,30%)]",
    title: "screen.confirmed.title",
    subtitle: "screen.confirmed.subtitle",
  },
  seated: {
    icon: UtensilsCrossed,
    iconClass: "text-[hsl(210,90%,45%)]",
    title: "screen.seated.title",
    subtitle: "common.enjoyMeal",
  },
  completed: {
    icon: Sparkles,
    iconClass: "text-foreground",
    title: "screen.completed.title",
    subtitle: "screen.completed.subtitle",
  },
  cancelled: {
    icon: X,
    iconClass: "text-destructive",
    title: "screen.cancelled.title",
  },
  no_show: {
    icon: Timer,
    iconClass: "text-muted-foreground",
    title: "screen.no_show.title",
    subtitle: "screen.no_show.subtitle",
  },
  denied: {
    icon: Ban,
    iconClass: "text-destructive",
    title: "screen.denied.title",
    subtitle: "screen.denied.subtitle",
  },
  awaiting_guarantee: {
    icon: CreditCard,
    iconClass: "text-[hsl(45,80%,35%)]",
    title: "screen.awaiting_guarantee.title",
    subtitle: "screen.awaiting_guarantee.subtitle",
  },
};

export default function Reservation() {
  const slug = useSlug();
  const { bookingNumber } = useParams<{ bookingNumber: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  // Empreinte bancaire : formulaire de carte ouvert à la création, retour de
  // Stripe (?guarantee=return), lien de paiement réglé (?guarantee=paid).
  const [initialCheckout] = useState<CheckoutSession | null>(
    () => (location.state as { checkout?: CheckoutSession } | null)?.checkout ?? null
  );
  const [guaranteeReturn] = useState(() => searchParams.get("guarantee") === "return");
  const [paymentReturned] = useState(() => searchParams.get("guarantee") === "paid");
  // Réservation créée à l'instant dans ce parcours (l'état de navigation est
  // effacé plus bas : lu une seule fois).
  const [justCreated] = useState(() => !!(location.state as { justCreated?: boolean } | null)?.justCreated);
  const embedded = embedContext().embedded;

  const { data: restaurant } = useRestaurant(slug);

  const {
    data: booking,
    isLoading,
    error,
  } = useQuery<BookingPublic, ApiError>({
    queryKey: ["booking", slug, bookingNumber],
    queryFn: () => getBooking(slug, bookingNumber!),
    enabled: !!slug && !!bookingNumber,
    retry: (count, err) => err.code !== "0" && err.code !== "-1" && count < 2,
  });

  const refreshBooking = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["booking", slug, bookingNumber] });
  }, [queryClient, slug, bookingNumber]);

  // Paramètres de retour lus une fois : retirés de l'adresse.
  useEffect(() => {
    if (!searchParams.has("guarantee") && !searchParams.has("session_id")) return;
    if (paymentReturned) {
      toast({ title: t("reservation.paymentReceived"), description: t("reservation.paymentReceivedText") });
    }
    const next = new URLSearchParams(searchParams);
    next.delete("guarantee");
    next.delete("session_id");
    setSearchParams(next, { replace: true, state: location.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Réservation supprimée du carnet local si introuvable
  useEffect(() => {
    if (error?.code === "0" && bookingNumber) forgetBooking(slug, bookingNumber);
  }, [error, slug, bookingNumber]);

  // Avertissement doublon éventuel remonté par la création
  useEffect(() => {
    const state = location.state as { warning?: string } | null;
    if (state?.warning === "possible_duplicate_same_phone_same_slot") {
      toast({ title: t("reservation.duplicateTitle"), description: t("reservation.duplicateText") });
      // Nettoie le state pour ne pas re-toaster au refresh
      window.history.replaceState({}, "");
    }
  }, [location.state]);

  const [confirmCancel, setConfirmCancel] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editDate, setEditDate] = useState<Date | undefined>();
  const [editGuests, setEditGuests] = useState(2);
  const [editSlot, setEditSlot] = useState<string | null>(null);
  const [editComment, setEditComment] = useState("");

  const timezone = booking?.merchant.timezone ?? restaurant?.merchant.timezone ?? "Europe/Paris";
  const editDateKey = editDate ? toDateKey(editDate) : null;

  const editAvailability = useAvailability(slug, editDateKey, editGuests, editOpen);
  const today = useMemo(() => restaurantNow(timezone).today, [timezone]);
  // Horaire actuel : l'API le dit indisponible quand la réservation elle-même
  // prend la dernière place. Il reste proposé pour le même jour et au plus
  // autant de convives.
  const bookedParts = booking ? bookingLocalParts(booking.date_from, timezone) : null;
  const keepSlot =
    booking && bookedParts && bookedParts.dateKey === editDateKey && editGuests <= booking.party_size
      ? bookedParts.time
      : null;

  const updateMutation = useMutation({
    mutationFn: () =>
      updateBooking(slug, booking!.booking_number, {
        date: editDateKey!,
        time: editSlot!,
        partySize: editGuests,
        comment: editComment,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["booking", slug, bookingNumber], updated);
      queryClient.invalidateQueries({ queryKey: ["availability", slug] });
      setEditOpen(false);
      toast({
        title: t("reservation.updated"),
        description:
          updated.status === "pending" ? t("reservation.updatedPending") : t("reservation.updatedText"),
      });
    },
    onError: (e: ApiError) => {
      if (e.code === "slot_unavailable") {
        setEditSlot(null);
        editAvailability.refetch();
      }
      if (e.code === "too_late_to_edit") {
        setEditOpen(false);
        queryClient.invalidateQueries({ queryKey: ["booking", slug, bookingNumber] });
      }
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelBooking(slug, booking!.booking_number),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["booking", slug, bookingNumber] });
      toast({ title: t("reservation.cancelled"), description: t("reservation.cancelledText") });
    },
    onError: (e: ApiError) => {
      if (e.code === "too_late_to_edit") {
        queryClient.invalidateQueries({ queryKey: ["booking", slug, bookingNumber] });
      }
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    },
    onSettled: () => setConfirmCancel(false),
  });

  const openEdit = useCallback(() => {
    if (!booking) return;
    const { dateKey, time } = bookingLocalParts(booking.date_from, timezone);
    const [y, m, d] = dateKey.split("-").map(Number);
    setEditDate(new Date(y, m - 1, d));
    setEditGuests(booking.party_size);
    setEditSlot(time);
    setEditComment(booking.comment ?? "");
    setEditOpen(true);
  }, [booking, timezone]);

  const formattedDate = booking
    ? formatBookingDate(booking.date_from, timezone, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
  const formattedTime = booking
    ? formatBookingDate(booking.date_from, timezone, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
    : "";

  const screen = booking ? STATUS_SCREENS[booking.status] ?? STATUS_SCREENS.pending : null;
  const awaitingGuarantee = booking?.status === "awaiting_guarantee";
  const lateFeeCents = booking?.guarantee?.late_cancellation_fee_cents ?? 0;
  const paymentDue = !paymentReturned ? booking?.guarantee?.payment_due : undefined;
  const actionable = booking ? booking.modifiable || booking.cancelable : false;
  const showLimitMessage =
    booking &&
    !actionable &&
    (booking.status === "confirmed" || booking.status === "pending");

  const headerMerchant = booking?.merchant ?? restaurant?.merchant;

  // Mesure d'audience : étape « carte bancaire » affichée
  useEffect(() => {
    if (awaitingGuarantee) trackStep("guarantee_view", slug);
  }, [awaitingGuarantee, slug]);

  // Widget : réservation enregistrée (tout de suite, ou une fois la carte
  // enregistrée) signalée à la page du restaurant, sans donnée personnelle.
  useEffect(() => {
    if (!justCreated || !booking) return;
    if (booking.status !== "pending" && booking.status !== "confirmed") return;
    notifyBookingConfirmed(booking.booking_number, {
      party_size: booking.party_size,
      date: bookingLocalParts(booking.date_from, timezone).dateKey,
      status: booking.status,
    });
  }, [justCreated, booking, timezone]);

  return (
    <BookingShell merchant={headerMerchant} handicapAccess={restaurant?.merchant.handicap_access}>
      <div className="px-5 pb-4 pt-6">
        {isLoading ? (
          <div className="space-y-4" aria-busy="true">
            <Skeleton className="h-11 w-11 rounded-full" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-44 w-full" />
          </div>
        ) : error ? (
          <div className="space-y-5">
            <StatusHeading icon={X} iconClass="text-destructive" title={error.message} />
            <Button variant="outline" onClick={() => navigate(embedPath(`/restaurant/${slug}`))}>
              {t("common.backHome")}
            </Button>
          </div>
        ) : booking && screen ? (
          <div className="wr-cascade space-y-5">
            <StatusHeading
              icon={screen.icon}
              iconClass={screen.iconClass}
              title={t(screen.title)}
              text={screen.subtitle && t(screen.subtitle)}
              celebrate={booking.status === "confirmed"}
            />

            {/* Frais demandés par le restaurant (lien de paiement) */}
            {paymentDue && (
              <PaymentDueCard
                slug={slug}
                bookingNumber={booking.booking_number}
                due={paymentDue}
                timezone={timezone}
                onChanged={refreshBooking}
              />
            )}

            {/* Carte bancaire à enregistrer */}
            {awaitingGuarantee && (
              <GuaranteePending
                slug={slug}
                bookingNumber={booking.booking_number}
                guarantee={booking.guarantee}
                initialCheckout={initialCheckout}
                returning={guaranteeReturn}
                onChanged={refreshBooking}
              />
            )}

            <DetailList>
              <DetailRow label={t("reservation.date")}>{formattedDate}</DetailRow>
              <DetailRow label={t("reservation.time")}>
                {booking.duration_minutes > 0
                  ? t("reservation.timeWithDuration", { time: formattedTime, minutes: booking.duration_minutes })
                  : formattedTime}
              </DetailRow>
              <DetailRow label={t("common.guests")}>{people(booking.party_size)}</DetailRow>
              <DetailRow label={t("reservation.number")}>
                <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                  <StatusBadge status={booking.status} />
                  <span className="tracking-wide">{booking.booking_number}</span>
                </span>
              </DetailRow>
              {booking.comment && <DetailRow label={t("reservation.note")}>{booking.comment}</DetailRow>}
            </DetailList>

            {booking.guarantee && <GuaranteeCard guarantee={booking.guarantee} timezone={timezone} />}

            {/* Ajouter au calendrier */}
            {(booking.status === "confirmed" || booking.status === "pending") && (
              <div className="space-y-2">
                <p className="text-[13px] text-muted-foreground">{t("reservation.addToCalendar")}</p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="min-w-0 flex-1 px-2"
                    onClick={() => window.open(googleCalendarUrl(booking), "_blank", "noopener,noreferrer")}
                  >
                    {t("reservation.googleCalendar")}
                  </Button>
                  <Button variant="outline" className="min-w-0 flex-1 px-2" onClick={() => downloadIcs(booking)}>
                    {t("reservation.otherCalendars")}
                  </Button>
                </div>
              </div>
            )}

            {/* Délai dépassé / non modifiable */}
            {showLimitMessage && (
              <p className="text-[13px] leading-relaxed text-muted-foreground">
                {headerMerchant?.phone
                  ? tx("reservation.lockedPhone", {
                      phone: (
                        <a
                          href={`tel:${headerMerchant.phone}`}
                          className="whitespace-nowrap font-medium text-foreground underline underline-offset-4"
                        >
                          {headerMerchant.phone}
                        </a>
                      ),
                    })
                  : t("reservation.locked")}
              </p>
            )}

            {/* Widget : récapitulatif gardé ici, page de la réservation dans un nouvel onglet */}
            {embedded && !awaitingGuarantee && (
              <Button size="lg" className="w-full" onClick={() => postToParent("wr:close")}>
                {t("reservation.finish")}
              </Button>
            )}

            {/* Actions */}
            <div>
              {confirmCancel ? (
                <ConfirmPanel
                  question={
                    lateFeeCents > 0
                      ? lateCancelQuestion(
                          lateFeeCents,
                          !!booking.guarantee?.auto_charge,
                          restaurant?.guarantee?.auto_charge_delay_days
                        )
                      : t("reservation.cancelQuestion")
                  }
                  confirmLabel={cancelMutation.isPending ? t("reservation.cancelling") : t("reservation.cancelYes")}
                  pending={cancelMutation.isPending}
                  onConfirm={() => cancelMutation.mutate()}
                  onCancel={() => setConfirmCancel(false)}
                />
              ) : (
                <div className="flex animate-rise flex-wrap items-center justify-center gap-x-6">
                  {booking.modifiable && !awaitingGuarantee && (
                    <TextButton className="my-0" onClick={openEdit}>
                      {t("reservation.modify")}
                    </TextButton>
                  )}
                  {booking.cancelable && (
                    <TextButton className="my-0" onClick={() => setConfirmCancel(true)}>
                      {t("reservation.cancel")}
                    </TextButton>
                  )}
                  {embedded && (
                    <TextButton
                      className="my-0"
                      onClick={() =>
                        window.open(
                          publicUrl(`/restaurant/${slug}/booking/${encodeURIComponent(booking.booking_number)}`),
                          "_blank",
                          "noopener,noreferrer"
                        )
                      }
                    >
                      {t("reservation.viewBooking")}
                    </TextButton>
                  )}
                  <TextButton className="my-0" onClick={() => navigate(embedPath(`/restaurant/${slug}`))}>
                    {t("reservation.newBooking")}
                  </TextButton>
                </div>
              )}
            </div>
            {booking.modifiable && !awaitingGuarantee && booking.remaining_updates < 3 && (
              <p className="text-center text-xs text-muted-foreground">
                {booking.remaining_updates > 0
                  ? tp("reservation.remainingUpdates", booking.remaining_updates)
                  : t("reservation.noMoreUpdates")}
              </p>
            )}
          </div>
        ) : null}
      </div>

      {/* Modification (date, horaire, convives, remarque) */}
      <Sheet open={editOpen} onOpenChange={setEditOpen}>
        <SheetContent
          side="bottom"
          className="mx-auto flex max-h-[calc(100%-56px)] max-w-[480px] flex-col gap-0 rounded-t-2xl p-0 low:block low:overflow-y-auto"
        >
          <SheetHeader className="border-b border-border px-5 py-4 pr-12 text-left">
            <SheetTitle className="text-[17px] font-medium">{t("reservation.editTitle")}</SheetTitle>
            <SheetDescription className="sr-only">{t("reservation.editDescription")}</SheetDescription>
          </SheetHeader>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 low:overflow-visible py-[18px]">
            {restaurant && (
              <BookingPicker
                compact
                restaurant={restaurant}
                today={today}
                guests={editGuests}
                onGuests={(n) => {
                  setEditGuests(n);
                  setEditSlot(null);
                }}
                date={editDate}
                onDate={(day) => {
                  setEditDate(day);
                  setEditSlot(null);
                }}
                availability={editAvailability}
                slot={editSlot}
                onSlot={setEditSlot}
                keep={keepSlot}
              />
            )}
            <FieldGroup>
              <Field
                className="col-span-2"
                label={t("common.noteOptional")}
                placeholder={t("common.notePlaceholder")}
                value={editComment}
                onValue={setEditComment}
                maxLength={500}
                multiline
              />
            </FieldGroup>
          </div>
          <div className="border-t border-border px-5 py-3">
            <Button
              size="lg"
              className="w-full"
              disabled={!editSlot || updateMutation.isPending}
              onClick={() => updateMutation.mutate()}
            >
              {updateMutation.isPending && <Loader2 className="animate-spin" />}
              {updateMutation.isPending
                ? t("reservation.saving")
                : editSlot
                  ? t("reservation.save", { time: editSlot })
                  : t("common.selectTime")}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </BookingShell>
  );
}
