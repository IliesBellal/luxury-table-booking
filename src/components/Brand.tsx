import { t } from "@/i18n";
import { embedContext } from "@/lib/embed";
import { cn } from "@/lib/utils";

const MARK = "url(/logo-welloresto-mark-blanc.svg) center / contain no-repeat";

/** Lien welloresto.fr tracé : emplacement (utm_content), restaurant (utm_campaign). */
function welloRestoUrl(content: string, slug?: string): string {
  const url = new URL("https://welloresto.fr/");
  url.searchParams.set("utm_source", "reservation");
  url.searchParams.set("utm_medium", "powered_by");
  if (slug) url.searchParams.set("utm_campaign", slug);
  url.searchParams.set("utm_content", content);
  return url.toString();
}

/** Mention « Propulsé par WelloResto », comme sur ScanNOrder. */
export function PoweredBy({
  slug,
  pitch,
  className,
}: {
  slug?: string;
  /** Accroche pour les restaurateurs (jamais sur le site d'un restaurant) */
  pitch?: boolean;
  className?: string;
}) {
  const { embedded, inline } = embedContext();
  const placement = inline ? "inline" : embedded ? "widget" : "page";
  const link = "transition-colors duration-200 hover:text-foreground";
  return (
    <div className={cn("flex flex-col items-center gap-1 pb-3 pt-1 text-xs text-muted-foreground", className)}>
      <a
        href={welloRestoUrl(placement, slug)}
        target="_blank"
        rel="noopener"
        className={cn("inline-flex items-center gap-1 py-1.5", link)}
      >
        <span>{t("brand.poweredBy")}</span>
        <span className="inline-flex items-center font-semibold">
          {/* SVG blanc utilisé en masque : prend la couleur du texte */}
          <span aria-hidden="true" className="-ml-0.5 h-5 w-6 bg-current" style={{ mask: MARK, WebkitMask: MARK }} />
          WelloResto
        </span>
      </a>
      {pitch && !embedded && (
        <a
          href={welloRestoUrl(`${placement}_pitch`, slug)}
          target="_blank"
          rel="noopener"
          className={cn("py-1 underline-offset-2 hover:underline", link)}
        >
          {t("brand.pitch")}
        </a>
      )}
    </div>
  );
}

/**
 * Chargement WelloResto (logo et nom, reflet gris). Styles « wr-splash » dans
 * index.html, partagés avec l'écran affiché avant React ; le widget en a une
 * copie, affichée pendant l'arrivée du parcours (src/widget/widget.ts).
 */
export function BrandSplash({ label, block }: { label?: string; block?: boolean }) {
  return (
    <div className={cn("wr-splash", block && "wr-splash--block")} role="status" aria-label={label ?? t("common.loading")}>
      <div className="wr-splash__logo" aria-hidden="true" />
      <p className="wr-splash__name" aria-hidden="true">
        WelloResto
      </p>
      {label && <p className="wr-splash__label">{label}</p>}
    </div>
  );
}
