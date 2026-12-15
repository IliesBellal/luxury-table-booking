import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fr } from "./fr";
import { SUPPORTED_LOCALES, resolveLocale } from "./locales";
import { errorMessage } from "@/lib/api";
import { hasMessage, people, pluralKey, t, tp } from "./index";
import { richText } from "./rich";

describe("catalogues", () => {
  it("chaque langue prise en charge a toutes les clés du français (parité)", async () => {
    for (const locale of SUPPORTED_LOCALES) {
      const mod = (await import(`./${locale}.ts`)) as Record<string, Record<string, string>>;
      expect(Object.keys(mod[locale]).sort()).toEqual(Object.keys(fr).sort());
    }
  });

  it("chaque texte garde les mêmes {valeurs} d'une langue à l'autre", async () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const locale of SUPPORTED_LOCALES) {
      const mod = (await import(`./${locale}.ts`)) as Record<string, Record<string, string>>;
      for (const [key, text] of Object.entries(fr)) {
        // Un pluriel peut ne pas porter {count} dans chaque forme.
        if (/_(one|other)$/.test(key)) continue;
        expect(names(mod[locale][key]), key).toEqual(names(text));
      }
    }
  });

  it("chaque pluriel a ses deux formes", () => {
    const keys = Object.keys(fr);
    for (const k of keys.filter((k) => k.endsWith("_one"))) {
      expect(keys, k).toContain(k.replace(/_one$/, "_other"));
    }
  });

  it("une langue inconnue retombe sur le français", () => {
    expect(resolveLocale("de")).toBe("fr");
    expect(resolveLocale(null)).toBe("fr");
    expect(resolveLocale("FR-be")).toBe("fr");
  });
});

describe("t, tp, tx", () => {
  it("remplace les valeurs et garde un {nom} inconnu", () => {
    expect(t("common.forPeopleOn", { people: "2 personnes", date: "lundi" })).toBe("Pour 2 personnes le lundi.");
    expect(t("booking.findTable", {})).toContain("{date}");
  });

  it("pluriel", () => {
    expect(people(1)).toBe("1 personne");
    expect(people(4)).toBe("4 personnes");
    expect(tp("reservation.remainingUpdates", 1)).toBe("Encore 1 modification possible");
    expect(tp("reservation.remainingUpdates", 2)).toBe("Encore 2 modifications possibles");
    expect(pluralKey("waitlist.readyWithin", 1)).toBe("waitlist.readyWithin_one");
  });

  it("insère des éléments dans une phrase", () => {
    expect(richText("au {phone} !", { phone: "X" })).toEqual(["au ", expect.anything(), " !"]);
  });

  it("codes d'erreur de l'API : texte du catalogue, générique si inconnu", () => {
    expect(errorMessage("slot_unavailable")).toBe(fr["errors.slot_unavailable"]);
    expect(errorMessage("-1")).toBe(fr["errors.-1"]);
    expect(errorMessage("code_inconnu")).toBe(fr["errors.generic"]);
    expect(hasMessage("errors.network")).toBe(true);
    expect(hasMessage("errors.nope")).toBe(false);
  });
});

// Aucun texte français écrit en dur hors du catalogue : on cherche les lettres
// accentuées dans le code (commentaires retirés) des pages, composants, lib et hooks.
describe("aucun texte en dur", () => {
  const ACCENTS = /[À-ſ]/;
  // Messages de la console du navigateur, à l'intention du prestataire web du
  // restaurant : jamais affichés aux visiteurs, donc hors catalogue.
  const DEVELOPER_CONSOLE = [
    /Stripe\.js non chargé/,
    /La réservation en ligne n'est pas proposée pour/,
    /Réglages du widget indisponibles/,
    /Le script du widget est déjà chargé/,
  ];
  const root = join(__dirname, "..");

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return name === "ui" ? [] : files(path);
      return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  }

  function code(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  }

  it("pages, components, lib, hooks, widget", () => {
    const offenders: string[] = [];
    for (const dir of ["pages", "components", "lib", "hooks", "widget"]) {
      for (const file of files(join(root, dir))) {
        code(readFileSync(file, "utf-8"))
          .split("\n")
          .forEach((line, i) => {
            if (ACCENTS.test(line) && !DEVELOPER_CONSOLE.some((r) => r.test(line))) offenders.push(`${file.slice(root.length + 1)}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(offenders).toEqual([]);
  });
});
