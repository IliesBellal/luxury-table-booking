import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Pill, SmoothHeight } from "@/components/Motion";
import { TextButton } from "@/components/TextButton";
import { useLayout } from "@/hooks/use-layout";
import { formatDate, t } from "@/i18n";
import type { RestaurantInfo } from "@/lib/api";
import { addDays, daysBetween, isBookable, lastDay, sameDay, startOfWeek } from "@/lib/days";
import { cn } from "@/lib/utils";

interface DatePickerProps {
  value?: Date;
  onChange: (day: Date) => void;
  restaurant: RestaurantInfo;
  today: Date;
  /** Une seule colonne, quelle que soit la largeur (feuille de modification) */
  compact?: boolean;
}

/**
 * Jour de la réservation : une semaine sur téléphone (calendrier à la
 * demande), le calendrier dès qu'il y a la place. Le calendrier commence à la
 * semaine en cours : aucune semaine passée ne prend de place.
 */
export function DatePicker({ value, onChange, restaurant, today, compact }: DatePickerProps) {
  const { wide, low } = useLayout();
  const [expanded, setExpanded] = useState(false);
  const always = wide && !low && !compact;
  const calendar = always || expanded;

  return (
    <div role="group" aria-label={t("stepper.date")}>
      <SmoothHeight className="space-y-2">
        {!always && (
          <div className="flex min-h-5 items-center justify-between">
            <span className="text-[13px] text-muted-foreground">{t("stepper.date")}</span>
            <TextButton onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
              {expanded ? t("calendar.showWeek") : t("calendar.showCalendar")}
            </TextButton>
          </div>
        )}
        {calendar ? (
          <Weeks
            key={low ? "low" : "full"}
            count={low ? 2 : 5}
            value={value}
            restaurant={restaurant}
            today={today}
            onChange={(day) => {
              setExpanded(false);
              onChange(day);
            }}
          />
        ) : (
          <Strip value={value} restaurant={restaurant} today={today} onChange={onChange} />
        )}
      </SmoothHeight>
    </div>
  );
}

type PartProps = Omit<DatePickerProps, "compact">;

const longDay = (day: Date) => formatDate(day, { weekday: "long", day: "numeric", month: "long" });

