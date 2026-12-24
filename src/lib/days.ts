// Jours et services proposés à la réservation (docs/reservation-widget.md §17
// de l'API). Un jour est une Date locale à minuit ; « aujourd'hui » est celui
// du restaurant, pas celui de l'appareil.

import type { ApiSlot, RestaurantInfo } from "@/lib/api";

/** Délai minimal de l'API avant un créneau du jour même (bookingcore.ComputeSlots). */
export const MIN_NOTICE_MINUTES = 60;
/** Jours proposés sans réglage max_booking_horizon_days. */
const DEFAULT_HORIZON_DAYS = 365;

/** Date et heure du restaurant. */
export function restaurantNow(timezone: string | undefined, now = new Date()): { today: Date; minutes: number } {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone || undefined,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(now)
        .map((p) => [p.type, Number(p.value)])
    );
    return {
      today: new Date(parts.year, parts.month - 1, parts.day),
      minutes: parts.hour * 60 + parts.minute,
    };
  } catch {
    return {
      today: new Date(now.getFullYear(), now.getMonth(), now.getDate()),
      minutes: now.getHours() * 60 + now.getMinutes(),
    };
  }
}

export function addDays(day: Date, count: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + count);
}

export function sameDay(a: Date | undefined, b: Date | undefined): boolean {
  return !!a && !!b && a.toDateString() === b.toDateString();
}

/** Nombre de jours de a à b (arrondi : changements d'heure). */
export function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Lundi de la semaine. */
export function startOfWeek(day: Date): Date {
  return addDays(day, -((day.getDay() + 6) % 7));
}

type DayRules = Pick<RestaurantInfo, "openDays"> & { merchant: { max_booking_horizon_days: number } };

/** Dernier jour réservable. */
export function lastDay(rules: DayRules, today: Date): Date {
  return addDays(today, rules.merchant.max_booking_horizon_days > 0 ? rules.merchant.max_booking_horizon_days : DEFAULT_HORIZON_DAYS);
}

export function isBookable(day: Date, rules: DayRules, today: Date): boolean {
  return day >= today && day <= lastDay(rules, today) && rules.openDays.includes(day.getDay());
}

/** Premier jour ouvert à partir de `from` ; undefined s'il n'y en a pas. */
export function nextOpenDay(from: Date, rules: DayRules, today: Date): Date | undefined {
  for (let i = 0; i < 14; i++) {
    const day = addDays(from, i);
    if (isBookable(day, rules, today)) return day;
  }
  return undefined;
}

export type ServiceName = "morning" | "lunch" | "afternoon" | "dinner";
export interface Service {
  name: ServiceName;
  /** Créneaux réservables, dans l'ordre */
  slots: ApiSlot[];
}

/**
 * Service déroulé : celui voulu par le visiteur s'il a des horaires ce jour-là,
 * sinon celui de l'horaire choisi, sinon le premier qui a des horaires.
 * `wanted` à null : le visiteur a tout replié.
 */
export function openService(
  services: Service[],
  wanted: ServiceName | null | undefined,
  slot: string | null
): ServiceName | null {
  if (wanted === null) return null;
  const free = services.filter((s) => s.slots.length > 0);
  const found =
    free.find((s) => s.name === wanted) ?? free.find((s) => s.slots.some((x) => x.time === slot)) ?? free[0];
  return found?.name ?? null;
}

/** Minutes depuis minuit ; après minuit, un créneau appartient au soir. */
function minutesOf(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h < 5 ? h + 24 : h) * 60 + m;
}

function serviceAt(minutes: number): ServiceName {
  if (minutes < 10.5 * 60) return "morning";
  if (minutes < 15 * 60) return "lunch";
  if (minutes < 17 * 60) return "afternoon";
  return "dinner";
}

const ORDER: ServiceName[] = ["morning", "lunch", "afternoon", "dinner"];

/**
 * Créneaux par service. Une plage d'ouverture courte reste entière (le dernier
 * créneau d'un midi peut être à 15:00) ; un service continu est découpé selon
 * l'heure. Un service sans créneau réservable est « complet ».
 *
 * L'API renvoie les créneaux déjà passés comme indisponibles : `nowMinutes`
 * (jour même seulement) les retire, pour ne pas les annoncer complets.
 * `keep` : horaire à garder même indisponible (celui de la réservation modifiée).
 */
export function groupServices(slots: ApiSlot[], options: { nowMinutes?: number; keep?: string | null } = {}): Service[] {
  const { nowMinutes, keep } = options;
  const ranges = new Map<string, ApiSlot[]>();
  for (const slot of slots) {
    const key = slot.hoo_id ?? "";
    ranges.set(key, [...(ranges.get(key) ?? []), slot]);
  }
  const services = new Map<ServiceName, Map<string, ApiSlot>>();
  for (const range of ranges.values()) {
    const times = range.map((s) => minutesOf(s.time));
    const first = Math.min(...times);
    const whole = Math.max(...times) - first <= 5 * 60;
    for (const slot of range) {
      const minutes = minutesOf(slot.time);
      if (nowMinutes !== undefined && minutes < nowMinutes + MIN_NOTICE_MINUTES && slot.time !== keep) continue;
      const name = serviceAt(whole ? first : minutes);
      const list = services.get(name) ?? new Map<string, ApiSlot>();
      if (slot.available || slot.time === keep) list.set(slot.time, slot);
      services.set(name, list);
    }
  }
  return ORDER.filter((name) => services.has(name)).map((name) => ({
    name,
    slots: [...services.get(name)!.values()].sort((a, b) => minutesOf(a.time) - minutesOf(b.time)),
  }));
}
