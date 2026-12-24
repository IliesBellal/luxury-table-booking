import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { ChevronDown, ChevronRight, Hourglass, SearchX } from "lucide-react";
import { BookingForm, type BookingFormData } from "@/components/BookingForm";
import { BookingPicker } from "@/components/BookingPicker";
import { BookingShell } from "@/components/BookingShell";
import { FindBooking } from "@/components/FindBooking";
import { Swap } from "@/components/Motion";
import { BackButton, RestaurantInfo } from "@/components/RestaurantHeader";
import { TextButton } from "@/components/TextButton";
import { WaitlistSheet } from "@/components/WaitlistSheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAvailability } from "@/hooks/use-availability";
import { useRestaurant, useSlug } from "@/hooks/use-restaurant";
import { toast } from "@/hooks/use-toast";
import { formatDate, people, t } from "@/i18n";
import { trackStep } from "@/lib/audience";
import { ApiError, GuaranteeAcceptanceRequired, createBooking, toDateKey } from "@/lib/api";
import { addDays, nextOpenDay, restaurantNow } from "@/lib/days";
import { embedPath } from "@/lib/embed";
import { guaranteeApplies, guaranteePolicyFallback, guaranteePolicyText } from "@/lib/guarantee";
import { SOFT } from "@/lib/motion";
import { getWaitlistToken, rememberBooking } from "@/lib/storage";

type Step = "pick" | "details";

/**
 * Passage d'une étape à l'autre : l'écran part vers la gauche en avançant, vers
 * la droite en revenant. La sortie, brève, laisse voir l'horaire choisi.
 */
const stepMotion: Variants = {
  enter: (way: number) => ({ opacity: 0, x: 28 * way, y: way ? 0 : 8 }),
  shown: { opacity: 1, x: 0, y: 0, transition: { duration: 0.32, ease: SOFT } },
  leave: (way: number) => ({
    opacity: 0,
    x: -20 * way,
    pointerEvents: "none",
    transition: { duration: 0.14, ease: "easeIn" },
  }),
};

/** Jours consultés à l'arrivée pour trouver le premier qui a des horaires. */
const MAX_SEARCHED_DAYS = 6;