/** Sept jours : à partir d'aujourd'hui, ou autour du jour choisi s'il est plus loin. */
function Strip({ value, onChange, restaurant, today }: PartProps) {
  const from = value && daysBetween(today, value) > 6 ? addDays(value, -3) : today;
  const picked = value ? daysBetween(from, value) : -1;
  return (
    <div className="relative isolate grid animate-rise grid-cols-7 gap-0.5">
      {picked >= 0 && picked < 7 && (
        <Pill
          className="h-full rounded-[10px]"
          style={{ width: "calc((100% - 12px) / 7)", transform: `translateX(calc(${picked} * (100% + 2px)))` }}
        />
      )}
      {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((day) => {
        const open = isBookable(day, restaurant, today);
        const active = sameDay(day, value);
        return (
          <button
            key={day.toDateString()}
            type="button"
            disabled={!open}
            aria-pressed={active}
            aria-label={longDay(day)}
            onClick={() => onChange(day)}
            className={cn(
              "flex h-[58px] min-w-0 flex-col items-center justify-center gap-[3px] rounded-[10px] transition-colors duration-200",
              active ? "text-primary-foreground" : open ? "hover:bg-secondary/70" : "text-muted-foreground/60"
            )}
          >
            <span className={cn("text-xs transition-colors duration-200", open && !active && "text-muted-foreground")}>
              {sameDay(day, today) ? t("calendar.today") : formatDate(day, { weekday: "short" })}
            </span>
            <span className="text-[17px] font-medium leading-tight tabular-nums">{day.getDate()}</span>
          </button>
        );
      })}
    </div>
  );
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function Weeks({ value, onChange, restaurant, today, count }: PartProps & { count: number }) {
  const start = useMemo(() => startOfWeek(today), [today]);
  const span = count * 7;
  const lastPage = Math.max(0, Math.floor(daysBetween(start, lastDay(restaurant, today)) / span));
  const [page, setPage] = useState(() =>
    value ? Math.min(lastPage, Math.max(0, Math.floor(daysBetween(start, value) / span))) : 0
  );
  // Sens du changement de page ; vide à l'ouverture
  const [turn, setTurn] = useState("");
  const goTo = (next: number) => {
    setTurn(next > page ? "animate-slide-next" : "animate-slide-prev");
    setPage(next);
  };
  const from = addDays(start, page * span);
  const picked = value ? daysBetween(from, value) : -1;
  const days = Array.from({ length: span }, (_, i) => addDays(from, i));
  const firstShown = page === 0 ? today : from;
  const lastShown = days[span - 1];
  const caption =
    firstShown.getMonth() === lastShown.getMonth()
      ? formatDate(firstShown, { month: "long", year: "numeric" })
      : t("calendar.months", {
          from: formatDate(firstShown, { month: "long" }),
          to: formatDate(lastShown, { month: "long" }),
        });

  return (
    <div className="animate-rise space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[15px] font-medium" aria-live="polite">
          <span key={caption} className={cn("inline-block", turn)}>
            {capitalize(caption)}
          </span>
        </span>
        <div className="-mr-3 flex">
          <ArrowButton label={t("calendar.previousWeeks")} disabled={page === 0} onClick={() => goTo(page - 1)}>
            <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
          </ArrowButton>
          <ArrowButton label={t("calendar.nextWeeks")} disabled={page >= lastPage} onClick={() => goTo(page + 1)}>
            <ChevronRight className="h-5 w-5" strokeWidth={1.5} />
          </ArrowButton>
        </div>
      </div>
      <div className="grid grid-cols-7">
        {days.slice(0, 7).map((day) => (
          <span key={day.getDay()} aria-hidden="true" className="pb-1.5 text-center text-xs text-muted-foreground">
            {formatDate(day, { weekday: "short" }).slice(0, 2)}
          </span>
        ))}
      </div>
      <div key={page} className={cn("relative isolate !mt-0 grid grid-cols-7", turn)}>
        {picked >= 0 && picked < span && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 -z-10 flex h-[42px] w-[calc(100%/7)] items-center justify-center transition-transform duration-300 ease-soft"
            style={{ transform: `translate(${(picked % 7) * 100}%, ${Math.floor(picked / 7) * 100}%)` }}
          >
            <span className="wr-picked h-[38px] w-full max-w-[38px] animate-pop rounded-[10px]" />
          </span>
        )}
        {days.map((day) => {
          const open = isBookable(day, restaurant, today);
          const active = sameDay(day, value);
          return (
            <button
              key={day.toDateString()}
              type="button"
              name="day"
              disabled={!open}
              aria-pressed={active}
              aria-label={longDay(day)}
              onClick={() => onChange(day)}
              className="group relative flex h-[42px] items-center justify-center rounded-[10px]"
            >
              {day.getDate() === 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute inset-x-0 top-[3px] z-10 text-center text-[10px] leading-none",
                    active ? "text-primary-foreground" : "text-muted-foreground"
                  )}
                >
                  {formatDate(day, { month: "short" })}
                </span>
              )}
              <span
                className={cn(
                  "flex h-[38px] w-full max-w-[38px] items-center justify-center rounded-[10px] text-sm tabular-nums transition-colors duration-200",
                  active
                    ? "font-medium text-primary-foreground"
                    : open
                      ? "group-hover:bg-secondary/70"
                      : "text-muted-foreground/60",
                  !active && sameDay(day, today) && "font-medium ring-1 ring-inset ring-foreground/25"
                )}
              >
                {day.getDate()}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ArrowButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground transition duration-200 ease-soft hover:text-foreground active:scale-90 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
