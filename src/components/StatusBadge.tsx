import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import type { BookingStatus } from "@/lib/api";

// Libellés : status.<statut> dans le catalogue.
const config: Record<BookingStatus, { className: string; pulse?: boolean }> = {
  pending: {
    className: "bg-[hsl(45,93%,47%)]/15 text-[hsl(45,80%,25%)]",
    pulse: true,
  },
  confirmed: {
    className: "bg-[hsl(152,94%,39%)]/10 text-[hsl(152,94%,30%)]",
  },
  seated: {
    className: "bg-[hsl(210,90%,50%)]/10 text-[hsl(210,90%,38%)]",
  },
  completed: {
    className: "bg-secondary text-muted-foreground",
  },
  cancelled: {
    className: "bg-destructive/10 text-destructive",
  },
  no_show: {
    className: "bg-secondary text-muted-foreground",
  },
  denied: {
    className: "bg-destructive/10 text-destructive",
  },
  awaiting_guarantee: {
    className: "bg-[hsl(45,93%,47%)]/15 text-[hsl(45,80%,25%)]",
    pulse: true,
  },
};

interface StatusBadgeProps {
  status: BookingStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const known = status in config;
  const c = known ? config[status] : config.pending;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
        c.className,
        c.pulse && "animate-pulse"
      )}
    >
      {c.pulse && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {t(`status.${known ? status : "pending"}`)}
    </span>
  );
}
