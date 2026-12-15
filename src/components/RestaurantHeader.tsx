import { Accessibility, Info, MapPin, Phone, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerTrigger,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, t } from "@/i18n";
import type { Merchant, MerchantPublic } from "@/lib/api";
import { cn } from "@/lib/utils";

interface RestaurantHeaderProps {
  merchant?: (Merchant | MerchantPublic) & { open_hours?: Record<string, string> };
  handicapAccess?: boolean;
  /** Parcours dans le widget : en-tête réduit */
  compact?: boolean;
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

export function RestaurantHeader({ merchant, handicapAccess, compact }: RestaurantHeaderProps) {
  const logoSize = compact ? "h-9 w-9" : "h-12 w-12";
  if (!merchant) {
    return (
      <div className="flex items-center gap-3 px-1">
        <Skeleton className={cn(logoSize, "rounded-full")} />
        <Skeleton className="h-5 w-40" />
      </div>
    );
  }

  const openHours = merchant.open_hours;

  return (
    <div className="flex items-center justify-between px-1">
      <div className="flex items-center gap-3 min-w-0">
        {merchant.logo_url ? (
          <img
            src={merchant.logo_url}
            alt={merchant.business_name}
            className={cn(logoSize, "rounded-full object-cover ring-2 ring-border shrink-0")}
          />
        ) : (
          <div
            className={cn(
              logoSize,
              "flex shrink-0 items-center justify-center rounded-full bg-secondary font-bold text-foreground ring-2 ring-border",
              compact ? "text-base" : "text-lg"
            )}
          >
            {merchant.business_name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h1 className={cn("truncate font-bold tracking-tight text-foreground", compact ? "text-base" : "text-lg")}>
            {merchant.business_name}
          </h1>
          <p className="truncate text-xs text-muted-foreground">
            {merchant.address.city ? merchant.address.city : ""}
          </p>
        </div>
      </div>

      <Drawer>
        <DrawerTrigger asChild>
          <Button variant="ghost" size="icon" className="text-muted-foreground shrink-0" aria-label={t("restaurant.info")}>
            <Info className="h-5 w-5" />
          </Button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader>
            <DrawerTitle>{merchant.business_name}</DrawerTitle>
            <DrawerDescription>{t("restaurant.info")}</DrawerDescription>
          </DrawerHeader>
          <div className="space-y-4 px-4 pb-8">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
              <p className="text-sm text-foreground">
                {merchant.address.street_number} {merchant.address.street}
                <br />
                {merchant.address.zip_code} {merchant.address.city}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="h-5 w-5 shrink-0 text-muted-foreground" />
              <a
                href={`tel:${merchant.phone}`}
                className="text-sm font-medium text-foreground underline-offset-2 hover:underline"
              >
                {merchant.phone}
              </a>
            </div>
            {handicapAccess && (
              <div className="flex items-center gap-3">
                <Accessibility className="h-5 w-5 shrink-0 text-muted-foreground" />
                <p className="text-sm text-foreground">{t("restaurant.accessibility")}</p>
              </div>
            )}
            {openHours && (
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <div className="space-y-1">
                  {WEEK_ORDER.map((day, index) => ({ day, index }))
                    .filter(({ day }) => openHours[day])
                    .map(({ day, index }) => (
                    <p key={day} className="text-sm text-foreground">
                      <span className="font-medium">{dayName(index)}</span>{" "}
                      <span className="text-muted-foreground">{openHours[day]}</span>
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
