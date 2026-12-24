import { forwardRef, useId } from "react";
import { cn } from "@/lib/utils";

/** Champs réunis dans un même cadre, séparés par un filet (grille à 2 colonnes). */
export function FieldGroup({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-input bg-border">{children}</div>
  );
}

type FieldProps = Omit<React.ComponentProps<"input">, "ref" | "onChange"> & {
  label: string;
  error?: string;
  onValue: (value: string) => void;
  /** Plusieurs lignes */
  multiline?: boolean;
  /** Placement dans la grille */
  className?: string;
};

/** Champ sans cadre propre ; texte de 16 px (en dessous, iOS agrandit la page). */
export const Field = forwardRef<HTMLInputElement | HTMLTextAreaElement, FieldProps>(function Field(
  { label, error, onValue, multiline, className, ...input },
  ref
) {
  const id = useId();
  const shared = {
    ...input,
    id,
    "aria-invalid": !!error,
    "aria-describedby": error ? `${id}-error` : undefined,
    className:
      "block w-full min-w-0 resize-none bg-transparent text-base leading-6 placeholder:text-muted-foreground/60 focus-visible:ring-0 focus-visible:ring-offset-0",
  };
  return (
    <div
      className={cn(
        "bg-card transition-shadow duration-200 focus-within:shadow-[inset_0_-2px_0_hsl(var(--ring))]",
        className
      )}
    >
      <label htmlFor={id} className={cn("block cursor-text px-3.5 pt-2 text-xs transition-colors", error ? "text-destructive" : "text-muted-foreground")}>
        {label}
      </label>
      <div className="px-3.5 pb-2">
        {multiline ? (
          <textarea
            {...(shared as unknown as React.ComponentProps<"textarea">)}
            ref={ref as React.Ref<HTMLTextAreaElement>}
            rows={2}
            onChange={(e) => onValue(e.target.value)}
          />
        ) : (
          <input {...shared} ref={ref as React.Ref<HTMLInputElement>} onChange={(e) => onValue(e.target.value)} />
        )}
        {error && (
          <p id={`${id}-error`} className="animate-rise text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
});
