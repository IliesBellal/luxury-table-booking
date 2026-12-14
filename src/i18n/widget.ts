// Textes du script du widget (widget/v1.js), à part du catalogue du parcours
// pour garder le script léger.

import type { Locale } from "./locales";

export interface WidgetTexts {
  /** Texte du bouton flottant par défaut */
  button: string;
  /** Nom de la fenêtre et du cadre, lu par les lecteurs d'écran */
  dialogLabel: string;
  close: string;
  /** Parcours qui ne s'affiche pas après 8 s */
  fallback: string;
  openInNewTab: string;
}

export const widgetTexts: Record<Locale, WidgetTexts> = {
  fr: {
    button: "Réserver une table",
    dialogLabel: "Réservation",
    close: "Fermer",
    fallback: "La réservation ne s'affiche pas ?",
    openInNewTab: "Ouvrir la réservation dans un nouvel onglet",
  },
};
