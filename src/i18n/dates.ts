// Langue du calendrier (react-day-picker / date-fns), à part pour ne pas
// charger date-fns là où il ne sert pas.

import type { Locale as DateFnsLocale } from "date-fns";
import { fr as dateFnsFr } from "date-fns/locale";
import { currentLocale, t } from "./index";
import type { Locale } from "./locales";

const DATE_FNS_LOCALES: Record<Locale, DateFnsLocale> = {
  fr: dateFnsFr,
};

/** Props du calendrier : langue et libellés des boutons de mois. */
export function calendarLocaleProps() {
  return {
    locale: DATE_FNS_LOCALES[currentLocale()],
    labels: {
      labelPrevious: () => t("calendar.previousMonth"),
      labelNext: () => t("calendar.nextMonth"),
    },
  };
}
