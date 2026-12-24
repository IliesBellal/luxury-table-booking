import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DOCKED_QUERY,
  CLOSE_MS,
  READY_TIMEOUT_MS,
  arrivesFromOutside,
  bootWidget,
  frameUrl,
  mergeSettings,
  parseConfig,
  readAttributes,
  type WidgetHandle,
} from "@/widget/widget";
import { widgetTexts } from "@/i18n/widget";

const ORIGIN = "https://rsv.example.test";
const API = "https://api.example.test";

const ENABLED = {
  id: "x",
  data: {
    enabled: true,
    color: "#AA3300",
    button_text: "Réserver chez nous",
    position: "bottom-left",
    show_button: true,
    auto_open_seconds: 0,
    languages: ["fr"],
  },
};

function scriptWith(attrs: Record<string, string>): HTMLScriptElement {
  const script = document.createElement("script");
  script.setAttribute("src", `${ORIGIN}/widget/v1.js`);
  for (const [k, v] of Object.entries(attrs)) script.setAttribute(k, v);
  return script;
}

function fetchReturning(body: unknown, ok = true) {
  return vi.fn(async () => ({ ok, json: async () => body }) as unknown as Response);
}

let handle: WidgetHandle | null = null;
let beacon: ReturnType<typeof vi.fn>;

async function boot(attrs: Record<string, string>, fetchFn: ReturnType<typeof vi.fn> = fetchReturning(ENABLED)) {
  handle = bootWidget(scriptWith({ "data-restaurant": "le-bistrot", ...attrs }), {
    origin: ORIGIN,
    apiBase: API,
    fetch: fetchFn as unknown as typeof fetch,
  });
  expect(handle).not.toBeNull();
  await handle!.start();
  return handle!;
}

function floating() {
  return handle!.roots().floating!;
}

function launcher() {
  return floating().querySelector<HTMLButtonElement>(".launcher");
}

function overlay() {
  return floating().querySelector<HTMLElement>(".overlay");
}

function dialogIframe() {
  return floating().querySelector<HTMLIFrameElement>(".body iframe");
}

function sentEvents(): Array<{ type: string; detail?: string }> {
  // Corps lus de façon synchrone : le Blob est construit à partir du texte
  return beacon.mock.calls.flatMap(([, blob]) => (blob as { __text: string }).__text ? JSON.parse((blob as { __text: string }).__text).events : []);
}

/**
 * Message reçu par la page du restaurant. jsdom ne crée pas de fenêtre pour
 * une iframe dans un Shadow DOM (les navigateurs si) : contentWindow est
 * remplacé par un objet propre à chaque iframe, et l'événement est construit
 * à la main (MessageEvent n'accepte qu'une vraie fenêtre comme source).
 */
function message(source: unknown, data: unknown, origin = ORIGIN) {
  const event = new Event("message");
  Object.assign(event, { origin, data, source });
  window.dispatchEvent(event);
}

const frameWindows = new WeakMap<HTMLIFrameElement, object>();

