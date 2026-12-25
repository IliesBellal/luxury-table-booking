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
 * Horaires réservables, par service déroulable. Une carte bordée se touche ; un
 * service complet, ou seul à avoir des horaires (rien à replier), n'en est pas une.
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
      className={cn("space-y-2 transition-opacity duration-200", stale && "opacity-40")}
      aria-busy={stale}
    >
      {services.map(({ name, slots }) => {
        const label = t(`service.${name}`);
        const shown = slots.length > 0 && (!foldable || open === name);
        const count = <span className="text-[13px] text-muted-foreground">{tp("slots.count", slots.length)}</span>;
        const header = "flex w-full items-center gap-2.5 text-left text-[15px] font-medium";
        const card = slots.length > 0 && foldable;
        return (
          <div
            key={name}
            role="group"
            aria-label={label}
            className={cn(
              card && "rounded-lg border bg-card transition-colors duration-200",
              card && (shown ? "border-foreground/40" : "border-input shadow-sm hover:border-foreground/60")
            )}
          >
            {card ? (
              <button
                type="button"
                aria-expanded={shown}
                aria-controls={shown ? `${id}-${name}` : undefined}
                onClick={() => onOpen(shown ? null : name)}
                className={cn(header, "group min-h-[52px] rounded-lg pl-3.5 pr-3")}
              >
                <span className="flex-1">{label}</span>
                {count}
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary transition-colors duration-200 group-hover:bg-foreground/10"
                >
                  <ChevronDown
                    className={cn("h-4 w-4 transition-transform duration-300 ease-soft", shown && "rotate-180")}
                    strokeWidth={2}
                  />
                </span>
              </button>
            ) : (
              <div
                className={cn(
                  header,
                  slots.length === 0 ? "min-h-11 rounded-lg bg-secondary/60 px-3.5 text-muted-foreground" : "min-h-9"
                )}
              >
                <span className="flex-1">{label}</span>
                {slots.length === 0 ? <span className="text-[13px] font-normal">{t("service.full")}</span> : count}
              </div>
            )}
            {shown && (
              <div id={`${id}-${name}`} className={cn("grid grid-cols-4 gap-2 pt-0.5", card && "px-3.5 pb-3.5")}>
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
