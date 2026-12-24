/** Courbe commune à tout le parcours (« ease-soft » dans tailwind.config.ts). */
export const SOFT = [0.22, 1, 0.36, 1] as const;

/** Durée d'un glissement (hauteur, position) */
export const GLIDE_MS = 320;

export const SOFT_CSS = `cubic-bezier(${SOFT.join(",")})`;

/** Faux si le navigateur ou le visiteur ne veut pas d'animation. */
export function canAnimate(el: HTMLElement): boolean {
  return typeof el.animate === "function" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
