// Script du widget de réservation (widget/v1.js), collé sur le site du
// restaurant : docs/reservation-widget.md §2 et §3 de l'API.
//
// TypeScript sans React ni dépendance. Règles : ne jamais casser le site du
// restaurant (tout est rattrapé), aucun cookie ni stockage écrit, aucune
// variable globale autre que window.WelloResto. Le parcours affiché est le
// site de réservation lui-même, en mode intégré (?embed=1), dans une iframe.

import { resolveLocale, type Locale } from "@/i18n/locales";
import { widgetTexts, type WidgetTexts } from "@/i18n/widget";
import { readableTextOn } from "@/lib/branding";
import MARK_SVG from "../../public/logo-welloresto-mark-blanc.svg?raw";

export type Position = "bottom-right" | "bottom-left";
/** Déclencheur d'ouverture (detail de widget_open) */
export type OpenTrigger = "button" | "link" | "auto" | "api" | "inline";

/** Attributs data-* du script (ils l'emportent sur les réglages, W3). */
export interface WidgetAttributes {
  slug: string;
  lang: Locale;
  color?: string;
  position?: Position;
  buttonText?: string;
  hideButton?: boolean;
  autoOpenSeconds?: number;
  source: string;
  /** Aperçu du back-office : affiché même désactivé, sans mesure d'audience */
  preview: boolean;
}

/** Réglages du back-office (GET /rsv/{slug}/widget-config). */
export interface WidgetConfig {
  enabled: boolean;
  color?: string;
  buttonText?: string;
  position: Position;
  showButton: boolean;
  autoOpenSeconds: number;
}

export interface WidgetSettings {
  color: string;
  buttonText: string;
  position: Position;
  showButton: boolean;
  autoOpenSeconds: number;
}

export interface WelloRestoApi {
  open: () => void;
  close: () => void;
  toggle: () => void;
  version: string;
}

declare global {
  interface Window {
    /** Seule variable globale du widget (§3.2.9) */
    WelloResto?: WelloRestoApi;
  }
}

export const WIDGET_VERSION = "1";
export const READY_TIMEOUT_MS = 8000;
export const CONFIG_TIMEOUT_MS = 5000;
/** Durée de la fermeture (animations wr-*-out de la feuille de style). */
export const CLOSE_MS = 200;
export const MAX_BUTTON_TEXT = 40;
export const MAX_AUTO_OPEN_SECONDS = 120;
/** Couleur sans réglage ni configuration (comme l'API, merchantColor) */
export const DEFAULT_COLOR = "#212529";
export const RESERVATION_HASH = "#wr-reservation";
/**
 * Assez de place : panneau ancré à côté du bouton, la page reste utilisable.
 * Sinon, fenêtre par-dessus la page (feuille venant du bas sur téléphone).
 */
export const DOCKED_QUERY = "(min-width: 641px) and (min-height: 481px)";

const COLOR = /^#[0-9a-f]{6}$/i;
const SOURCE = /^[a-z0-9_-]{1,32}$/;
const LOG = "[WelloResto]";

const DEFAULT_CONFIG: WidgetConfig = {
  enabled: true,
  position: "bottom-right",
  showButton: true,
  autoOpenSeconds: 0,
};

// ---------------------------------------------------------------------------
// Lecture des attributs et de la configuration
// ---------------------------------------------------------------------------

function cleanColor(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  return COLOR.test(v) ? v.toUpperCase() : undefined;
}

function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.replace(/\s+/g, " ").trim();
  if (!v) return undefined;
  return Array.from(v).slice(0, MAX_BUTTON_TEXT).join("");
}

function cleanPosition(value: unknown): Position | undefined {
  return value === "bottom-right" || value === "bottom-left" ? value : undefined;
}

function cleanSeconds(value: unknown): number | undefined {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return undefined;
  return Math.min(Math.max(Math.round(n), 0), MAX_AUTO_OPEN_SECONDS);
}

export function normalizeSource(value: string | null | undefined): string {
  const v = (value ?? "").trim().toLowerCase();
  return SOURCE.test(v) ? v : "";
}

