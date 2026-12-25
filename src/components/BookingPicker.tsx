import { useMemo, useRef, useState } from "react";
import { DatePicker } from "@/components/DatePicker";
import { GuestSelector } from "@/components/GuestSelector";
import { SmoothHeight } from "@/components/Motion";
import { TextButton } from "@/components/TextButton";
import { TimeSlotSelector } from "@/components/TimeSlotSelector";
import { Skeleton } from "@/components/ui/skeleton";
import type { useAvailability } from "@/hooks/use-availability";
import { t } from "@/i18n";
import type { RestaurantInfo } from "@/lib/api";
import { groupServices, openService, restaurantNow, sameDay, type ServiceName } from "@/lib/days";
import { cn } from "@/lib/utils";

interface BookingPickerProps {
  restaurant: RestaurantInfo;
  today: Date;
  guests: number;
  onGuests: (n: number) => void;
  date?: Date;
  onDate: (day: Date) => void;
  availability: ReturnType<typeof useAvailability>;
  slot: string | null;
  onSlot: (time: string) => void;
  /** Horaire affiché même indisponible (celui de la réservation modifiée) */
  keep?: string | null;
  /** Recherche du premier jour libre en cours : pas encore d'horaires à montrer */
  searching?: boolean;
  /** Une seule colonne, quelle que soit la largeur */
  compact?: boolean;
  /** Sous les horaires (liste d'attente) */
  children?: React.ReactNode;
}

/** Convives, jour et horaire sur un seul écran (création et modification). */
export function BookingPicker({
  restaurant,
  today,
  guests,
  onGuests,
  date,
  onDate,
  availability,
  slot,
  onSlot,
  keep,
  searching,
  compact,
  children,
}: BookingPickerProps) {
  const { data: slots, error, refetch, isPlaceholderData, isFetching } = availability;
  const timezone = restaurant.merchant.timezone;
  const services = useMemo(
    () =>
      slots &&
      groupServices(slots, {
        nowMinutes: sameDay(date, today) ? restaurantNow(timezone).minutes : undefined,
        keep,
      }),
    [slots, date, today, timezone, keep]
  );

  // Service déroulé, gardé quand le jour ou le nombre de convives change (ses
  // horaires viennent d'être regardés) ; tout replié ne vaut que pour ce jour.
  const [wanted, setWanted] = useState<ServiceName | null | undefined>(undefined);
  const open = openService(services ?? [], wanted, slot);
  const keepOpen = () => setWanted(wanted || open || undefined);

  // Les horaires se posent à nouveau quand ils répondent à un autre choix, pas
  // quand les mêmes sont relus.
  const shownFor = useRef("");
  if (!isPlaceholderData) shownFor.current = `${date?.toDateString()}|${guests}`;

  return (
    <div className={cn("grid gap-x-8 gap-y-5", !compact && "wide:grid-cols-2")}>
      <div className="min-w-0 space-y-5">
        <GuestSelector
          value={guests}
          onChange={(n) => {
            keepOpen();
            onGuests(n);
          }}
          min={restaurant.minimumPartySize}
          max={restaurant.maximumPartySize}
          phone={restaurant.merchant.phone}
        />
        <DatePicker
          value={date}
          onChange={(day) => {
            keepOpen();
            onDate(day);
          }}
          restaurant={restaurant}
          today={today}
          compact={compact}
        />
      </div>
      <SmoothHeight className="min-w-0 space-y-4">
        {error ? (
          <div role="alert" className="space-y-2 py-2">
            <p className="text-sm text-muted-foreground">{error.message}</p>
            <TextButton onClick={() => refetch()} disabled={isFetching} className="my-0">
              {t("common.retry")}
            </TextButton>
          </div>
        ) : services && !searching ? (
          <TimeSlotSelector
            key={shownFor.current}
            services={services}
            open={open}
            onOpen={setWanted}
            selected={slot}
            onSelect={onSlot}
            stale={isPlaceholderData}
          />
        ) : date ? (
          <div className="space-y-3.5 rounded-lg border border-border px-3.5 pb-3.5 pt-4" aria-busy="true">
            <Skeleton className="h-5 w-14" />
            <div className="grid grid-cols-4 gap-2">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-11 rounded-lg" />
              ))}
            </div>
          </div>
        ) : (
          <p className="animate-fade py-2 text-sm text-muted-foreground">{t("slots.none")}</p>
        )}
        {!error && !isPlaceholderData && !searching && children}
      </SmoothHeight>
    </div>
  );
}
