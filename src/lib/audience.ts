// Mesure d'audience anonyme du parcours (docs/mesure-audience.md R1 à R4 de
// l'API) : étapes vues, envoyées par lots à POST /rsv/events. Ni cookie ni
// identifiant persistant. Toute erreur est ignorée : la mesure ne gêne jamais
// la réservation.

import { API_BASE_URL } from "@/lib/apiBase";
import { embedContext } from "@/lib/embed";

export type RsvEventType = "form_view" | "slots_view" | "slot_selected" | "details_view" | "guarantee_view";

interface QueuedEvent {
  type: RsvEventType;
  slug: string;
  channel: "web" | "widget";
  source?: string;
  host?: string;
}

const FLUSH_DELAY_MS = 1500;
const MAX_BATCH = 25;
/** Visite du site ouvert directement : oubliée après 30 min d'inactivité. */
const VISIT_KEY = "wr:visit";
const VISIT_IDLE_MS = 30 * 60 * 1000;

let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let memoryVisit = "";
const sent = new Set<string>();
let listening = false;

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

/** Visite : celle du widget, sinon une par onglet (comme ScanNOrder). */
export function visitId(now = Date.now()): string {
  const ctx = embedContext();
  if (ctx.embedded) {
    if (!ctx.visitId && !memoryVisit) memoryVisit = randomUUID();
    return ctx.visitId || memoryVisit;
  }
  try {
    const raw = sessionStorage.getItem(VISIT_KEY);
    const stored = raw ? (JSON.parse(raw) as { id?: string; at?: number }) : null;
    const id = stored?.id && stored.at && now - stored.at < VISIT_IDLE_MS ? stored.id : randomUUID();
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ id, at: now }));
    return id;
  } catch {
    if (!memoryVisit) memoryVisit = randomUUID();
    return memoryVisit;
  }
}

function send(events: QueuedEvent[]) {
  if (events.length === 0) return;
  try {
    const body = JSON.stringify({ visit_id: visitId(), events });
    const url = `${API_BASE_URL}/rsv/events`;
    // text/plain : pas de requête préalable, accepté par l'API.
    const blob = new Blob([body], { type: "text/plain" });
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, blob)) {
      return;
    }
    void fetch(url, {
      method: "POST",
      body,
      keepalive: true,
      credentials: "omit",
      headers: { "Content-Type": "text/plain" },
    }).catch(() => undefined);
  } catch {
    /* mesure perdue, sans effet */
  }
}

export function flushEvents() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  while (queue.length > 0) send(queue.splice(0, MAX_BATCH));
}

function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("pagehide", flushEvents);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushEvents();
  });
}

/** Étape vue : une seule fois par chargement de page et par établissement. */
export function trackStep(type: RsvEventType, slug: string) {
  try {
    const ctx = embedContext();
    if (!slug || ctx.preview) return;
    const key = `${type}:${slug}`;
    if (sent.has(key)) return;
    sent.add(key);
    queue.push({
      type,
      slug,
      channel: ctx.embedded ? "widget" : "web",
      ...(ctx.source ? { source: ctx.source } : {}),
      ...(ctx.embedded && ctx.host ? { host: ctx.host } : {}),
    });
    listen();
    if (queue.length >= MAX_BATCH) flushEvents();
    else if (!timer) timer = setTimeout(flushEvents, FLUSH_DELAY_MS);
  } catch {
    /* sans effet */
  }
}

/** Origine envoyée avec la réservation (bookings.source, attribution). */
export function bookingOrigin(): { channel: "web" | "widget"; visit_source?: string; host?: string } {
  const ctx = embedContext();
  return {
    channel: ctx.embedded ? "widget" : "web",
    ...(ctx.source ? { visit_source: ctx.source } : {}),
    ...(ctx.embedded && ctx.host ? { host: ctx.host } : {}),
  };
}

/** Remise à zéro (tests). */
export function resetAudience() {
  queue = [];
  if (timer) clearTimeout(timer);
  timer = null;
  memoryVisit = "";
  sent.clear();
}
