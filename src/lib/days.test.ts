import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  groupServices,
  isBookable,
  lastDay,
  nextOpenDay,
  openService,
  restaurantNow,
  startOfWeek,
} from "@/lib/days";

const rules = (openDays: number[], horizon = 0) => ({ openDays, merchant: { max_booking_horizon_days: horizon } });
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d);
const slot = (time: string, available = true, hoo_id = "a") => ({ time, available, hoo_id });

describe("jours", () => {
  it("aujourd'hui est celui du restaurant", () => {
    const now = new Date("2026-12-31T23:30:00Z");
    expect(restaurantNow("Europe/Paris", now)).toEqual({ today: day(2027, 1, 1), minutes: 30 });
    expect(restaurantNow("America/New_York", now)).toEqual({ today: day(2026, 12, 31), minutes: 18 * 60 + 30 });
    expect(restaurantNow("pas/un-fuseau", now).minutes).toBe(now.getHours() * 60 + now.getMinutes());
  });

  it("semaine du lundi au dimanche, changements d'heure compris", () => {
    expect(startOfWeek(day(2026, 12, 27))).toEqual(day(2026, 12, 21));
    expect(startOfWeek(day(2026, 12, 21))).toEqual(day(2026, 12, 21));
    expect(daysBetween(day(2026, 3, 28), day(2026, 3, 30))).toBe(2);
    expect(daysBetween(day(2026, 10, 24), day(2026, 10, 26))).toBe(2);
    expect(addDays(day(2026, 12, 31), 1)).toEqual(day(2027, 1, 1));
  });

  it("jour réservable : ouvert, pas passé, dans l'horizon", () => {
    const today = day(2026, 12, 24); // jeudi
    const r = rules([4, 5], 7);
    expect(isBookable(today, r, today)).toBe(true);
    expect(isBookable(day(2026, 12, 18), r, today)).toBe(false);
    expect(isBookable(day(2026, 12, 26), r, today)).toBe(false);
    expect(isBookable(day(2026, 12, 31), r, today)).toBe(true);
    expect(isBookable(day(2027, 1, 1), r, today)).toBe(false);
    expect(lastDay(rules([4]), today)).toEqual(addDays(today, 365));
  });

  it("premier jour ouvert", () => {
    const today = day(2026, 12, 24);
    expect(nextOpenDay(today, rules([4]), today)).toEqual(today);
    expect(nextOpenDay(addDays(today, 1), rules([2]), today)).toEqual(day(2026, 12, 29));
    expect(nextOpenDay(today, rules([]), today)).toBeUndefined();
    expect(nextOpenDay(addDays(today, 1), rules([2], 3), today)).toBeUndefined();
  });
});

describe("services", () => {
  const names = (list: ReturnType<typeof groupServices>) => list.map((s) => [s.name, s.slots.map((x) => x.time)]);

  it("créneaux réservables seulement ; un service sans créneau reste, vide", () => {
    expect(
      names(groupServices([slot("19:30", true, "b"), slot("19:00", true, "b"), slot("12:00", false), slot("12:30", false)]))
    ).toEqual([
      ["lunch", []],
      ["dinner", ["19:00", "19:30"]],
    ]);
  });

  it("une plage courte reste entière, un service continu est découpé", () => {
    expect(names(groupServices([slot("12:00"), slot("14:30"), slot("15:15")]))).toEqual([
      ["lunch", ["12:00", "14:30", "15:15"]],
    ]);
    expect(names(groupServices([slot("09:00"), slot("12:00"), slot("16:00"), slot("20:00")]))).toEqual([
      ["morning", ["09:00"]],
      ["lunch", ["12:00"]],
      ["afternoon", ["16:00"]],
      ["dinner", ["20:00"]],
    ]);
  });

  it("après minuit : fin du service du soir", () => {
    expect(names(groupServices([slot("22:00"), slot("00:30"), slot("23:30")]))).toEqual([
      ["dinner", ["22:00", "23:30", "00:30"]],
    ]);
  });

  it("jour même : un service passé n'est pas annoncé complet", () => {
    const slots = [slot("12:00", false), slot("13:00", false), slot("19:00", false, "b"), slot("19:30", true, "b")];
    expect(names(groupServices(slots, { nowMinutes: 15 * 60 }))).toEqual([["dinner", ["19:30"]]]);
    expect(names(groupServices(slots, { nowMinutes: 22 * 60 }))).toEqual([]);
  });

  it("modification : l'horaire actuel reste proposé", () => {
    expect(names(groupServices([slot("19:00", false), slot("19:30")], { keep: "19:00" }))).toEqual([
      ["dinner", ["19:00", "19:30"]],
    ]);
  });

  it("service déroulé : choix du visiteur, puis horaire choisi, puis premier libre", () => {
    const list = groupServices([slot("09:00", false, "m"), slot("12:00", true, "a"), slot("19:00", true, "b")]);
    expect(openService(list, undefined, null)).toBe("lunch");
    expect(openService(list, undefined, "19:00")).toBe("dinner");
    expect(openService(list, "dinner", "12:00")).toBe("dinner");
    // Complet ce jour-là : le premier qui a des horaires
    expect(openService(list, "morning", null)).toBe("lunch");
    expect(openService(list, null, "12:00")).toBeNull();
    expect(openService([], "dinner", null)).toBeNull();
  });
});
