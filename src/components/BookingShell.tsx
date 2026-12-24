import { PoweredBy } from "@/components/Brand";
import { RestaurantHeader } from "@/components/RestaurantHeader";
import { useSlug } from "@/hooks/use-restaurant";
import type { Merchant, MerchantPublic } from "@/lib/api";
import { embedContext } from "@/lib/embed";
import { cn } from "@/lib/utils";

interface BookingShellProps {
  merchant?: Merchant | MerchantPublic;
  handicapAccess?: boolean;
  onBack?: () => void;
  /** Colonne de gauche (récapitulatif) quand la place le permet */
  aside?: React.ReactNode;
  /** Accroche pour les restaurateurs sous la mention WelloResto */
  pitch?: boolean;
  children: React.ReactNode;
}

/**
 * Surface commune aux pages du parcours : pleine page sur téléphone et dans la
 * fenêtre du widget, carte centrée sur grand écran, encadré dans la page du
 * restaurant.
 */
export function BookingShell({ merchant, handicapAccess, onBack, aside, pitch, children }: BookingShellProps) {
  const { embedded, inline } = embedContext();
  const dialog = embedded && !inline;
  const slug = useSlug();
  return (
    <div
      className={cn(
        "min-h-screen animate-fade bg-background",
        inline && "bg-transparent",
        !embedded && (aside ? "xwide:bg-secondary xwide:px-6 xwide:py-10" : "wide:bg-secondary wide:px-6 wide:py-8")
      )}
    >
      <div
        className={cn(
          "mx-auto w-full bg-card",
          aside ? "xwide:flex xwide:min-h-[520px]" : !dialog && "max-w-[480px]",
          aside && (inline ? "max-w-[1040px]" : "max-w-[900px]"),
          inline && "rounded-xl border border-input",
          !embedded && (aside ? "xwide:rounded-2xl xwide:shadow-surface" : "wide:rounded-2xl wide:shadow-surface")
        )}
      >
        {aside && (
          <aside className="hidden w-[240px] shrink-0 rounded-l-[inherit] bg-primary/[0.06] p-6 xwide:block">{aside}</aside>
        )}
        <div className="min-w-0 flex-1 rounded-[inherit]">
          <RestaurantHeader
            merchant={merchant}
            handicapAccess={handicapAccess}
            onBack={onBack}
            className={cn(aside && "xwide:hidden")}
          />
          <div className={cn(!aside && "mx-auto max-w-[480px]")}>{children}</div>
          {/* Dans la page du restaurant : à l'intérieur du cadre, dont le fond est connu */}
          {inline && <PoweredBy slug={slug} />}
        </div>
      </div>
      {!inline && (
        <PoweredBy
          slug={slug}
          pitch={pitch}
          className={cn(!embedded && (aside ? "xwide:pt-5" : "wide:pt-5"))}
        />
      )}
    </div>
  );
}
