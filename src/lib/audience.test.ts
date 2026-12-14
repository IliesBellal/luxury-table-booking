import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingOrigin, flushEvents, resetAudience, trackStep, visitId } from "@/lib/audience";
import { resetEmbedContext } from "@/lib/embed";

const VISIT = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

function setUrl(search: string) {
  window.history.replaceState({}, "", `/restaurant/le-bistrot${search}`);
  resetEmbedContext();
  resetAudience();
}

/** Contenu d'un Blob (jsdom n'a pas Blob.text). */
function blobText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function sentBodies(beacon: ReturnType<typeof vi.fn>) {
  return Promise.all(beacon.mock.calls.map(async ([, blob]) => JSON.parse(await blobText(blob as Blob))));
}

describe("mesure d'audience du parcours", () => {
  let beacon: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
    sessionStorage.clear();
  });

  afterEach(() => {
    setUrl("");
    vi.useRealTimers();
  });

  it("envoie chaque étape une fois, par lot, avec le canal et la source", async () => {
    setUrl(`?embed=1&visit=${VISIT}&src=site&host=www.bistrot.fr`);
    trackStep("form_view", "le-bistrot");
    trackStep("form_view", "le-bistrot");
    trackStep("slots_view", "le-bistrot");
    flushEvents();

    expect(beacon).toHaveBeenCalledTimes(1);
    expect(String(beacon.mock.calls[0][0])).toMatch(/\/rsv\/events$/);
    const [body] = await sentBodies(beacon);
    expect(body).toEqual({
      visit_id: VISIT,
      events: [
        { type: "form_view", slug: "le-bistrot", channel: "widget", source: "site", host: "www.bistrot.fr" },
        { type: "slots_view", slug: "le-bistrot", channel: "widget", source: "site", host: "www.bistrot.fr" },
      ],
    });
  });

  it("part seul après un court délai", () => {
    vi.useFakeTimers();
    setUrl("");
    trackStep("form_view", "le-bistrot");
    expect(beacon).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1600);
    expect(beacon).toHaveBeenCalledTimes(1);
  });

  it("aucune mesure dans l'aperçu du back-office", () => {
    setUrl("?embed=1&preview=1");
    trackStep("form_view", "le-bistrot");
    flushEvents();
    expect(beacon).not.toHaveBeenCalled();
  });

  it("site ouvert directement : canal web, une visite par onglet oubliée après 30 min", async () => {
    setUrl("?utm_source=newsletter");
    const now = Date.now();
    const first = visitId(now);
    expect(visitId(now + 60_000)).toBe(first);
    expect(visitId(now + 60_000 + 31 * 60_000)).not.toBe(first);

    trackStep("details_view", "le-bistrot");
    flushEvents();
    const [body] = await sentBodies(beacon);
    expect(body.events[0]).toEqual({ type: "details_view", slug: "le-bistrot", channel: "web", source: "newsletter" });
  });

  it("sans stockage possible, la visite reste en mémoire", () => {
    setUrl("");
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refusé");
    });
    const a = visitId();
    expect(visitId()).toBe(a);
    spy.mockRestore();
  });

  it("une erreur d'envoi n'a aucun effet", () => {
    setUrl("");
    beacon.mockImplementation(() => {
      throw new Error("bloqué");
    });
    trackStep("form_view", "le-bistrot");
    expect(() => flushEvents()).not.toThrow();
  });

  it("origine de la réservation", () => {
    setUrl("?embed=1&src=instagram&host=www.bistrot.fr");
    expect(bookingOrigin()).toEqual({ channel: "widget", visit_source: "instagram", host: "www.bistrot.fr" });
    setUrl("?utm_source=google&host=www.bistrot.fr");
    expect(bookingOrigin()).toEqual({ channel: "web", visit_source: "google" });
  });
});
