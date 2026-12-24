import { t } from "@/i18n";
import type { Service } from "@/lib/days";
import { cn } from "@/lib/utils";

interface TimeSlotSelectorProps {
  services: Service[];
  selected: string | null;
  onSelect: (time: string) => void;
  /** Créneaux du choix précédent, en attendant les nouveaux */
  stale?: boolean;
}

/** Horaires réservables, par service ; un service sans horaire est « complet ». */
export function TimeSlotSelector({ services, selected, onSelect, stale }: TimeSlotSelectorProps) {
  if (services.length === 0) {
    return <p className="py-2 text-sm text-muted-foreground">{t("slots.none")}</p>;
  }
  let shown = 0;
  return (
    <div className={cn("space-y-4 transition-opacity duration-200", stale && "opacity-40")} aria-busy={stale}>
      {services.map(({ name, slots }) => (
        <div key={name} role="group" aria-label={t(`service.${name}`)} className="space-y-2">
          <div className="flex min-h-5 items-center justify-between text-[13px] text-muted-foreground">
            <span className="animate-fade">{t(`service.${name}`)}</span>
            {slots.length === 0 && <span className="animate-fade">{t("service.full")}</span>}
          </div>
          {slots.length > 0 && (
            <div className="grid grid-cols-4 gap-2">
              {slots.map(({ time }) => (
                <button
                  key={time}
                  type="button"
                  disabled={stale}
                  aria-pressed={time === selected}
                  onClick={() => onSelect(time)}
                  // Les horaires se posent l'un après l'autre, 0,2 s au plus en tout
                  style={{ animationDelay: `${Math.min(shown++ * 18, 200)}ms` }}
                  className={cn(
                    "h-11 animate-rise rounded-md border text-sm font-medium tabular-nums transition duration-300 ease-soft active:scale-95",
                    time === selected
                      ? "wr-picked border-primary"
                      : "border-input bg-card hover:border-foreground/60"
                  )}
                >
                  {time}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
