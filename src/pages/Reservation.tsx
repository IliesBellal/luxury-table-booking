import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Check,
  CalendarDays,
  Users,
  Clock,
  X,
  AlertTriangle,
  Hourglass,
  UtensilsCrossed,
  Sparkles,
  Ban,
  Timer,
  Loader2,
  CalendarPlus,
  Download,
  CreditCard,
  ExternalLink,
} from "lucide-react";
import { AnimatedCheck } from "@/components/AnimatedCheck";
import { RestaurantHeader } from "@/components/RestaurantHeader";
import { GuestSelector } from "@/components/GuestSelector";
import { TimeSlotSelector } from "@/components/TimeSlotSelector";
import { StatusBadge } from "@/components/StatusBadge";
import {
  GuaranteeCard,
  GuaranteePending,
  PaymentDueCard,
  type CheckoutSession,
} from "@/components/BookingGuarantee";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { formatDate, people, t, tp, type MessageKey } from "@/i18n";
import { calendarLocaleProps } from "@/i18n/dates";
import { tx } from "@/i18n/rich";
import { cn } from "@/lib/utils";
import { useRestaurant, useSlug } from "@/hooks/use-restaurant";
import {
  ApiError,
  bookingLocalParts,
  cancelBooking,
  formatBookingDate,
  getAvailability,
  getBooking,
  toDateKey,
  updateBooking,
  type ApiSlot,
  type BookingPublic,
  type BookingStatus,
} from "@/lib/api";
import { trackStep } from "@/lib/audience";
import { downloadIcs, googleCalendarUrl } from "@/lib/calendar";
import { embedContext, embedPath, notifyBookingConfirmed, postToParent, publicUrl } from "@/lib/embed";
import { lateCancelQuestion } from "@/lib/guarantee";
import { forgetBooking } from "@/lib/storage";

interface StatusScreen {
  icon: React.ElementType;
  iconClass: string;
  bubbleClass: string;
  title: MessageKey;
  subtitle?: MessageKey;
}

