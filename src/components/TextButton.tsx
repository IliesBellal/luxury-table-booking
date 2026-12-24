import { forwardRef } from "react";
import { cn } from "@/lib/utils";

/** Action secondaire : texte souligné, zone d'appui de 44 px sans prendre de place. */
export const TextButton = forwardRef<HTMLButtonElement, React.ComponentProps<"button">>(
  ({ className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      className={cn(
        "-my-3 py-3 text-[13px] text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground",
        className
      )}
      {...props}
    />
  )
);
TextButton.displayName = "TextButton";