function boolAttribute(el: Element, name: string): boolean | undefined {
  if (!el.hasAttribute(name)) return undefined;
  const v = (el.getAttribute(name) ?? "").trim().toLowerCase();
  if (v === "" || v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return undefined;
}

/** Attributs du script ; null sans data-restaurant. */
export function readAttributes(el: Element, pageSearch = ""): WidgetAttributes | null {
  const slug = (el.getAttribute("data-restaurant") ?? "").trim();
  if (!slug) return null;
  let utm = "";
  try {
    utm = new URLSearchParams(pageSearch).get("utm_source") ?? "";
  } catch {
    utm = "";
  }
  return {
    slug,
    lang: resolveLocale(el.getAttribute("data-lang")),
    color: cleanColor(el.getAttribute("data-color")),
    position: cleanPosition((el.getAttribute("data-position") ?? "").trim()),
    buttonText: cleanText(el.getAttribute("data-button-text")),
    hideButton: boolAttribute(el, "data-hide-button"),
    autoOpenSeconds: cleanSeconds(el.getAttribute("data-auto-open")),
    source: normalizeSource(el.getAttribute("data-source")) || normalizeSource(utm),
    preview: boolAttribute(el, "data-preview") === true,
  };
}

/** Réponse de widget-config ({id, data} ou objet direct) ; null si illisible. */
export function parseConfig(body: unknown): WidgetConfig | null {
  const raw =
    body && typeof body === "object" && "data" in body ? (body as { data: unknown }).data : body;
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.enabled !== "boolean") return null;
  return {
    enabled: d.enabled,
    color: cleanColor(d.color),
    buttonText: cleanText(d.button_text),
    position: cleanPosition(d.position) ?? DEFAULT_CONFIG.position,
    showButton: typeof d.show_button === "boolean" ? d.show_button : DEFAULT_CONFIG.showButton,
    autoOpenSeconds: cleanSeconds(d.auto_open_seconds) ?? 0,
  };
}

/** Réglages appliqués : attributs, puis configuration, puis valeurs par défaut. */
export function mergeSettings(
  attrs: WidgetAttributes,
  config: WidgetConfig | null,
  texts: WidgetTexts
): WidgetSettings {
  const c = config ?? DEFAULT_CONFIG;
  return {
    color: attrs.color ?? c.color ?? DEFAULT_COLOR,
    buttonText: attrs.buttonText ?? c.buttonText ?? texts.button,
    position: attrs.position ?? c.position,
    showButton: attrs.hideButton !== undefined ? !attrs.hideButton : c.showButton,
    autoOpenSeconds: attrs.autoOpenSeconds ?? c.autoOpenSeconds,
  };
}

/** Adresse du parcours dans l'iframe (docs/reservation-widget.md §3.2.5). */
export function frameUrl(
  origin: string,
  attrs: WidgetAttributes,
  settings: WidgetSettings,
  ctx: { visit: string; host: string; parent: string; inline?: boolean }
): string {
  const p = new URLSearchParams();
  p.set("embed", "1");
  if (ctx.inline) p.set("layout", "inline");
  p.set("lang", attrs.lang);
  p.set("visit", ctx.visit);
  if (attrs.source) p.set("src", attrs.source);
  if (ctx.host) p.set("host", ctx.host);
  if (ctx.parent) p.set("parent", ctx.parent);
  if (settings.color) p.set("color", settings.color);
  if (attrs.preview) p.set("preview", "1");
  return `${origin}/restaurant/${encodeURIComponent(attrs.slug)}?${p.toString()}`;
}

/** Page de réservation ouverte hors du widget (repli après 8 s). */
export function publicBookingUrl(origin: string, attrs: WidgetAttributes): string {
  const path = `${origin}/restaurant/${encodeURIComponent(attrs.slug)}`;
  return attrs.source ? `${path}?src=${encodeURIComponent(attrs.source)}` : path;
}

/**
 * Ouverture automatique seulement à l'arrivée sur le site (page précédente
 * d'un autre site, ou aucune) : sans stockage, c'est « une fois par visite »
 * plutôt qu'à chaque page du site (W18).
 */
export function arrivesFromOutside(referrer: string, hostname: string): boolean {
  if (!referrer) return true;
  try {
    return new URL(referrer).hostname !== hostname;
  } catch {
    return true;
  }
}

function randomUUID(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    /* repli ci-dessous */
  }
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

// ---------------------------------------------------------------------------
// Styles (dans le Shadow DOM : ceux du site ne touchent pas le widget)
// ---------------------------------------------------------------------------

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Mouvement : la fenêtre glisse à la hauteur demandée (--wr-h), le cadre la
// prend tout de suite. Le parcours n'est jamais plus haut que son cadre pendant
// le trajet : ni saccade ni barre de défilement qui clignote.
const SOFT = "cubic-bezier(.22,1,.36,1)";

// Logo utilisé en masque ; une politique de sécurité (img-src) qui refuse
// « data: » le masque simplement, le nom reste.
const MARK = `url("data:image/svg+xml,${encodeURIComponent(MARK_SVG.trim())}") center / contain no-repeat`;

