import { useEffect, useState } from "react";
import { embedContext } from "@/lib/embed";

/** Deux colonnes à partir de cette largeur (variante Tailwind « wide »). */
const WIDE = "(min-width: 600px)";
/** Téléphone couché : pas la hauteur d'un calendrier. */
const LOW = "(max-height: 480px)";

function read() {
  const matches = (query: string) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;
  const wide = matches(WIDE);
  // Dans la page du restaurant, la hauteur du cadre suit le contenu : elle ne
  // dit rien de l'écran.
  return { wide, low: wide && !embedContext().inline && matches(LOW) };
}

/** Disposition selon la place disponible (écran, ou cadre du widget). */
export function useLayout() {
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    const update = () =>
      setLayout((previous) => {
        const next = read();
        return next.wide === previous.wide && next.low === previous.low ? previous : next;
      });
    window.addEventListener("resize", update);
    update();
    return () => window.removeEventListener("resize", update);
  }, []);
  return layout;
}
