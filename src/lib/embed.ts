// Mode intégré (widget sur le site du restaurant, docs/reservation-widget.md
// §4 de l'API) : le script du widget ouvre ce site dans une iframe avec
// ?embed=1&lang=…&visit=…&src=…&host=…&parent=…&color=… . Ces paramètres sont
// lus une fois au chargement, gardés en mémoire et recopiés dans l'adresse
// lors des navigations internes (jamais dans un stockage).

export interface EmbedContext {
  /** Parcours affiché dans le widget */
  embedded: boolean;
  /** Placé dans la page du restaurant (et non dans la fenêtre du widget) */
  inline: boolean;
  /** Aperçu du back-office : ni mesure d'audience ni message de réservation */
  preview: boolean;
  /** Langue demandée (brute, voir resolveLocale) */
  lang: string;
  /** Visite tirée par le widget (UUID) ; vide hors widget */
  visitId: string;
  /** Source de la visite (data-source, utm_source, src) */
  source: string;
  /** Domaine du site qui porte le widget */
  host: string;
  /** Origine de la page du restaurant, destinataire des messages */
  parentOrigin: string;
  /** Couleur imposée par le widget (#RRGGBB) */
  color: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE = /^[a-z0-9_-]{1,32}$/;
const HOST = /^[a-z0-9.-]{1,255}$/;
const COLOR = /^#[0-9a-f]{6}$/i;

/** Paramètres recopiés lors des navigations internes. */
const KEPT_PARAMS = ["embed", "layout", "preview", "lang", "visit", "src", "host", "parent", "color"] as const;

function cleanOrigin(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : "";
  } catch {
    return "";
  }
}

export function normalizeSource(value: string | null): string {
  const s = (value ?? "").trim().toLowerCase();
  return SOURCE.test(s) ? s : "";
}

/** Lit le contexte dans une chaîne de recherche (?a=b). */
export function readEmbedContext(search: string): EmbedContext {
  const params = new URLSearchParams(search);
  const embedded = params.get("embed") === "1";
  const visit = params.get("visit") ?? "";
  const host = (params.get("host") ?? "").trim().toLowerCase();
  const color = (params.get("color") ?? "").trim();
  return {
    embedded,
    inline: embedded && params.get("layout") === "inline",
    preview: embedded && params.get("preview") === "1",
    lang: params.get("lang") ?? "",
    visitId: embedded && UUID.test(visit) ? visit.toLowerCase() : "",
    source: normalizeSource(params.get("src") ?? params.get("utm_source")),
    host: embedded && HOST.test(host) ? host : "",
    parentOrigin: embedded ? cleanOrigin(params.get("parent") ?? "") : "",
    color: COLOR.test(color) ? color : "",
  };
}

let context: EmbedContext | null = null;
let keptSearch = "";

/** Contexte de l'onglet, lu au premier appel. */
export function embedContext(): EmbedContext {
  if (!context) {
    const search = typeof window === "undefined" ? "" : window.location.search;
    context = readEmbedContext(search);
    const params = new URLSearchParams(search);
    const kept = new URLSearchParams();
    if (context.embedded) {
      for (const key of KEPT_PARAMS) {
        const value = params.get(key);
        if (value) kept.set(key, value);
      }
    }
    keptSearch = kept.toString();
  }
  return context;
}

/** Remet le contexte à zéro (tests). */
export function resetEmbedContext() {
  context = null;
  keptSearch = "";
  bridgeStarted = false;
  confirmed.clear();
}

/** Chemin interne avec les paramètres du widget (rien hors widget). */
export function embedPath(path: string): string {
  embedContext();
  if (!keptSearch) return path;
  return path + (path.includes("?") ? "&" : "?") + keptSearch;
}

/** Adresse publique d'une page, sans les paramètres du widget (nouvel onglet). */
export function publicUrl(path: string): string {
  return typeof window === "undefined" ? path : window.location.origin + path;
}

/**
 * Message à la page du restaurant (wr:ready, wr:resize, wr:close,
 * wr:booking_confirmed). Jamais de donnée personnelle. Sans effet hors widget.
 */
export function postToParent(type: string, data: Record<string, unknown> = {}) {
  const ctx = embedContext();
  if (!ctx.embedded || typeof window === "undefined" || window.parent === window) return;
  try {
    window.parent.postMessage({ ...data, type }, ctx.parentOrigin || "*");
  } catch {
    /* page du restaurant inaccessible : sans effet */
  }
}

let bridgeStarted = false;

/** Fenêtres ouvertes dans le parcours (Radix : feuilles, tiroirs, dialogues). */
const OPEN_DIALOG = '[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"]';

/**
 * Dans le widget : signale à la page du restaurant le chargement (wr:ready),
 * la hauteur du contenu (wr:resize) et la touche Échap
 * quand aucune fenêtre du parcours n'est ouverte (wr:close). Sans effet
 * hors widget ; une erreur ne bloque jamais l'affichage.
 */
export function startEmbedBridge() {
  if (bridgeStarted || typeof window === "undefined" || !embedContext().embedded) return;
  bridgeStarted = true;
  try {
    document.documentElement.classList.add("wr-embed");
    if (embedContext().inline) document.documentElement.classList.add("wr-inline");
    postToParent("wr:ready");

    const target = document.getElementById("root") ?? document.body;
    let last = 0;
    let frame = 0;
    const report = () => {
      frame = 0;
      const height = Math.ceil(target.getBoundingClientRect().height);
      if (height > 0 && height !== last) {
        last = height;
        postToParent("wr:resize", { height });
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(report);
    };
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(schedule).observe(target);
    window.addEventListener("load", schedule);
    schedule();

    window.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(OPEN_DIALOG)) return;
      postToParent("wr:close");
    });
  } catch {
    /* parcours affiché sans pont avec la page du restaurant */
  }
}

const confirmed = new Set<string>();

/**
 * Réservation enregistrée (wr:booking_confirmed), une fois par réservation :
 * nombre de convives, jour et statut seulement, jamais de donnée personnelle.
 */
export function notifyBookingConfirmed(bookingNumber: string, data: { party_size: number; date: string; status: string }) {
  if (!embedContext().embedded || embedContext().preview || confirmed.has(bookingNumber)) return;
  confirmed.add(bookingNumber);
  postToParent("wr:booking_confirmed", data);
}

/**
 * Ouvre une page hors du parcours : nouvel onglet dans le widget (la page de
 * paiement Stripe ne s'affiche pas dans une iframe), même onglet sinon.
 */
export function openOutside(url: string) {
  if (embedContext().embedded) {
    window.open(url, "_blank", "noopener,noreferrer");
  } else {
    window.location.assign(url);
  }
}