beforeEach(() => {
  // Blob espion : garde le texte envoyé pour les assertions
  const RealBlob = Blob;
  vi.stubGlobal(
    "Blob",
    class extends RealBlob {
      __text: string;
      constructor(parts: BlobPart[], options?: BlobPropertyBag) {
        super(parts, options);
        this.__text = parts.map(String).join("");
      }
    }
  );
  beacon = vi.fn(() => true);
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockImplementation(function (this: HTMLIFrameElement) {
    if (!frameWindows.has(this)) frameWindows.set(this, {});
    return frameWindows.get(this) as Window;
  });
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  handle?.destroy();
  handle = null;
  delete (window as { WelloResto?: unknown }).WelloResto;
  delete (window as { dataLayer?: unknown }).dataLayer;
  document.body.innerHTML = "";
  document.documentElement.style.overflow = "";
  window.history.replaceState({}, "", "/");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lecture des réglages", () => {
  it("lit les attributs du script et les vérifie", () => {
    const attrs = readAttributes(
      scriptWith({
        "data-restaurant": " le-bistrot ",
        "data-lang": "de",
        "data-color": "#aa3300",
        "data-position": "bottom-left",
        "data-button-text": "  Réserver   une table au bistrot du coin de la rue, vite !  ",
        "data-hide-button": "true",
        "data-auto-open": "500",
        "data-source": "Instagram",
      }),
      "?utm_source=google"
    );
    expect(attrs).toEqual({
      slug: "le-bistrot",
      lang: "fr",
      color: "#AA3300",
      position: "bottom-left",
      buttonText: "Réserver une table au bistrot du coin de",
      hideButton: true,
      autoOpenSeconds: 120,
      source: "instagram",
      preview: false,
    });
    expect(readAttributes(scriptWith({}))).toBeNull();
    expect(readAttributes(scriptWith({ "data-restaurant": "x", "data-color": "red" }), "?utm_source=google")).toMatchObject({
      color: undefined,
      source: "google",
    });
  });

  it("configuration illisible → null ; attributs prioritaires sur les réglages", () => {
    expect(parseConfig({ data: "oops" })).toBeNull();
    expect(parseConfig(null)).toBeNull();
    const config = parseConfig(ENABLED)!;
    expect(config).toEqual({
      enabled: true,
      color: "#AA3300",
      buttonText: "Réserver chez nous",
      position: "bottom-left",
      showButton: true,
      autoOpenSeconds: 0,
    });
    const attrs = readAttributes(scriptWith({ "data-restaurant": "x", "data-color": "#112233", "data-hide-button": "true" }))!;
    expect(mergeSettings(attrs, config, widgetTexts.fr)).toEqual({
      color: "#112233",
      buttonText: "Réserver chez nous",
      position: "bottom-left",
      showButton: false,
      autoOpenSeconds: 0,
    });
    expect(mergeSettings(readAttributes(scriptWith({ "data-restaurant": "x" }))!, null, widgetTexts.fr)).toMatchObject({
      buttonText: widgetTexts.fr.button,
      position: "bottom-right",
      showButton: true,
    });
  });

  it("adresse du parcours", () => {
    const attrs = readAttributes(scriptWith({ "data-restaurant": "le bistrot", "data-source": "site", "data-preview": "" }))!;
    const url = new URL(
      frameUrl(ORIGIN, attrs, mergeSettings(attrs, null, widgetTexts.fr), {
        visit: "v",
        host: "www.bistrot.fr",
        parent: "https://www.bistrot.fr",
      })
    );
    expect(url.origin + url.pathname).toBe(`${ORIGIN}/restaurant/le%20bistrot`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      embed: "1",
      lang: "fr",
      visit: "v",
      src: "site",
      host: "www.bistrot.fr",
      parent: "https://www.bistrot.fr",
      color: "#212529",
      preview: "1",
    });
  });

  it("ouverture automatique seulement à l'arrivée sur le site", () => {
    expect(arrivesFromOutside("", "www.bistrot.fr")).toBe(true);
    expect(arrivesFromOutside("https://www.google.com/", "www.bistrot.fr")).toBe(true);
    expect(arrivesFromOutside("https://www.bistrot.fr/menu", "www.bistrot.fr")).toBe(false);
  });
});

describe("affichage", () => {
  it("bouton aux couleurs des réglages, chargement mesuré", async () => {
    const fetchFn = fetchReturning(ENABLED);
    await boot({ "data-source": "site" }, fetchFn);
    expect(fetchFn).toHaveBeenCalledWith(`${API}/rsv/le-bistrot/widget-config`, expect.objectContaining({ credentials: "omit" }));
    const button = launcher()!;
    expect(button.textContent).toBe("Réserver chez nous");
    expect(button.className).toContain("left");
    expect(button.style.getPropertyValue("--wr-color")).toBe("#AA3300");
    expect(button.style.getPropertyValue("--wr-text")).toBe("#ffffff");
    expect(sentEvents()).toEqual([
      expect.objectContaining({ type: "widget_load", slug: "le-bistrot", channel: "widget", source: "site" }),
    ]);
  });

  it("widget désactivé ou établissement inconnu : rien n'est affiché", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await boot({}, fetchReturning({ data: { enabled: false, languages: ["fr"] } }));
    expect(handle!.roots().floating).toBeNull();
    window.WelloResto!.open();
    expect(handle!.isOpen()).toBe(false);
    expect(warn).toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });

  it("API injoignable : bouton par défaut", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await boot({}, vi.fn(async () => Promise.reject(new Error("réseau"))));
    expect(launcher()!.textContent).toBe(widgetTexts.fr.button);
    expect(launcher()!.className).toContain("right");
  });

  it("aperçu : affiché même désactivé, sans mesure", async () => {
    await boot({ "data-preview": "true", "data-color": "#FFEE00" }, fetchReturning({ data: { enabled: false } }));
    expect(launcher()!.style.getPropertyValue("--wr-text")).toBe("#000000");
    launcher()!.click();
    expect(handle!.isOpen()).toBe(true);
    expect(new URL(dialogIframe()!.src).searchParams.get("preview")).toBe("1");
    expect(beacon).not.toHaveBeenCalled();
  });

  it("bouton masqué par l'attribut", async () => {
    await boot({ "data-hide-button": "true" });
    expect(handle!.roots().floating).toBeNull();
    window.WelloResto!.open();
    expect(handle!.isOpen()).toBe(true);
  });

  it("une seule instance par page", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await boot({});
    expect(bootWidget(scriptWith({ "data-restaurant": "autre" }), { origin: ORIGIN, apiBase: API })).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("déjà chargé"));
  });

  it("aucune exception vers la page, même sans data-restaurant", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(bootWidget(scriptWith({}), { origin: ORIGIN, apiBase: API })).toBeNull();
    expect(window.WelloResto).toBeUndefined();
  });
});