export const WIDGET_CSS = `
:host { all: initial; }
*, *::before, *::after { box-sizing: border-box; }
.launcher {
  position: fixed; bottom: 20px; z-index: 2147482000;
  display: inline-flex; align-items: center; gap: 8px;
  max-width: calc(100vw - 40px); padding: 13px 22px; border: 0; border-radius: 999px;
  background: var(--wr-color); color: var(--wr-text);
  font: 500 15px/1.2 ${FONT};
  box-shadow: 0 0 0 1px rgba(0,0,0,.06), 0 8px 24px -6px rgba(0,0,0,.28);
  cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: transform .25s ${SOFT}, box-shadow .25s ${SOFT};
  animation: wr-rise .45s ${SOFT} backwards;
}
.launcher.right { right: 20px; }
.launcher.left { left: 20px; }
.launcher:hover { transform: translateY(-1px); box-shadow: 0 0 0 1px rgba(0,0,0,.06), 0 12px 28px -6px rgba(0,0,0,.32); }
.launcher:active { transform: scale(.97); }
.launcher svg { flex: none; }
button:focus-visible, a:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
.launcher[hidden] { display: none; }
.overlay {
  position: fixed; inset: 0; z-index: 2147483000;
  display: flex; align-items: flex-end; justify-content: center;
  background: rgba(15, 20, 18, .4); animation: wr-fade .3s ease;
}
.overlay[hidden] { display: none; }
.dialog {
  position: relative; display: flex; flex-direction: column;
  width: 100%; max-width: 640px;
  --wr-max: calc(100vh - 32px);
  --wr-h: min(max(500px, var(--wr-height, 580px)), var(--wr-max));
  height: var(--wr-h);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  background: #fff; border-radius: 16px 16px 0 0; overflow: hidden;
  box-shadow: 0 -8px 32px rgba(15,20,18,.16);
  transition: height .32s ${SOFT}; animation: wr-sheet .42s ${SOFT};
}
@supports (height: 100dvh) { .dialog { --wr-max: calc(100dvh - 32px); } }
.close {
  position: absolute; top: 6px; right: 6px; z-index: 1;
  display: flex; align-items: center; justify-content: center;
  width: 44px; height: 44px; padding: 0; border: 0; border-radius: 999px;
  background: transparent; color: #5b625f; cursor: pointer;
  transition: color .2s ease, transform .25s ${SOFT};
}
.close:hover { color: #1d1f1e; }
@media (hover: hover) { .close:hover { transform: rotate(90deg); } }
.body { position: relative; flex: 1; min-height: 0; }
.body iframe { display: block; width: 100%; height: calc(var(--wr-h) - env(safe-area-inset-bottom, 0px)); border: 0; background: #fff; }
iframe { opacity: 0; transition: opacity .3s ease; }
iframe.shown { opacity: 1; }
.splash {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 4px; pointer-events: none; transition: opacity .3s ease;
}
iframe.shown ~ .splash { opacity: 0; }
.splash i, .splash b {
  background: linear-gradient(100deg, #e4e4e4 40%, #c8c8c8 50%, #e4e4e4 60%); background-size: 300% 100%;
  animation: wr-shimmer 1.6s linear infinite;
}
.splash i { width: 88px; height: 74px; -webkit-mask: ${MARK}; mask: ${MARK}; }
.splash b {
  margin-top: -6px; font: 600 17px/1.2 Inter, ${FONT}; letter-spacing: -.02em;
  color: transparent; -webkit-background-clip: text; background-clip: text;
}
iframe.shown ~ .splash i, iframe.shown ~ .splash b { animation: none; }
.overlay.docked { inset: auto; bottom: 20px; background: none; animation: none; }
.overlay.docked.right { right: 20px; }
.overlay.docked.left { left: 20px; }
.docked .dialog {
  width: 400px; --wr-max: calc(100vh - 40px); padding-bottom: 0; border-radius: 16px;
  box-shadow: 0 0 0 1px rgba(20,24,22,.07), 0 18px 48px -12px rgba(20,24,22,.28);
  animation: wr-panel .36s ${SOFT};
}
.docked .body iframe { height: var(--wr-h); }
.docked.right .dialog { transform-origin: 100% 100%; }
.docked.left .dialog { transform-origin: 0 100%; }
.closing { pointer-events: none; animation: wr-fade-out .2s ease forwards; }
.closing .dialog { animation: wr-sheet-out .2s cubic-bezier(.4,0,1,1) forwards; }
.closing.docked .dialog { animation: wr-panel-out .16s ease-in forwards; }
.inline { position: relative; display: block; width: 100%; }
.inline iframe { display: block; width: 100%; height: 640px; border: 0; background: transparent; }
.fallback {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; padding: 24px; text-align: center; background: #fff; color: #1f2937; font: 400 15px/1.5 ${FONT};
}
.fallback[hidden] { display: none; }
.fallback a { color: inherit; font-weight: 600; text-decoration: underline; }
.sentinel { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-height: 480px) {
  .dialog { max-width: none; --wr-h: 100%; border-radius: 0; }
  .body iframe { height: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .overlay, .dialog, .launcher, .close, iframe, .splash, .splash * { animation: none !important; transition: none !important; }
}
@keyframes wr-shimmer { from { background-position: 100% 0; } to { background-position: 0 0; } }
@keyframes wr-fade { from { opacity: 0; } }
@keyframes wr-rise { from { opacity: 0; transform: translateY(12px); } }
@keyframes wr-sheet { from { transform: translateY(100%); } }
@keyframes wr-panel { from { opacity: 0; transform: translateY(16px) scale(.94); } }
@keyframes wr-fade-out { to { opacity: 0; } }
@keyframes wr-sheet-out { to { transform: translateY(100%); } }
@keyframes wr-panel-out { to { opacity: 0; transform: translateY(8px) scale(.97); } }
`;

