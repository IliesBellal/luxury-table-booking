import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Field, FieldGroup } from "@/components/FormFields";
import { SmoothHeight } from "@/components/Motion";
import { TextButton } from "@/components/TextButton";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { embedPath } from "@/lib/embed";
import { getRememberedBookings } from "@/lib/storage";

/**
 * « Vous avez déjà réservé ? » : réservations mémorisées sur cet appareil et
 * recherche par numéro.
 */
export function FindBooking({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [number, setNumber] = useState("");
  const remembered = useMemo(() => getRememberedBookings(slug), [slug]);

  function goTo(bookingNumber: string) {
    navigate(embedPath(`/restaurant/${slug}/booking/${encodeURIComponent(bookingNumber.trim())}`));
  }

  function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    if (number.trim()) goTo(number);
  }

  return (
    <SmoothHeight className="border-t border-border px-5 py-3 xwide:px-6">
      <div className="flex justify-center">
        <TextButton onClick={() => setOpen((v) => !v)} aria-expanded={open} className="my-0 text-muted-foreground">
          {t("find.title")}
        </TextButton>
      </div>
      {open && (
        <div className="mx-auto max-w-sm animate-rise space-y-4 pb-3 pt-2">
          {remembered.length > 0 && (
            <div>
              <p className="text-[13px] text-muted-foreground">{t("find.onDevice")}</p>
              {remembered.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => goTo(n)}
                  className="group flex h-11 w-full items-center justify-between border-b border-border text-sm tabular-nums tracking-wide transition-colors hover:border-foreground/40"
                >
                  {n}
                  <ChevronRight
                    className="h-4 w-4 text-muted-foreground transition-transform duration-200 ease-soft group-hover:translate-x-0.5"
                    strokeWidth={1.5}
                  />
                </button>
              ))}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex items-stretch gap-2">
              <div className="flex-1">
                <FieldGroup>
                  <Field
                    className="col-span-2"
                    label={t("find.number")}
                    placeholder={t("find.placeholder")}
                    value={number}
                    onValue={setNumber}
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={30}
                  />
                </FieldGroup>
              </div>
              <Button type="submit" variant="outline" className="h-auto" disabled={!number.trim()}>
                {t("find.open")}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("find.hint")}</p>
          </form>
        </div>
      )}
    </SmoothHeight>
  );
}
