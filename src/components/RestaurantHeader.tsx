import { Accessibility, ChevronDown, ChevronLeft, Clock, MapPin, Phone } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, t } from "@/i18n";
import type { Merchant, MerchantPublic } from "@/lib/api";
import { embedContext } from "@/lib/embed";
import { cn } from "@/lib/utils";

type AnyMerchant = (Merchant | MerchantPublic) & { open_hours?: Record<string, string> };

interface RestaurantHeaderProps {
  merchant?: AnyMerchant;
  handicapAccess?: boolean;
  onBack?: () => void;
  className?: string;
}

// Clés des horaires renvoyés par l'API (open_hours), du lundi au dimanche ;
// le nom du jour affiché vient d'Intl, dans la langue du parcours.
const WEEK_ORDER = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** Nom du jour (0 = lundi), « Lundi » en français. */
function dayName(index: number): string {
  // 2024-01-01 était un lundi.
  const name = formatDate(new Date(2024, 0, 1 + index), { weekday: "long" });
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function BackButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("common.back")}
      className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition duration-200 ease-soft hover:text-foreground active:scale-90",
        className
      )}
    >
      <ChevronLeft className="h-5 w-5" strokeWidth={1.5} />
    </button>
  );
}

/** Barre du haut ; la fenêtre du widget pose son bouton « Fermer » à droite. */
export function RestaurantHeader({ merchant, handicapAccess, onBack, className }: RestaurantHeaderProps) {
  const { embedded, inline } = embedContext();
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-14 items-center gap-2.5 rounded-t-[inherit] border-b border-border bg-card pl-5",
        embedded && !inline ? "pr-14" : "pr-5",
        className
      )}
    >
      {onBack ? <BackButton onClick={onBack} className="-ml-3.5 -mr-2" /> : <Logo merchant={merchant} />}
      <RestaurantInfo merchant={merchant} handicapAccess={handicapAccess}>
        {merchant && (
          <button type="button" className="group -my-2 flex min-w-0 items-center gap-2 rounded-md py-2 text-left">
            <h1 className="truncate text-[15px] font-medium">{merchant.business_name}</h1>
            <span className="hidden shrink-0 text-[13px] text-muted-foreground min-[360px]:inline">
              {merchant.address.city}
            </span>
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 ease-soft group-data-[state=open]:rotate-180"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span className="sr-only">{t("restaurant.info")}</span>
          </button>
        )}
      </RestaurantInfo>
    </header>
  );
}

function Logo({ merchant }: { merchant?: AnyMerchant }) {
  if (!merchant) return <Skeleton className="h-7 w-7 shrink-0 rounded-full" />;
  if (merchant.logo_url) {
    return (
      <img src={merchant.logo_url} alt="" className="h-7 w-7 shrink-0 rounded-full animate-fade object-cover ring-1 ring-border" />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-medium ring-1 ring-input"
    >
      {merchant.business_name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Adresse, téléphone et horaires ; l'enfant est le bouton qui les ouvre. */
export function RestaurantInfo({
  merchant,
  handicapAccess,
  children,
}: {
  merchant?: AnyMerchant;
  handicapAccess?: boolean;
  children: React.ReactNode;
}) {
  if (!merchant) return <Skeleton className="h-4 w-32" />;
  const openHours = merchant.open_hours;
  const icon = "h-[18px] w-[18px] shrink-0 text-muted-foreground";

  return (
    <Drawer shouldScaleBackground={false}>
      <DrawerTrigger asChild>{children}</DrawerTrigger>
      <DrawerContent className="mx-auto max-h-[calc(100%-56px)] max-w-[480px]">
        <DrawerHeader className="px-5 text-left">
          <DrawerTitle className="text-[17px] font-medium">{merchant.business_name}</DrawerTitle>
          <DrawerDescription className="sr-only">{t("restaurant.info")}</DrawerDescription>
        </DrawerHeader>
        <div className="space-y-4 overflow-y-auto px-5 pb-8 text-sm">
          <div className="flex items-start gap-3">
            <MapPin className={cn(icon, "mt-0.5")} strokeWidth={1.5} />
            <p className="leading-relaxed">
              {merchant.address.street_number} {merchant.address.street}
              <br />
              {merchant.address.zip_code} {merchant.address.city}
            </p>
          </div>
          {merchant.phone && (
            <div className="flex items-center gap-3">
              <Phone className={icon} strokeWidth={1.5} />
              <a href={`tel:${merchant.phone}`} className="-my-3 py-3 underline decoration-foreground/30 underline-offset-4">
                {merchant.phone}
              </a>
            </div>
          )}
          {handicapAccess && (
            <div className="flex items-center gap-3">
              <Accessibility className={icon} strokeWidth={1.5} />
              <p>{t("restaurant.accessibility")}</p>
            </div>
          )}
          {openHours && (
            <div className="flex items-start gap-3">
              <Clock className={cn(icon, "mt-0.5")} strokeWidth={1.5} />
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                {WEEK_ORDER.map((day, index) => ({ day, index }))
                  .filter(({ day }) => openHours[day])
                  .map(({ day, index }) => (
                    <div key={day} className="contents">
                      <dt>{dayName(index)}</dt>
                      <dd className="text-muted-foreground">{openHours[day]}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