export default function Index() {
  const slug = useSlug();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: restaurant, isLoading: restaurantLoading, error: restaurantError } = useRestaurant(slug);

  const [step, setStep] = useState<Step>("pick");
  // 1 : en avant, -1 : retour, 0 : arrivée
  const [way, setWay] = useState(0);
  const [guests, setGuests] = useState(2);
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [waitlistOpen, setWaitlistOpen] = useState(false);
  // Politique renvoyée par l'API quand elle demande une empreinte que la
  // configuration chargée n'annonçait pas (réglages modifiés entre-temps).
  const [apiPolicy, setApiPolicy] = useState<{ guests: number; text: string } | null>(null);
  const idempotencyKey = useRef<string>("");
  const draft = useRef<Partial<BookingFormData>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const existingWaitlistToken = useMemo(() => getWaitlistToken(slug), [slug]);

  const timezone = restaurant?.merchant.timezone;
  const today = useMemo(() => restaurantNow(timezone).today, [timezone]);

  // Cale le nombre de convives dans les bornes du restaurant une fois connues
  useEffect(() => {
    if (!restaurant) return;
    setGuests((g) => Math.min(Math.max(g, restaurant.minimumPartySize), restaurant.maximumPartySize));
  }, [restaurant]);

  const availability = useAvailability(slug, date ? toDateKey(date) : null, guests, !!restaurant);
  const { data: slots, isPlaceholderData, error: slotsError, refetch: refetchSlots } = availability;
  const slotsShown = !!slots && !isPlaceholderData && !slotsError;
  const hasSlot = !!slots?.some((s) => s.available);

  // Arrivée : premier jour ouvert, puis premier jour qui a des horaires, tant
  // que le visiteur n'a rien choisi. Sans résultat, retour au premier jour.
  const [searching, setSearching] = useState(true);
  const searchedDays = useRef(0);
  useEffect(() => {
    if (!searching || !restaurant) return;
    const first = nextOpenDay(today, restaurant, today);
    if (!date) {
      if (first) setDate(first);
      else setSearching(false);
      return;
    }
    if (slotsError) setSearching(false);
    if (!slotsShown) return;
    if (hasSlot) {
      setSearching(false);
      return;
    }
    searchedDays.current += 1;
    const next = searchedDays.current < MAX_SEARCHED_DAYS && nextOpenDay(addDays(date, 1), restaurant, today);
    setDate(next || first);
    if (!next) setSearching(false);
  }, [searching, restaurant, today, date, slotsShown, slotsError, hasSlot]);

  // Mesure d'audience : étape affichée (une fois par chargement de page)
  useEffect(() => {
    if (restaurant) trackStep(step === "pick" ? "form_view" : "details_view", slug);
  }, [restaurant, step, slug]);
  useEffect(() => {
    if (restaurant && slotsShown && !searching) trackStep("slots_view", slug);
  }, [restaurant, slotsShown, searching, slug]);

  // Changement d'étape : focus sur le titre de l'étape ; retour en haut de page
  // entre les deux écrans (onExitComplete)
  const goTo = useCallback((next: Step) => {
    setStep(next);
    setWay(next === "details" ? 1 : -1);
    window.setTimeout(() => heading.current?.focus({ preventScroll: true }));
  }, []);

  const handleGuests = useCallback((n: number) => {
    setSearching(false);
    setSelectedSlot(null);
    setGuests(n);
  }, []);

  const handleDate = useCallback((day: Date) => {
    setSearching(false);
    setSelectedSlot(null);
    setDate(day);
  }, []);

  // Un horaire choisi mène directement aux coordonnées
  const handleSlot = useCallback(
    (time: string) => {
      setSelectedSlot(time);
      trackStep("slot_selected", slug);
      idempotencyKey.current = crypto.randomUUID();
      goTo("details");
    },
    [slug, goTo]
  );

  // Empreinte bancaire : texte à accepter avant de réserver (aperçu calculé,
  // remplacé par celui de l'API s'il est connu).
  const guaranteePolicy = useMemo(() => {
    if (apiPolicy && apiPolicy.guests === guests) return apiPolicy.text || guaranteePolicyFallback();
    if (restaurant?.guarantee && guaranteeApplies(restaurant.guarantee, guests)) {
      return guaranteePolicyText(restaurant.guarantee, guests);
    }
    return undefined;
  }, [apiPolicy, guests, restaurant]);

  const createMutation = useMutation({
    mutationFn: (form: BookingFormData) =>
      createBooking(
        slug,
        { date: toDateKey(date!), time: selectedSlot!, partySize: guests, comment: form.notes },
        { firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone },
        idempotencyKey.current,
        form.guaranteeAccepted
      ),
    onSuccess: ({ booking, warning }) => {
      rememberBooking(slug, booking.booking_number);
      queryClient.setQueryData(["booking", slug, booking.booking_number], booking);
      const g = booking.guarantee;
      navigate(embedPath(`/restaurant/${slug}/booking/${booking.booking_number}`), {
        state: {
          warning,
          justCreated: true,
          // Formulaire de carte à afficher sur la page de la réservation
          checkout:
            g?.client_secret && g.stripe_account_id
              ? { clientSecret: g.client_secret, stripeAccountId: g.stripe_account_id }
              : undefined,
        },
      });
    },
    onError: (e: ApiError) => {
      // La clé a été consommée : nouvelle clé pour la prochaine tentative
      idempotencyKey.current = crypto.randomUUID();
      if (e instanceof GuaranteeAcceptanceRequired) {
        // Rien n'a été créé : le client accepte la politique puis renvoie.
        setApiPolicy({
          guests,
          text: e.policyText || (restaurant?.guarantee ? guaranteePolicyText(restaurant.guarantee, guests) : ""),
        });
        queryClient.invalidateQueries({ queryKey: ["open-hours", slug] });
        toast({ title: t("booking.cardRequested"), description: e.message });
        return;
      }
      if (e.code === "slot_unavailable") {
        setSelectedSlot(null);
        goTo("pick");
        refetchSlots();
      }
      toast({ title: t("common.error"), description: e.message, variant: "destructive" });
    },
  });

  // ── Restaurant introuvable ──
  if (restaurantError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5 py-10">
        <div className="max-w-sm space-y-3 text-center">
          <SearchX className="mx-auto h-8 w-8 text-muted-foreground" strokeWidth={1.25} />
          <h1 className="text-lg font-medium">{t("booking.restaurantNotFound")}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{restaurantError.message}</p>
        </div>
      </div>
    );
  }

  const longDate = date ? formatDate(date, { weekday: "long", day: "numeric", month: "long" }) : "";
  const shortDate = date ? formatDate(date, { weekday: "short", day: "numeric", month: "short" }) : "";
  const back = step === "details" ? () => goTo("pick") : undefined;
  const address = restaurant?.merchant.address;

  return (
    <BookingShell
      merchant={restaurant?.merchant}
      handicapAccess={restaurant?.merchant.handicap_access}
      onBack={back}
      aside={
        <>
          <RestaurantInfo merchant={restaurant?.merchant} handicapAccess={restaurant?.merchant.handicap_access}>
            <button type="button" className="group block w-full rounded-md text-left">
              <span className="flex items-start justify-between gap-2">
                <span className="text-xl font-medium leading-snug tracking-tight [overflow-wrap:anywhere]">
                  {restaurant?.merchant.business_name}
                </span>
                <ChevronDown
                  className="mt-1.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-soft group-data-[state=open]:rotate-180"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-muted-foreground">
                {address && [`${address.street_number} ${address.street}`.trim(), address.city].filter(Boolean).join(", ")}
              </span>
              <span className="sr-only">{t("restaurant.info")}</span>
            </button>
          </RestaurantInfo>
          {restaurant && (
            <dl className="mt-6">
              <RecapRow label={t("common.guests")} value={people(guests)} />
              <RecapRow label={t("stepper.date")} value={longDate} />
              <RecapRow label={t("stepper.time")} value={selectedSlot ?? t("booking.timeToChoose")} />
            </dl>
          )}
        </>
      }
    >
      <div className="flex items-center xwide:px-6 xwide:pt-4">
        {back && <BackButton onClick={back} className="-ml-3 hidden xwide:flex" />}
        <h2
          ref={heading}
          tabIndex={-1}
          className="sr-only text-lg font-medium tracking-tight outline-none focus-visible:ring-0 focus-visible:ring-offset-0 xwide:not-sr-only xwide:!py-2"
        >
          <Swap value={step === "pick" ? t("common.bookTable") : t("booking.yourDetails")} />
        </h2>
      </div>

      {restaurantLoading || !restaurant ? (
        <div className="grid gap-x-8 gap-y-5 px-5 py-[18px] wide:grid-cols-2 xwide:px-6" aria-busy="true">
          <div className="space-y-5">
            <Skeleton className="h-[74px] rounded-lg" />
            <Skeleton className="h-[86px] rounded-lg wide:h-60" />
          </div>
          <Skeleton className="h-36 rounded-lg" />
        </div>
      ) : (
        <div className="overflow-x-clip">
          <AnimatePresence mode="wait" custom={way} onExitComplete={() => window.scrollTo({ top: 0, behavior: "instant" })}>
            <motion.div key={step} custom={way} variants={stepMotion} initial="enter" animate="shown" exit="leave">
              {step === "pick" ? (
                <>
                  {existingWaitlistToken && (
                    <button
                      type="button"
                      onClick={() => navigate(embedPath(`/restaurant/${slug}/attente/${existingWaitlistToken}`))}
                      className="flex min-h-11 w-full items-center gap-3 border-b border-border px-5 py-2.5 text-left text-sm transition-colors hover:bg-secondary xwide:px-6"
                    >
                      <Hourglass className="h-[18px] w-[18px] shrink-0 text-muted-foreground" strokeWidth={1.5} />
                      <span className="min-w-0 flex-1">{t("booking.onWaitlist")}</span>
                      <span className="sr-only">{t("booking.seePosition")}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                    </button>
                  )}
                  <div className="px-5 pb-6 pt-[18px] xwide:px-6 xwide:pt-2">
                    <BookingPicker
                      restaurant={restaurant}
                      today={today}
                      guests={guests}
                      onGuests={handleGuests}
                      date={date}
                      onDate={handleDate}
                      availability={availability}
                      slot={selectedSlot}
                      onSlot={handleSlot}
                      searching={searching}
                    >
                      {/* Aucun créneau : proposer la liste d'attente */}
                      {date && !hasSlot && (
                        <div className="animate-rise space-y-3">
                          <p className="text-sm leading-relaxed text-muted-foreground">{t("booking.fullDay")}</p>
                          <Button variant="outline" className="w-full" onClick={() => setWaitlistOpen(true)}>
                            {t("waitlist.join")}
                          </Button>
                        </div>
                      )}
                    </BookingPicker>
                  </div>
                  <FindBooking slug={slug} />
                </>
              ) : (
                <div className="space-y-[18px] px-5 pb-6 pt-[18px] xwide:px-6 xwide:pt-2">
                  <div className="flex min-h-5 items-center justify-between gap-3 xwide:hidden">
                    <p className="text-[15px] font-medium">
                      {t("booking.summary", { people: people(guests), date: shortDate, time: selectedSlot ?? "" })}
                    </p>
                    <TextButton onClick={() => goTo("pick")}>{t("reservation.modify")}</TextButton>
                  </div>
                  <BookingForm
                    onSubmit={(data) => createMutation.mutate(data)}
                    isSubmitting={createMutation.isPending}
                    defaultValues={draft.current}
                    onDraft={(values) => {
                      draft.current = values;
                    }}
                    guaranteePolicy={guaranteePolicy}
                  />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      <WaitlistSheet slug={slug} partySize={guests} open={waitlistOpen} onOpenChange={setWaitlistOpen} />
    </BookingShell>
  );
}

function RecapRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-foreground/10 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 min-h-6 text-base font-medium">
        <Swap value={value} />
      </dd>
    </div>
  );
}
