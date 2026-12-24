import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("animate-shimmer rounded-md bg-muted bg-gradient-to-r from-transparent from-30% via-card/70 via-50% to-transparent to-70% bg-[length:200%_100%] bg-[position:100%_0]", className)} {...props} />;
}

export { Skeleton };