type IconPart = [tag: string, attributes: Record<string, string>];

const CALENDAR_ICON: IconPart[] = [
  ["rect", { x: "3", y: "4", width: "18", height: "18", rx: "2" }],
  ["path", { d: "M16 2v4M8 2v4M3 10h18" }],
];
const CLOSE_ICON: IconPart[] = [["path", { d: "M18 6 6 18M6 6l12 12" }]];

/** Icône construite élément par élément (pas d'innerHTML : sites en Trusted Types). */
function icon(doc: Document, size: number, parts: IconPart[]): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = doc.createElementNS(NS, "svg");
  const attributes: Record<string, string> = {
    width: String(size),
    height: String(size),
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.5",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    focusable: "false",
  };
  for (const [k, v] of Object.entries(attributes)) svg.setAttribute(k, v);
  for (const [tag, attrs] of parts) {
    const el = doc.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  }
  return svg;
}

function addStyles(root: ShadowRoot, doc: Document) {
  // Feuille construite si possible : non bloquée par une politique de
  // sécurité (style-src) du site du restaurant ; <style> sinon.
  try {
    const Sheet = (doc.defaultView as (Window & typeof globalThis) | null)?.CSSStyleSheet;
    if (Sheet && "adoptedStyleSheets" in root && typeof Sheet.prototype.replaceSync === "function") {
      const sheet = new Sheet();
      sheet.replaceSync(WIDGET_CSS);
      root.adoptedStyleSheets = [sheet];
      return;
    }
  } catch {
    /* repli ci-dessous */
  }
  const style = doc.createElement("style");
  style.textContent = WIDGET_CSS;
  root.appendChild(style);
}

// ---------------------------------------------------------------------------
// Widget
// ---------------------------------------------------------------------------

export interface WidgetEnv {
  win: Window;
  doc: Document;
  /** Origine du site de réservation (adresse du script) */
  origin: string;
  apiBase: string;
  fetch?: typeof fetch;
}

interface Frame {
  iframe: HTMLIFrameElement;
  fallback: HTMLElement;
  inline: boolean;
  url: string;
  ready: boolean;
  timer: number;
}

export interface WidgetHandle {
  api: WelloRestoApi;
  /** Charge la configuration et affiche le widget (une seule fois) */
  start: () => Promise<void>;
  isOpen: () => boolean;
  /** Retire le widget et ses écouteurs (tests) */
  destroy: () => void;
  /** Racines Shadow DOM (tests) */
  roots: () => { floating: ShadowRoot | null; inline: ShadowRoot | null };
}

function warn(message: string) {
  try {
    console.warn(`${LOG} ${message}`);
  } catch {
    /* console absente */
  }
}

/** Exécute sans jamais laisser passer une erreur vers la page du restaurant. */
function safe(fn: () => void) {
  try {
    fn();
  } catch (e) {
    warn(String(e));
  }
}