const STATUS_SCREENS: Record<BookingStatus, StatusScreen> = {
  pending: {
    icon: Hourglass,
    iconClass: "text-[hsl(45,80%,35%)]",
    bubbleClass: "bg-[hsl(45,93%,47%)]/10",
    title: "screen.pending.title",
    subtitle: "screen.pending.subtitle",
  },
  confirmed: {
    icon: Check,
    iconClass: "text-[hsl(152,94%,39%)]",
    bubbleClass: "bg-[hsl(152,94%,39%)]/10",
    title: "screen.confirmed.title",
    subtitle: "screen.confirmed.subtitle",
  },
  seated: {
    icon: UtensilsCrossed,
    iconClass: "text-[hsl(210,90%,45%)]",
    bubbleClass: "bg-[hsl(210,90%,50%)]/10",
    title: "screen.seated.title",
    subtitle: "common.enjoyMeal",
  },
  completed: {
    icon: Sparkles,
    iconClass: "text-foreground",
    bubbleClass: "bg-secondary",
    title: "screen.completed.title",
    subtitle: "screen.completed.subtitle",
  },
  cancelled: {
    icon: X,
    iconClass: "text-destructive",
    bubbleClass: "bg-destructive/10",
    title: "screen.cancelled.title",
  },
  no_show: {
    icon: Timer,
    iconClass: "text-muted-foreground",
    bubbleClass: "bg-secondary",
    title: "screen.no_show.title",
    subtitle: "screen.no_show.subtitle",
  },
  denied: {
    icon: Ban,
    iconClass: "text-destructive",
    bubbleClass: "bg-destructive/10",
    title: "screen.denied.title",
    subtitle: "screen.denied.subtitle",
  },
  awaiting_guarantee: {
    icon: CreditCard,
    iconClass: "text-[hsl(45,80%,35%)]",
    bubbleClass: "bg-[hsl(45,93%,47%)]/10",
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

  const [cancelBanner, setCancelBanner] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editStep, setEditStep] = useState<1 | 2>(1);
  const [editDate, setEditDate] = useState<Date | undefined>();
  const [editGuests, setEditGuests] = useState(2);
  const [editSlot, setEditSlot] = useState<string | null>(null);
  const [editComment, setEditComment] = useState("");

  const timezone = booking?.merchant.timezone ?? restaurant?.merchant.timezone ?? "Europe/Paris";
  const editDateKey = editDate ? toDateKey(editDate) : null;

  const {
    data: editSlots,
    isFetching: editSlotsLoading,
    error: editSlotsError,
    refetch: refetchEditSlots,
  } = useQuery<ApiSlot[], ApiError>({
    queryKey: ["availability", slug, editDateKey, editGuests],
    queryFn: () => getAvailability(slug, editDateKey!, editGuests),
    enabled: editOpen && editStep === 2 && !!editDateKey,
    staleTime: 30 * 1000,
  });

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
        refetchEditSlots();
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
    onSettled: () => setCancelBanner(false),
  });

  const openEdit = useCallback(() => {
    if (!booking) return;
    const { dateKey, time } = bookingLocalParts(booking.date_from, timezone);
    const [y, m, d] = dateKey.split("-").map(Number);
    setEditDate(new Date(y, m - 1, d));
    setEditGuests(booking.party_size);
    setEditSlot(time);
    setEditComment(booking.comment ?? "");
    setEditStep(1);
    setEditOpen(true);
  }, [booking, timezone]);

  const isDisabledDay = useCallback(
    (d: Date) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (d < today) return true;
      if (restaurant) {
        if (!restaurant.openDays.includes(d.getDay())) return true;
        const horizon = restaurant.merchant.max_booking_horizon_days;
        if (horizon > 0) {
          const limit = new Date(today);
          limit.setDate(limit.getDate() + horizon);
          if (d > limit) return true;
        }
      }
      return false;
    },
    [restaurant]
  );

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

  const editFormattedDate = useMemo(
    () => (editDate ? formatDate(editDate, { weekday: "long", day: "numeric", month: "long" }) : ""),
    [editDate]
  );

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
    <div className="min-h-screen bg-background">
      {/* Bandeau de confirmation d'annulation */}
      <AnimatePresence>
        {cancelBanner && (
          <motion.div
            initial={{ y: -80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -80, opacity: 0 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed top-0 left-0 right-0 z-50 bg-destructive text-destructive-foreground px-4 py-3 shadow-lg"
          >
            <div className="mx-auto max-w-md flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <p className="text-sm font-medium">
                  {lateFeeCents > 0
                    ? lateCancelQuestion(
                        lateFeeCents,
                        !!booking?.guarantee?.auto_charge,
                        restaurant?.guarantee?.auto_charge_delay_days,
                      )
                    : t("reservation.cancelQuestion")}
                </p>
              </div>
              <div className="flex gap-2 shrink-0">
                <button
                  onClick={() => setCancelBanner(false)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-destructive-foreground/20 hover:bg-destructive-foreground/30 transition-colors"
                >
                  {t("common.no")}
                </button>
                <button
                  onClick={() => cancelMutation.mutate()}
                  disabled={cancelMutation.isPending}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-destructive-foreground text-destructive hover:opacity-90 transition-colors disabled:opacity-70"
                >
                  {cancelMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                  {cancelMutation.isPending ? t("reservation.cancelling") : t("reservation.cancelYes")}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={cn("mx-auto max-w-md px-4", embedded ? "py-3 space-y-4" : "py-6 space-y-6")}>
        {/* Header */}
        <div className={cn("rounded-xl bg-card shadow-sm", embedded ? "p-3" : "p-4")}>
          <RestaurantHeader merchant={headerMerchant} compact={embedded} />
        </div>

        {/* Contenu */}
        {isLoading ? (
          <div className="rounded-xl bg-card p-6 shadow-sm space-y-4">
            <Skeleton className="h-16 w-16 rounded-full mx-auto" />
            <Skeleton className="h-8 w-3/4 mx-auto" />
            <Skeleton className="h-4 w-1/2 mx-auto" />
            <div className="space-y-3 pt-4">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
        ) : error ? (
          <div className="rounded-xl bg-card p-8 shadow-sm text-center space-y-3">
            <X className="h-12 w-12 mx-auto text-destructive" />
            <h2 className="text-xl font-bold text-foreground">{error.message}</h2>
            <Button variant="outline" onClick={() => navigate(embedPath(`/restaurant/${slug}`))}>
              {t("common.backHome")}
            </Button>
          </div>
        ) : booking && screen ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="space-y-6"
          >
            {/* Statut */}
            <div className="rounded-xl bg-card p-6 shadow-sm text-center space-y-3">
              {booking.status === "confirmed" ? (
                <AnimatedCheck className="mx-auto h-16 w-16 text-[hsl(152,94%,39%)]" />
              ) : (
                <div
                  className={cn(
                    "mx-auto flex h-16 w-16 items-center justify-center rounded-full",
                    screen.bubbleClass
                  )}
                >
                  <screen.icon className={cn("h-8 w-8", screen.iconClass)} />
                </div>
              )}
              <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
                {t(screen.title)}
              </h2>
              <StatusBadge status={booking.status} />
              {screen.subtitle && (
                <p className="text-sm text-muted-foreground">{t(screen.subtitle)}</p>
              )}
            </div>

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

            {/* Détails — carte billet */}
            <div className="rounded-xl bg-card shadow-sm overflow-hidden">
              <div className="p-5 text-center space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  {t("reservation.number")}
                </p>
                <p className="font-mono text-2xl font-extrabold tracking-widest text-foreground">
                  {booking.booking_number}
                </p>
              </div>

              {/* Perforation du billet */}
              <div className="relative flex items-center" aria-hidden="true">
                <span className="absolute -left-3 h-6 w-6 rounded-full bg-background" />
                <span className="absolute -right-3 h-6 w-6 rounded-full bg-background" />
                <div className="mx-5 w-full border-t-2 border-dashed border-border" />
              </div>

              <div className="p-5 space-y-4">
                <DetailRow icon={CalendarDays} label={t("reservation.date")} value={formattedDate} />
                <DetailRow
                  icon={Clock}
                  label={t("reservation.time")}
                  value={
                    booking.duration_minutes > 0
                      ? t("reservation.timeWithDuration", { time: formattedTime, minutes: booking.duration_minutes })
                      : formattedTime
                  }
                />
                <DetailRow icon={Users} label={t("common.guests")} value={people(booking.party_size)} />
                {booking.comment && (
                  <div className="pt-2 border-t border-border">
                    <p className="text-xs text-muted-foreground">{t("reservation.note")}</p>
                    <p className="text-sm text-foreground mt-1">{booking.comment}</p>
                  </div>
                )}
              </div>
            </div>

            {booking.guarantee && <GuaranteeCard guarantee={booking.guarantee} timezone={timezone} />}

            {/* Ajouter au calendrier */}
            {(booking.status === "confirmed" || booking.status === "pending") && (
              <div className="rounded-xl bg-card p-4 shadow-sm space-y-3">
                <div className="flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm font-semibold text-foreground">{t("reservation.addToCalendar")}</p>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() =>
                      window.open(googleCalendarUrl(booking), "_blank", "noopener,noreferrer")
                    }
                  >
                    {t("reservation.googleCalendar")}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => downloadIcs(booking)}
                  >
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                    {t("reservation.otherCalendars")}
                  </Button>
                </div>
              </div>
            )}

            {/* Délai dépassé / non modifiable */}
            {showLimitMessage && (
              <div className="rounded-xl bg-muted p-4 text-center">
                <p className="text-sm text-muted-foreground">
                  {headerMerchant?.phone
                    ? tx("reservation.lockedPhone", {
                        phone: (
                          <a href={`tel:${headerMerchant.phone}`} className="font-semibold underline">
                            {headerMerchant.phone}
                          </a>
                        ),
                      })
                    : t("reservation.locked")}
                </p>
              </div>
            )}

            {/* Actions */}
            {actionable && (
              <div className="space-y-2">
                <div className="flex gap-3">
                  {booking.modifiable && !awaitingGuarantee && (
                    <Button variant="outline" className="flex-1" onClick={openEdit}>
                      {t("reservation.modify")}
                    </Button>
                  )}
                  {booking.cancelable && (
                    <Button
                      variant="ghost"
                      className="flex-1 text-destructive hover:text-destructive hover:bg-destructive/10"
                      onClick={() => setCancelBanner(true)}
                    >
                      {t("reservation.cancel")}
                    </Button>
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
            )}

            {/* Widget : récapitulatif gardé ici, page de la réservation dans un nouvel onglet */}
            {embedded && (
              <div className="space-y-2">
                <Button className="w-full" onClick={() => postToParent("wr:close")}>
                  {t("reservation.finish")}
                </Button>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    window.open(
                      publicUrl(`/restaurant/${slug}/booking/${encodeURIComponent(booking.booking_number)}`),
                      "_blank",
                      "noopener,noreferrer"
                    )
                  }
                >
                  <ExternalLink className="h-4 w-4 mr-1.5" />
                  {t("reservation.viewBooking")}
                </Button>
              </div>
            )}

            <Button
              variant="ghost"
              className="w-full text-muted-foreground"
              onClick={() => navigate(embedPath(`/restaurant/${slug}`))}
            >
              {t("reservation.newBooking")}
            </Button>
          </motion.div>
        ) : null}
      </div>

      {/* Sheet de modification (date, horaire, convives, remarque) */}
      <Sheet open={editOpen} onOpenChange={setEditOpen}>
        <SheetContent
          side="bottom"
          className="h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-t-none sm:h-full sm:max-w-md"
        >
          <SheetHeader className="text-left">
            <SheetTitle>{t("reservation.editTitle")}</SheetTitle>
            <SheetDescription>{t("reservation.editDescription")}</SheetDescription>
          </SheetHeader>

          <div className="mt-6 space-y-6">
            <AnimatePresence mode="wait">
              {editStep === 1 && (
                <motion.div
                  key="edit-step1"
                  initial={{ opacity: 0, x: 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -30 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-5"
                >
                  <div className="space-y-3">
                    <label className="text-sm font-semibold text-foreground">{t("common.guestCount")}</label>
                    <GuestSelector
                      value={editGuests}
                      onChange={setEditGuests}
                      min={restaurant?.minimumPartySize ?? 1}
                      max={restaurant?.maximumPartySize ?? 10}
                    />
                  </div>

                  <div className="flex justify-center">
                    <Calendar
                      mode="single"
                      selected={editDate}
                      onSelect={setEditDate}
                      disabled={isDisabledDay}
                      {...calendarLocaleProps()}
                      className={cn("p-0 pointer-events-auto")}
                      classNames={{
                        day_today: "ring-1 ring-primary/40 text-foreground font-semibold",
                        day_selected:
                          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
                      }}
                    />
                  </div>

                  <button
                    disabled={!editDate}
                    onClick={() => {
                      setEditSlot(null);
                      setEditStep(2);
                    }}
                    className={cn(
                      "w-full rounded-xl py-3.5 text-sm font-bold transition-all shadow-sm",
                      editDate
                        ? "bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98]"
                        : "bg-muted text-muted-foreground cursor-not-allowed"
                    )}
                  >
                    {editDate ? t("reservation.seeSlots", { date: editFormattedDate }) : t("common.selectDate")}
                  </button>
                </motion.div>
              )}

              {editStep === 2 && (
                <motion.div
                  key="edit-step2"
                  initial={{ opacity: 0, x: 30 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -30 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-5"
                >
                  <div>
                    <button
                      onClick={() => setEditStep(1)}
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors mb-2"
                    >
                      {t("common.backArrow")}
                    </button>
                    <p className="text-sm text-muted-foreground">
                      {t("common.forPeopleOn", { people: people(editGuests), date: editFormattedDate })}
                    </p>
                  </div>

                  {editSlotsLoading ? (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                      {Array.from({ length: 8 }).map((_, i) => (
                        <Skeleton key={i} className="h-11 rounded-xl" />
                      ))}
                    </div>
                  ) : editSlotsError ? (
                    <div className="text-center py-6 space-y-3">
                      <p className="text-sm text-muted-foreground">{editSlotsError.message}</p>
                      <Button variant="outline" size="sm" onClick={() => refetchEditSlots()}>
                        {t("common.retry")}
                      </Button>
                    </div>
                  ) : (
                    <TimeSlotSelector
                      slots={editSlots ?? []}
                      selected={editSlot}
                      onSelect={setEditSlot}
                    />
                  )}

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-foreground">{t("common.noteOptional")}</label>
                    <Textarea
                      placeholder={t("common.notePlaceholder")}
                      value={editComment}
                      onChange={(e) => setEditComment(e.target.value)}
                      maxLength={500}
                      rows={3}
                    />
                  </div>

                  <button
                    disabled={!editSlot || updateMutation.isPending}
                    onClick={() => updateMutation.mutate()}
                    className={cn(
                      "w-full rounded-xl py-3.5 text-sm font-bold transition-all shadow-sm",
                      "inline-flex items-center justify-center gap-2",
                      editSlot && !updateMutation.isPending
                        ? "bg-primary text-primary-foreground hover:opacity-90 active:scale-[0.98]"
                        : "bg-muted text-muted-foreground cursor-not-allowed"
                    )}
                  >
                    {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    {updateMutation.isPending
                      ? t("reservation.saving")
                      : editSlot
                        ? t("reservation.save", { time: editSlot })
                        : t("common.selectTime")}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-semibold text-foreground">{value}</p>
      </div>
    </div>
  );
}
