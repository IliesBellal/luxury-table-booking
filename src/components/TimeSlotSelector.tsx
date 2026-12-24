import { useId, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { useGlide } from "@/hooks/use-glide";
import { t, tp } from "@/i18n";
import type { Service, ServiceName } from "@/lib/days";
import { cn } from "@/lib/utils";

interface TimeSlotSelectorProps {
  services: Service[];
  /** Service déroulé (un seul à la fois) ; null : tous repliés */
  open: ServiceName | null;
  onOpen: (name: ServiceName | null) => void;
  selected: string | null;
  onSelect: (time: string) => void;
  /** Créneaux du choix précédent, en attendant les nouveaux */
  stale?: boolean;
}

/**
 * Horaires réservables, par service déroulable ; un service sans horaire est
 * « complet ». Un service seul reste déroulé : rien à replier.
 */
export function TimeSlotSelector({ services, open, onOpen, selected, onSelect, stale }: TimeSlotSelectorProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  useGlide(list);

  if (services.length === 0) {
    return <p className="py-2 text-sm text-muted-foreground">{t("slots.none")}</p>;
  }
  const foldable = services.filter((s) => s.slots.length > 0).length > 1;

  return (
    <div
      ref={list}
      className={cn("-mt-2.5 transition-opacity duration-200", stale && "opacity-40")}
      aria-busy={stale}
    >
      {services.map(({ name, slots }) => {
        const label = t(`service.${name}`);
        const shown = slots.length > 0 && (!foldable || open === name);
        const count = <span className="text-[13px] text-muted-foreground">{tp("slots.count", slots.length)}</span>;
        const header = "flex min-h-11 w-full items-center gap-2 text-left text-[15px] font-medium";
        return (
          <div key={name} role="group" aria-label={label} className="border-b border-border bg-card last:border-b-0">
            {slots.length > 0 && foldable ? (
              <button
                type="button"
                aria-expanded={shown}
                aria-controls={shown ? `${id}-${name}` : undefined}
                onClick={() => onOpen(shown ? null : name)}
                className={cn(header, "group rounded-md focus-visible:ring-inset focus-visible:ring-offset-0")}
              >
                <span className="flex-1">{label}</span>
                {count}
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-muted-foreground transition duration-300 ease-soft group-hover:text-foreground",
                    shown && "rotate-180"
                  )}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            ) : (
              <div className={cn(header, slots.length === 0 && "text-muted-foreground")}>
                <span className="flex-1">{label}</span>
                {slots.length === 0 ? <span className="text-[13px] font-normal">{t("service.full")}</span> : count}
              </div>
            )}
            {shown && (
              <div id={`${id}-${name}`} className="grid grid-cols-4 gap-2 pb-3.5 pt-0.5">
                {slots.map(({ time }, i) => (
                  <button
                    key={time}
                    type="button"
                    disabled={stale}
                    aria-pressed={time === selected}
                    onClick={() => onSelect(time)}
                    // Les horaires se posent l'un après l'autre, 0,2 s au plus en tout
                    style={{ animationDelay: `${Math.min(i * 18, 200)}ms` }}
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
        );
      })}
    </div>
  );
}
