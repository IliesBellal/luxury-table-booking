import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Pill, SmoothHeight, Swap } from "@/components/Motion";
import { TextButton } from "@/components/TextButton";
import { people, t } from "@/i18n";
import { tx } from "@/i18n/rich";
import { cn } from "@/lib/utils";

interface GuestSelectorProps {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  /** Téléphone du restaurant, pour les groupes plus grands */
  phone?: string;
}

/** Au-delà, la dernière case ouvre un compteur. */
const CELLS = 8;

/** Nombre de convives : un appui par valeur, compteur pour les grands groupes. */
export function GuestSelector({ value, onChange, min = 1, max = 10, phone }: GuestSelectorProps) {
  const [showContact, setShowContact] = useState(false);
  const overflow = max - min + 1 > CELLS;
  const last = overflow ? min + CELLS - 2 : max;
  const counting = overflow && value > last;
  const cells = Math.max(0, last - min + 1) + (overflow ? 1 : 0);

  return (
    <div role="group" aria-label={t("common.guestCount")}>
      <SmoothHeight className="space-y-2">
        <div className="flex min-h-5 items-center justify-between">
          <span className="text-[13px] text-muted-foreground">{t("guests.label")}</span>
          <TextButton onClick={() => setShowContact((v) => !v)} aria-expanded={showContact}>
            {t("guests.moreThan", { max })}
          </TextButton>
        </div>

        {counting ? (
          <div className="flex h-[46px] animate-fade items-center justify-between rounded-[10px] border border-input">
            <StepButton label={t("guests.fewer")} onClick={() => onChange(value - 1)}>
              <Minus className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </StepButton>
            <span className="text-[15px] font-medium tabular-nums" aria-live="polite">
              <Swap value={people(value)} />
            </span>
            <StepButton label={t("guests.more")} disabled={value >= max} onClick={() => onChange(value + 1)}>
              <Plus className="h-[18px] w-[18px]" strokeWidth={1.5} />
            </StepButton>
          </div>
        ) : (
          <div className="relative isolate flex animate-fade overflow-hidden rounded-[10px] border border-input">
            {value >= min && (
              <Pill className="h-full" style={{ width: `${100 / cells}%`, transform: `translateX(${(value - min) * 100}%)` }} />
            )}
            {Array.from({ length: Math.max(0, last - min + 1) }, (_, i) => min + i).map((n, i) => (
              <button
                key={n}
                type="button"
                aria-pressed={n === value}
                aria-label={people(n)}
                onClick={() => onChange(n)}
                className={cn(cell, i === 0 && "border-transparent", n === value ? selected : "hover:bg-secondary/70")}
              >
                {n}
              </button>
            ))}
            {overflow && (
              <button
                type="button"
                aria-label={t("guests.more")}
                onClick={() => onChange(last + 1)}
                className={cn(cell, "hover:bg-secondary/70")}
              >
                {last + 1}+
              </button>
            )}
          </div>
        )}

        {showContact && (
          <p className="animate-rise text-[13px] leading-relaxed text-muted-foreground">
            {phone
              ? tx("guests.callUs", {
                  max: String(max),
                  phone: (
                    <a href={`tel:${phone}`} className="whitespace-nowrap font-medium text-foreground underline underline-offset-4">
                      {phone}
                    </a>
                  ),
                })
              : t("booking.largeGroups", { max })}
          </p>
        )}
      </SmoothHeight>
    </div>
  );
}

const cell =
  "h-11 min-w-0 flex-1 border-l border-border text-[15px] font-medium tabular-nums transition-colors duration-200 focus-visible:relative focus-visible:z-10 focus-visible:ring-inset focus-visible:ring-offset-0";
const selected = "border-transparent text-primary-foreground";

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-12 items-center justify-center transition duration-200 ease-soft active:scale-90 disabled:opacity-30"
    >
      {children}
    </button>
  );
}
