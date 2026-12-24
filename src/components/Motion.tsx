import { useLayoutEffect, useRef } from "react";
import { embedContext } from "@/lib/embed";
import { cn } from "@/lib/utils";

/** Courbe commune à tout le parcours (« ease-soft » dans tailwind.config.ts). */
export const SOFT = [0.22, 1, 0.36, 1] as const;

const HEIGHT_MS = 320;

function animatesHeight(el: HTMLElement): boolean {
  // Dans le widget, c'est la fenêtre qui glisse à la nouvelle hauteur : le
  // cadre donne donc sa hauteur finale tout de suite (wr:resize).
  if (embedContext().embedded || typeof el.animate !== "function") return false;
  return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Passe en douceur de l'ancienne à la nouvelle hauteur quand son contenu
 * change. À poser dans le composant qui porte l'état modifié.
 */
export function SmoothHeight({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<{ height: number; width: number } | null>(null);
  const running = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !animatesHeight(el)) return;
    const before = last.current;
    const moving = running.current?.playState === "running";
    const shown = el.offsetHeight;
    // Déjà en mouvement : repartir de la hauteur affichée
    if (moving) running.current?.cancel();
    const next = { height: el.offsetHeight, width: el.offsetWidth };
    last.current = next;
    // Largeur différente : écran tourné ou redimensionné, rien à animer
    if (!before || before.width !== next.width) return;
    const from = moving ? shown : before.height;
    if (from === next.height) return;
    running.current = el.animate(
      [
        { height: `${from}px`, overflow: "clip" },
        { height: `${next.height}px`, overflow: "clip" },
      ],
      { duration: HEIGHT_MS, easing: `cubic-bezier(${SOFT.join(",")})` }
    );
  });

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Texte qui change : le nouveau arrive en douceur (rien au premier affichage). */
export function Swap({ value, className }: { value: string; className?: string }) {
  const first = useRef(value);
  const changed = useRef(false);
  if (value !== first.current) changed.current = true;
  return (
    <span key={value} className={cn("inline-block", changed.current && "animate-rise", className)}>
      {value}
    </span>
  );
}

/**
 * Fond du choix en cours, qui glisse d'une case à l'autre. Le parent est
 * « relative isolate » ; les cases passent au-dessus.
 */
export function Pill({ className, style }: { className?: string; style: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      style={style}
      className={cn("wr-picked pointer-events-none absolute left-0 top-0 -z-10 animate-pop transition-transform duration-300 ease-soft", className)}
    />
  );
}