describe("ouverture et fermeture", () => {
  it("bouton flottant : fenêtre, parcours créé à la première ouverture, focus rendu", async () => {
    await boot({ "data-source": "site" });
    expect(dialogIframe()).toBeNull();
    launcher()!.focus();
    launcher()!.click();

    expect(handle!.isOpen()).toBe(true);
    expect(overlay()!.hidden).toBe(false);
    const dialog = floating().querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(document.documentElement.style.overflow).toBe("hidden");
    const iframe = dialogIframe()!;
    expect(iframe.getAttribute("allow")).toBe("payment");
    const params = new URL(iframe.src).searchParams;
    expect(params.get("embed")).toBe("1");
    expect(params.get("src")).toBe("site");
    expect(params.get("parent")).toBe(window.location.origin);
    expect(floating().activeElement).toBe(floating().querySelector(".close"));
    expect(sentEvents().map((e) => [e.type, e.detail])).toContainEqual(["widget_open", "button"]);

    (floating().querySelector(".close") as HTMLButtonElement).click();
    expect(handle!.isOpen()).toBe(false);
    expect(overlay()!.hidden).toBe(true);
    expect(document.documentElement.style.overflow).toBe("");
    expect(floating().activeElement).toBe(launcher());
  });

  it("boutons du site (data-wr-action) et lien #wr-reservation", async () => {
    document.body.innerHTML =
      '<button id="b" data-wr-action="open"><span>Réserver</span></button><a id="l" href="#wr-reservation">Réserver</a>';
    await boot({});
    const button = document.getElementById("b")!;
    button.focus();
    (button.firstChild as HTMLElement).click();
    expect(handle!.isOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(handle!.isOpen()).toBe(false);
    expect(document.activeElement).toBe(button);

    const link = document.getElementById("l") as HTMLAnchorElement;
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(handle!.isOpen()).toBe(true);
    expect(sentEvents().filter((e) => e.type === "widget_open").map((e) => e.detail)).toEqual(["link", "link"]);

    // Clic sur le voile
    overlay()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(handle!.isOpen()).toBe(false);
  });

  it("API JavaScript open / close / toggle, appelée avant le chargement", async () => {
    let resolve!: (r: Response) => void;
    const fetchFn = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
    handle = bootWidget(scriptWith({ "data-restaurant": "le-bistrot" }), {
      origin: ORIGIN,
      apiBase: API,
      fetch: fetchFn as unknown as typeof fetch,
    });
    window.WelloResto!.open();
    expect(handle!.isOpen()).toBe(false);
    resolve({ ok: true, json: async () => ENABLED } as unknown as Response);
    await handle!.start();
    expect(handle!.isOpen()).toBe(true);

    window.WelloResto!.toggle();
    expect(handle!.isOpen()).toBe(false);
    window.WelloResto!.toggle();
    expect(handle!.isOpen()).toBe(true);
    window.WelloResto!.close();
    expect(handle!.isOpen()).toBe(false);
    expect(sentEvents().filter((e) => e.type === "widget_open").map((e) => e.detail)).toEqual(["api", "api"]);
  });

  it("adresse arrivant avec #wr-reservation : ouverte, puis le fragment est retiré", async () => {
    window.history.replaceState({}, "", "/menu#wr-reservation");
    await boot({});
    expect(handle!.isOpen()).toBe(true);
    window.WelloResto!.close();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/menu");
  });

  it("focus piégé dans la fenêtre", async () => {
    await boot({});
    launcher()!.click();
    const [start, end] = Array.from(floating().querySelectorAll<HTMLElement>(".sentinel"));
    end.focus();
    expect(floating().activeElement).toBe(floating().querySelector(".close"));
    start.focus();
    expect(floating().activeElement).toBe(dialogIframe());
  });

  it("ouverture automatique à l'arrivée, pas après une ouverture du visiteur", async () => {
    vi.useFakeTimers();
    await boot({ "data-auto-open": "5" });
    expect(handle!.isOpen()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(handle!.isOpen()).toBe(true);
    expect(sentEvents().map((e) => e.detail)).toContain("auto");
  });
});

describe("panneau ancré (écran assez grand)", () => {
  let docked = true;
  beforeEach(() => {
    docked = true;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === DOCKED_QUERY && docked }));
  });

  it("la page reste utilisable : ni voile, ni défilement bloqué, ni focus piégé", async () => {
    await boot({});
    launcher()!.click();
    expect(overlay()!.className).toBe("overlay docked left");
    expect(floating().querySelector('[role="dialog"]')!.hasAttribute("aria-modal")).toBe(false);
    expect(document.documentElement.style.overflow).toBe("");
    expect(launcher()!.hidden).toBe(true);
    expect(Array.from(floating().querySelectorAll<HTMLElement>(".sentinel")).map((s) => s.tabIndex)).toEqual([-1, -1]);

    (floating().querySelector(".close") as HTMLButtonElement).click();
    expect(launcher()!.hidden).toBe(false);
  });

  it("fermeture animée : fermé tout de suite, retiré ensuite, rouvrable entre-temps", async () => {
    await boot({});
    launcher()!.click();
    // jsdom ne connaît pas les animations : le navigateur, si
    overlay()!.getAnimations = () => [];
    vi.useFakeTimers();
    try {
      handle!.api.close();
      expect(handle!.isOpen()).toBe(false);
      expect(launcher()!.hidden).toBe(false);
      expect(overlay()!.hidden).toBe(false);
      expect(overlay()!.classList.contains("closing")).toBe(true);
      vi.advanceTimersByTime(CLOSE_MS);
      expect(overlay()!.hidden).toBe(true);

      launcher()!.click();
      handle!.api.close();
      launcher()!.click();
      vi.advanceTimersByTime(CLOSE_MS * 2);
      expect(overlay()!.hidden).toBe(false);
      expect(overlay()!.classList.contains("closing")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Échap ferme depuis le panneau, pas depuis le reste de la page", async () => {
    document.body.innerHTML = '<input id="champ">';
    await boot({});
    launcher()!.click();
    document.getElementById("champ")!.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(handle!.isOpen()).toBe(true);
    (floating().querySelector(".close") as HTMLButtonElement).focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(handle!.isOpen()).toBe(false);
  });

  it("ouverture automatique : le focus du visiteur ne bouge pas", async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<input id="champ">';
    await boot({ "data-auto-open": "1" });
    document.getElementById("champ")!.focus();
    vi.advanceTimersByTime(1000);
    expect(handle!.isOpen()).toBe(true);
    expect(document.activeElement!.id).toBe("champ");
  });

  it("fenêtre rétrécie puis agrandie : passe d'un mode à l'autre", async () => {
    document.documentElement.style.overflow = "clip";
    await boot({});
    launcher()!.click();
    docked = false;
    window.dispatchEvent(new Event("resize"));
    expect(overlay()!.className).toBe("overlay");
    expect(document.documentElement.style.overflow).toBe("hidden");
    docked = true;
    window.dispatchEvent(new Event("resize"));
    expect(document.documentElement.style.overflow).toBe("clip");
  });
});

