import { AnimatedCheck } from "@/components/AnimatedCheck";
import { cn } from "@/lib/utils";

/** Où en est la réservation ou l'attente : icône, titre, explication. */
export function StatusHeading({
  icon: Icon,
  iconClass,
  title,
  text,
  celebrate,
}: {
  icon: React.ElementType;
  iconClass: string;
  title: string;
  text?: React.ReactNode;
  /** Coche dessinée progressivement, à la place de l'icône */
  celebrate?: boolean;
}) {
  return (
    <div className="space-y-4">
      {celebrate ? (
        <AnimatedCheck className={cn("h-11 w-11", iconClass)} />
      ) : (
        <span className={cn("flex h-11 w-11 animate-pop items-center justify-center rounded-full border border-current", iconClass)}>
          <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </span>
      )}
      <div className="space-y-1.5">
        <h2 key={title} className="animate-rise text-[22px] font-medium leading-tight tracking-tight">{title}</h2>
        {text && <p className="animate-rise text-[15px] [animation-delay:60ms] leading-relaxed text-muted-foreground">{text}</p>}
      </div>
    </div>
  );
}

/** Informations en lignes : libellé à gauche, valeur à droite. */
export function DetailList({ children }: { children: React.ReactNode }) {
  return <dl className="divide-y divide-border border-y border-border text-sm">{children}</dl>;
}

export function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