export function createWidget(attrs: WidgetAttributes, env: WidgetEnv): WidgetHandle {
  const { win, doc, origin, apiBase } = env;
  const texts = widgetTexts[attrs.lang];
  const visit = randomUUID();
  const host = (win.location.hostname || "").toLowerCase();
  const parent = win.location.origin && win.location.origin !== "null" ? win.location.origin : "";

  let settings = mergeSettings(attrs, null, texts);
  let started = false;
  let enabled = false;
  let open = false;
  let everOpened = false;
  let pendingOpen: OpenTrigger | null = null;
  let autoTimer = 0;
  let closeTimer = 0;
  let returnFocus: HTMLElement | null = null;
  let previousOverflow: string | null = null;
  let preconnected = false;

  let floatingHost: HTMLElement | null = null;
  let floatingRoot: ShadowRoot | null = null;
  let launcher: HTMLButtonElement | null = null;
  let overlay: HTMLElement | null = null;
  let dialog: HTMLElement | null = null;
  let closeButton: HTMLButtonElement | null = null;
  let sentinels: HTMLElement[] = [];
  let dialogFrame: Frame | null = null;
  let inlineHost: HTMLElement | null = null;
  let inlineRoot: ShadowRoot | null = null;
  let inlineFrame: Frame | null = null;
  let observer: IntersectionObserver | null = null;
  const cleanups: Array<() => void> = [];

  function listen<K extends string>(
    target: EventTarget,
    type: K,
    handler: (event: Event) => void,
    options?: AddEventListenerOptions
  ) {
    const wrapped = (event: Event) => safe(() => handler(event));
    target.addEventListener(type, wrapped, options);
    cleanups.push(() => target.removeEventListener(type, wrapped, options));
  }

  // --- Mesure d'audience (sans effet en aperçu, erreurs ignorées) ---
  function track(type: "widget_load" | "widget_open", detail?: OpenTrigger) {
    if (attrs.preview) return;
    try {
      const body = JSON.stringify({
        visit_id: visit,
        events: [
          {
            type,
            slug: attrs.slug,
            channel: "widget",
            ...(attrs.source ? { source: attrs.source } : {}),
            ...(host ? { host } : {}),
            ...(detail ? { detail } : {}),
          },
        ],
      });
      const url = `${apiBase}/rsv/events`;
      const nav = win.navigator;
      const BlobCtor = (win as Window & typeof globalThis).Blob ?? Blob;
      if (nav && typeof nav.sendBeacon === "function" && nav.sendBeacon(url, new BlobCtor([body], { type: "text/plain" }))) {
        return;
      }
      const f = env.fetch;
      if (f) {
        void f(url, {
          method: "POST",
          body,
          keepalive: true,
          credentials: "omit",
          headers: { "Content-Type": "text/plain" },
        }).catch(() => undefined);
      }
    } catch {
      /* mesure perdue, sans effet */
    }
  }

  function preconnect() {
    if (preconnected) return;
    preconnected = true;
    try {
      const link = doc.createElement("link");
      link.rel = "preconnect";
      link.href = origin;
      doc.head?.appendChild(link);
    } catch {
      /* sans effet */
    }
  }

  // --- Cadre du parcours ---
  function makeFrame(container: HTMLElement, inline: boolean): Frame {
    const url = frameUrl(origin, attrs, settings, { visit, host, parent, inline });
    const iframe = doc.createElement("iframe");
    iframe.title = texts.dialogLabel;
    iframe.setAttribute("allow", "payment");
    // Affiché une fois la page arrivée : pas de rectangle vide qui clignote
    iframe.addEventListener("load", () => iframe.classList.add("shown"));
    iframe.src = url;

    // Chargement WelloResto pendant que le parcours arrive (même rendu que lui)
    const splash = doc.createElement("div");
    splash.className = "splash";
    splash.setAttribute("aria-hidden", "true");
    const name = doc.createElement("b");
    name.textContent = "WelloResto";
    splash.append(doc.createElement("i"), name);

    const fallback = doc.createElement("div");
    fallback.className = "fallback";
    fallback.hidden = true;
    const text = doc.createElement("p");
    text.textContent = texts.fallback;
    const link = doc.createElement("a");
    link.href = publicBookingUrl(origin, attrs);
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = texts.openInNewTab;
    fallback.append(text, link);

    container.append(iframe, splash, fallback);
    const frame: Frame = { iframe, fallback, inline, url, ready: false, timer: 0 };
    frame.timer = win.setTimeout(() => {
      if (!frame.ready) fallback.hidden = false;
    }, READY_TIMEOUT_MS);
    return frame;
  }

  function frameReady(frame: Frame) {
    frame.ready = true;
    frame.iframe.classList.add("shown");
    win.clearTimeout(frame.timer);
    frame.fallback.hidden = true;
  }

  // --- Fenêtre ---
  function buildFloating() {
    if (floatingRoot) return;
    floatingHost = doc.createElement("div");
    floatingHost.setAttribute("data-welloresto-widget", "");
    floatingRoot = floatingHost.attachShadow({ mode: "open" });
    addStyles(floatingRoot, doc);
    doc.body.appendChild(floatingHost);
  }

  const side = () => (settings.position === "bottom-left" ? "left" : "right");

  function showLauncher() {
    buildFloating();
    if (!floatingRoot || launcher) return;
    launcher = doc.createElement("button");
    launcher.type = "button";
    launcher.className = `launcher ${side()}`;
    launcher.style.setProperty("--wr-color", settings.color);
    launcher.style.setProperty("--wr-text", readableTextOn(settings.color));
    launcher.setAttribute("aria-haspopup", "dialog");
    launcher.setAttribute("aria-expanded", "false");
    launcher.appendChild(icon(doc, 18, CALENDAR_ICON));
    const label = doc.createElement("span");
    label.textContent = settings.buttonText;
    launcher.appendChild(label);
    listen(launcher, "click", () => open_("button"));
    listen(launcher, "pointerenter", preconnect);
    listen(launcher, "focus", preconnect);
    listen(launcher, "touchstart", preconnect, { passive: true });
    floatingRoot.appendChild(launcher);
  }

  function buildDialog() {
    buildFloating();
    if (!floatingRoot || overlay) return;
    overlay = doc.createElement("div");
    overlay.className = "overlay";
    overlay.hidden = true;

    const start = doc.createElement("span");
    start.className = "sentinel";
    const end = doc.createElement("span");
    end.className = "sentinel";

    dialog = doc.createElement("div");
    dialog.className = "dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", texts.dialogLabel);

    closeButton = doc.createElement("button");
    closeButton.type = "button";
    closeButton.className = "close";
    closeButton.setAttribute("aria-label", texts.close);
    closeButton.title = texts.close;
    closeButton.appendChild(icon(doc, 20, CLOSE_ICON));
    listen(closeButton, "click", () => close());

    const body = doc.createElement("div");
    body.className = "body";
    dialog.append(closeButton, body);
    overlay.append(start, dialog, end);

    // Clic sur le voile (hors de la fenêtre) : fermeture
    listen(overlay, "click", (event) => {
      if (event.target === overlay) close();
    });
    // Focus piégé (fenêtre par-dessus la page) : avant la fenêtre → le parcours ; après → « Fermer »
    listen(start, "focus", () => (dialogFrame?.iframe ?? closeButton)?.focus());
    listen(end, "focus", () => closeButton?.focus());

    sentinels = [start, end];
    floatingRoot.appendChild(overlay);
    dialogFrame = makeFrame(body, false);
    // Fenêtre redimensionnée, téléphone tourné
    listen(win, "resize", () => {
      if (open) applyMode();
    });
  }

  function isDocked(): boolean {
    return typeof win.matchMedia === "function" && win.matchMedia(DOCKED_QUERY).matches;
  }

  /** Panneau ancré, ou fenêtre par-dessus la page (défilement bloqué). */
  function applyMode() {
    if (!overlay || !dialog) return;
    const docked = isDocked();
    overlay.className = docked ? `overlay docked ${side()}` : "overlay";
    if (docked) dialog.removeAttribute("aria-modal");
    else dialog.setAttribute("aria-modal", "true");
    for (const s of sentinels) s.tabIndex = docked ? -1 : 0;
    lockScroll(!docked);
  }

  function lockScroll(lock: boolean) {
    const style = doc.documentElement.style;
    if (lock && previousOverflow === null) {
      previousOverflow = style.overflow;
      style.overflow = "hidden";
    } else if (!lock && previousOverflow !== null) {
      style.overflow = previousOverflow;
      previousOverflow = null;
    }
  }

  function activeElement(): HTMLElement | null {
    let el: Element | null = doc.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el instanceof (win as Window & typeof globalThis).HTMLElement && el !== doc.body ? el : null;
  }

  function open_(trigger: OpenTrigger) {
    if (!started) {
      pendingOpen = trigger;
      return;
    }
    if (!enabled || open) return;
    buildDialog();
    if (!overlay) return;
    returnFocus = activeElement();
    win.clearTimeout(closeTimer);
    overlay.hidden = false;
    open = true;
    everOpened = true;
    win.clearTimeout(autoTimer);
    applyMode();
    if (launcher) {
      launcher.setAttribute("aria-expanded", "true");
      launcher.hidden = true;
    }
    // Panneau ouvert tout seul : ne pas interrompre le visiteur
    if (trigger !== "auto" || !isDocked()) closeButton?.focus();
    track("widget_open", trigger);
  }

  /** Le visiteur a-t-il des animations (navigateur et préférence) ? */
  function animated(): boolean {
    return (
      typeof overlay?.getAnimations === "function" &&
      typeof win.matchMedia === "function" &&
      !win.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function close() {
    if (!open || !overlay) return;
    const closed = overlay;
    if (animated()) {
      // Le widget est fermé tout de suite ; seule la fenêtre finit de sortir
      closed.classList.add("closing");
      closeTimer = win.setTimeout(() => {
        closed.hidden = true;
      }, CLOSE_MS);
    } else {
      closed.hidden = true;
    }
    open = false;
    if (launcher) {
      launcher.setAttribute("aria-expanded", "false");
      launcher.hidden = false;
    }
    lockScroll(false);
    if (win.location.hash === RESERVATION_HASH) {
      try {
        win.history.replaceState(win.history.state, "", win.location.pathname + win.location.search);
      } catch {
        /* adresse gardée */
      }
    }
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus();
  }

  function toggle(trigger: OpenTrigger) {
    if (open) close();
    else open_(trigger);
  }

  // --- Mode dans la page ---
  function mountInline(el: Element) {
    inlineHost = doc.createElement("div");
    inlineHost.setAttribute("data-welloresto-inline", "");
    inlineRoot = inlineHost.attachShadow({ mode: "open" });
    addStyles(inlineRoot, doc);
    const container = doc.createElement("div");
    container.className = "inline";
    inlineRoot.appendChild(container);
    el.appendChild(inlineHost);

    const show = () => {
      if (inlineFrame) return;
      inlineFrame = makeFrame(container, true);
      track("widget_open", "inline");
    };
    const IO = (win as Window & typeof globalThis).IntersectionObserver;
    if (typeof IO === "function") {
      observer = new IO(
        (entries) =>
          safe(() => {
            if (entries.some((e) => e.isIntersecting)) {
              observer?.disconnect();
              observer = null;
              show();
            }
          }),
        { rootMargin: "200px" }
      );
      observer.observe(el);
    } else {
      show();
    }
  }

  // --- Messages du parcours (origine et cadre vérifiés) ---
  function onMessage(event: Event) {
    const message = event as MessageEvent;
    if (message.origin !== origin) return;
    const data = message.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object" || typeof data.type !== "string") return;
    const frame = [dialogFrame, inlineFrame].find(
      (f): f is Frame => !!f && !!message.source && f.iframe.contentWindow === message.source
    );
    if (!frame) return;
    switch (data.type) {
      case "wr:ready":
        frameReady(frame);
        break;
      case "wr:resize": {
        const h = Number(data.height);
        if (!Number.isFinite(h) || h <= 0) break;
        const height = `${Math.min(Math.max(Math.round(h), 200), 10000)}px`;
        if (frame.inline) frame.iframe.style.height = height;
        // Fenêtre fermée : le parcours, masqué, mesure n'importe quoi
        else if (open) dialog?.style.setProperty("--wr-height", height);
        break;
      }
      case "wr:close":
        if (frame.inline) frame.iframe.src = frame.url;
        else close();
        break;
      case "wr:booking_confirmed":
        bookingConfirmed(data);
        break;
    }
  }

  function bookingConfirmed(data: Record<string, unknown>) {
    const detail = {
      party_size: typeof data.party_size === "number" ? data.party_size : undefined,
      date: typeof data.date === "string" ? data.date : undefined,
      status: typeof data.status === "string" ? data.status : undefined,
    };
    try {
      const Custom = (win as Window & typeof globalThis).CustomEvent ?? CustomEvent;
      win.dispatchEvent(new Custom("welloresto:booking-confirmed", { detail }));
    } catch {
      /* sans effet */
    }
    try {
      const layer = (win as Window & { dataLayer?: { push?: (v: unknown) => void } }).dataLayer;
      if (layer && typeof layer.push === "function") {
        layer.push({ event: "welloresto_booking_confirmed", party_size: detail.party_size });
      }
    } catch {
      /* sans effet */
    }
  }

  // --- Déclencheurs du site ---
  function onClick(event: Event) {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const action = target.closest("[data-wr-action]");
    if (action) {
      const value = (action.getAttribute("data-wr-action") ?? "").trim().toLowerCase();
      event.preventDefault();
      if (value === "close") close();
      else if (value === "toggle") toggle("link");
      else open_("link");
      return;
    }
    const link = target.closest("a[href]") as HTMLAnchorElement | null;
    if (link && isReservationLink(link)) {
      event.preventDefault();
      open_("link");
    }
  }

  function isReservationLink(link: HTMLAnchorElement): boolean {
    const href = link.getAttribute("href") ?? "";
    if (href === RESERVATION_HASH) return true;
    if (link.hash !== RESERVATION_HASH) return false;
    return link.origin === win.location.origin && link.pathname === win.location.pathname;
  }

  function onKeydown(event: Event) {
    if (!open || (event as KeyboardEvent).key !== "Escape" || event.defaultPrevented) return;
    // À côté du panneau, la page garde sa touche Échap
    if (isDocked() && doc.activeElement !== floatingHost) return;
    event.preventDefault();
    close();
  }

  function onHashChange() {
    if (win.location.hash === RESERVATION_HASH) open_("link");
  }

  async function loadConfig(): Promise<WidgetConfig | null> {
    const f = env.fetch;
    if (!f) return null;
    const Abort = (win as Window & typeof globalThis).AbortController;
    const controller = typeof Abort === "function" ? new Abort() : null;
    let timer = 0;
    const timeout = new Promise<null>((resolve) => {
      timer = win.setTimeout(() => {
        controller?.abort();
        resolve(null);
      }, CONFIG_TIMEOUT_MS);
    });
    const request = (async () => {
      try {
        const res = await f(`${apiBase}/rsv/${encodeURIComponent(attrs.slug)}/widget-config`, {
          credentials: "omit",
          headers: { Accept: "application/json" },
          ...(controller ? { signal: controller.signal } : {}),
        });
        if (!res.ok) return null;
        return parseConfig(await res.json());
      } catch {
        return null;
      }
    })();
    try {
      return await Promise.race([request, timeout]);
    } finally {
      win.clearTimeout(timer);
    }
  }

  function whenDomReady(): Promise<void> {
    if (doc.readyState !== "loading" && doc.body) return Promise.resolve();
    return new Promise((resolve) => {
      listen(doc, "DOMContentLoaded", () => resolve(), { once: true });
    });
  }

  let startPromise: Promise<void> | null = null;
  function start(): Promise<void> {
    if (!startPromise) startPromise = run();
    return startPromise;
  }

  async function run() {
    try {
      const [config] = await Promise.all([loadConfig(), whenDomReady()]);
      if (config && !config.enabled && !attrs.preview) {
        warn(
          `La réservation en ligne n'est pas proposée pour « ${attrs.slug} » (widget désactivé, établissement inconnu ou réservation en ligne fermée).`
        );
        started = true;
        pendingOpen = null;
        return;
      }
      if (!config) warn("Réglages du widget indisponibles : valeurs par défaut.");
      settings = mergeSettings(attrs, config, texts);
      enabled = true;

      listen(doc, "click", onClick);
      listen(doc, "keydown", onKeydown);
      listen(win, "hashchange", onHashChange);
      listen(win, "message", onMessage);

      const inlineEl = doc.querySelector("[data-wr-booking-inline]");
      if (inlineEl) mountInline(inlineEl);
      else if (settings.showButton) showLauncher();
      track("widget_load");

      started = true;
      if (pendingOpen) {
        const trigger = pendingOpen;
        pendingOpen = null;
        open_(trigger);
      } else if (win.location.hash === RESERVATION_HASH) {
        open_("link");
      }

      if (
        !inlineEl &&
        settings.autoOpenSeconds > 0 &&
        (attrs.preview || arrivesFromOutside(doc.referrer, host))
      ) {
        autoTimer = win.setTimeout(() => {
          safe(() => {
            if (!everOpened) open_("auto");
          });
        }, settings.autoOpenSeconds * 1000);
      }
    } catch (e) {
      started = true;
      warn(String(e));
    }
  }

  const api: WelloRestoApi = {
    open: () => safe(() => open_("api")),
    close: () => safe(close),
    toggle: () => safe(() => toggle("api")),
    version: WIDGET_VERSION,
  };

  return {
    api,
    start,
    isOpen: () => open,
    roots: () => ({ floating: floatingRoot, inline: inlineRoot }),
    destroy: () => {
      safe(() => {
        if (open) close();
        win.clearTimeout(autoTimer);
        win.clearTimeout(closeTimer);
        for (const f of [dialogFrame, inlineFrame]) if (f) win.clearTimeout(f.timer);
        observer?.disconnect();
        for (const c of cleanups.splice(0)) c();
        floatingHost?.remove();
        inlineHost?.remove();
      });
    },
  };
}

// ---------------------------------------------------------------------------
// Démarrage depuis la balise <script>
// ---------------------------------------------------------------------------

type WindowWithWidget = Window & { WelloResto?: WelloRestoApi };

/** Origine du site de réservation, lue dans l'adresse du script. */
export function scriptOrigin(script: Element, fallback = ""): string {
  try {
    const src = script.getAttribute("src");
    if (src) {
      const url = new URL(src, script.ownerDocument?.baseURI);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    }
  } catch {
    /* repli ci-dessous */
  }
  return fallback;
}

export function bootWidget(
  script: Element | null,
  options: Partial<WidgetEnv> = {}
): WidgetHandle | null {
  try {
    const win = options.win ?? window;
    const doc = options.doc ?? document;
    const w = win as WindowWithWidget;
    if (w.WelloResto) {
      warn("Le script du widget est déjà chargé sur cette page : le second est ignoré.");
      return null;
    }
    const el = script ?? doc.querySelector("script[data-restaurant]");
    const attrs = el ? readAttributes(el, win.location.search) : null;
    if (!el || !attrs) {
      warn("Attribut data-restaurant manquant sur la balise du widget.");
      return null;
    }
    const origin = options.origin ?? scriptOrigin(el);
    if (!origin) {
      warn("Adresse du script illisible : le widget ne peut pas s'afficher.");
      return null;
    }
    const fetchFn = options.fetch ?? (typeof win.fetch === "function" ? win.fetch.bind(win) : undefined);
    const handle = createWidget(attrs, {
      win,
      doc,
      origin,
      apiBase: (options.apiBase ?? "").replace(/\/+$/, ""),
      fetch: fetchFn,
    });
    w.WelloResto = handle.api;
    void handle.start();
    return handle;
  } catch (e) {
    warn(String(e));
    return null;
  }
}