describe("messages du parcours", () => {
  it("la fenêtre suit la hauteur du parcours, sauf quand elle est fermée", async () => {
    await boot({});
    launcher()!.click();
    const dialog = floating().querySelector<HTMLElement>(".dialog")!;
    const source = dialogIframe()!.contentWindow;
    message(source, { type: "wr:resize", height: 612.6 });
    expect(dialog.style.getPropertyValue("--wr-height")).toBe("613px");
    window.WelloResto!.close();
    message(source, { type: "wr:resize", height: 4000 });
    expect(dialog.style.getPropertyValue("--wr-height")).toBe("613px");
  });

  it("origine et cadre vérifiés ; Terminer ferme la fenêtre", async () => {
    await boot({});
    launcher()!.click();
    const frame = dialogIframe()!;
    expect(frame.contentWindow).not.toBeNull();

    message(frame.contentWindow, { type: "wr:close" }, "https://evil.example");
    expect(handle!.isOpen()).toBe(true);
    message({}, { type: "wr:close" });
    expect(handle!.isOpen()).toBe(true);
    message(frame.contentWindow, { type: "wr:close" });
    expect(handle!.isOpen()).toBe(false);
  });

  it("repli après 8 s sans wr:ready, masqué dès que le parcours répond", async () => {
    vi.useFakeTimers();
    await boot({ "data-source": "site" });
    launcher()!.click();
    const fallback = floating().querySelector<HTMLElement>(".fallback")!;
    expect(fallback.hidden).toBe(true);
    vi.advanceTimersByTime(READY_TIMEOUT_MS);
    expect(fallback.hidden).toBe(false);
    const link = fallback.querySelector("a")!;
    expect(link.href).toBe(`${ORIGIN}/restaurant/le-bistrot?src=site`);
    expect(link.target).toBe("_blank");

    message(dialogIframe()!.contentWindow, { type: "wr:ready" });
    expect(fallback.hidden).toBe(true);
  });

  it("réservation confirmée : événement sur la page et dataLayer", async () => {
    await boot({});
    launcher()!.click();
    const layer: unknown[] = [];
    (window as { dataLayer?: unknown[] }).dataLayer = layer;
    const listener = vi.fn();
    window.addEventListener("welloresto:booking-confirmed", listener);

    message(dialogIframe()!.contentWindow, {
      type: "wr:booking_confirmed",
      party_size: 4,
      date: "2026-12-24",
      status: "confirmed",
      email: "ne-doit-pas-passer@example.com",
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({
      party_size: 4,
      date: "2026-12-24",
      status: "confirmed",
    });
    expect(layer).toEqual([{ event: "welloresto_booking_confirmed", party_size: 4 }]);
    window.removeEventListener("welloresto:booking-confirmed", listener);
  });
});

describe("mode dans la page", () => {
  it("parcours placé dans l'emplacement, sans bouton, hauteur suivie, Terminer revient au début", async () => {
    document.body.innerHTML = '<section><div id="zone" data-wr-booking-inline></div></section>';
    await boot({});
    expect(handle!.roots().floating).toBeNull();
    const inline = handle!.roots().inline!;
    const iframe = inline.querySelector("iframe")!;
    expect(document.getElementById("zone")!.contains(inline.host)).toBe(true);
    expect(sentEvents().map((e) => [e.type, e.detail])).toContainEqual(["widget_open", "inline"]);
    expect(new URL(iframe.src).searchParams.get("layout")).toBe("inline");

    message(iframe.contentWindow, { type: "wr:resize", height: 812.4 });
    expect(iframe.style.height).toBe("812px");
    message(iframe.contentWindow, { type: "wr:resize", height: 999999 });
    expect(iframe.style.height).toBe("10000px");

    const url = iframe.src;
    iframe.src = `${ORIGIN}/restaurant/le-bistrot/booking/AB12`;
    message(iframe.contentWindow, { type: "wr:close" });
    expect(iframe.src).toBe(url);

    // Les boutons du site ouvrent quand même la fenêtre
    window.WelloResto!.open();
    expect(handle!.isOpen()).toBe(true);
  });
});

describe("site du restaurant intact", () => {
  it("aucun cookie ni stockage écrit, une seule variable globale", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const cookieBefore = document.cookie;
    const globalsBefore = new Set(Object.keys(window));

    document.body.innerHTML = '<button data-wr-action="open">Réserver</button>';
    await boot({ "data-auto-open": "1" });
    launcher()!.click();
    window.WelloResto!.close();
    (document.querySelector("[data-wr-action]") as HTMLElement).click();

    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe(cookieBefore);
    const added = Object.keys(window).filter((k) => !globalsBefore.has(k));
    expect(added).toEqual(["WelloResto"]);
  });

  it("une erreur interne ne remonte jamais vers la page", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await boot({});
    vi.spyOn(document.documentElement.style, "overflow", "set").mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => window.WelloResto!.open()).not.toThrow();
    expect(() => launcher()!.click()).not.toThrow();
  });
});
