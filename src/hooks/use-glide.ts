import { useLayoutEffect, useRef } from "react";
import { GLIDE_MS, SOFT_CSS, canAnimate } from "@/lib/motion";

/**
 * Les blocs d'une liste glissent vers leur nouvelle place quand l'un d'eux se
 * déroule ou se replie. La mise en page, elle, est faite tout de suite : vaut
 * aussi dans le widget.
 */
export function useGlide(list: React.RefObject<HTMLElement>) {
  const last = useRef<{ width: number; tops: number[] } | null>(null);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !canAnimate(el)) return;
    const blocks = Array.from(el.children) as HTMLElement[];
    const before = last.current;
    const next = { width: el.offsetWidth, tops: blocks.map((b) => b.offsetTop - el.offsetTop) };
    last.current = next;
    if (!before || before.width !== next.width || before.tops.length !== next.tops.length) return;
    blocks.forEach((block, i) => {
      const delta = before.tops[i] - next.tops[i];
      if (!delta) return;
      block.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
        duration: GLIDE_MS,
        easing: SOFT_CSS,
      });
    });
  });
}
