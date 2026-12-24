import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  embedContext,
  embedPath,
  notifyBookingConfirmed,
  postToParent,
  readEmbedContext,
  resetEmbedContext,
  startEmbedBridge,
} from "@/lib/embed";

const VISIT = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";

function setUrl(search: string) {
  window.history.replaceState({}, "", `/restaurant/le-bistrot${search}`);
  resetEmbedContext();
}

/** window.parent remplacé : le parcours se croit dans une iframe. */
function fakeParent() {
  const postMessage = vi.fn();
  Object.defineProperty(window, "parent", { configurable: true, get: () => ({ postMessage }) });
  return postMessage;
}

describe("readEmbedContext", () => {
  it("lit et vérifie les paramètres du widget", () => {
    const ctx = readEmbedContext(
      `?embed=1&lang=fr&visit=${VISIT}&src=Instagram&host=www.bistrot.fr&parent=https://www.bistrot.fr/menu&color=%23AA3300`
    );
    expect(ctx).toEqual({
      embedded: true,
      inline: false,
      preview: false,
      lang: "fr",
      visitId: VISIT,
      source: "instagram",
      host: "www.bistrot.fr",
      parentOrigin: "https://www.bistrot.fr",
      color: "#AA3300",
    });
  });

  it("ignore les valeurs mal formées", () => {
    const ctx = readEmbedContext(
      "?embed=1&visit=pas-un-uuid&src=a%20b&host=<script>&parent=javascript:alert(1)&color=red"
    );
    expect(ctx.visitId).toBe("");
    expect(ctx.source).toBe("");
    expect(ctx.host).toBe("");
    expect(ctx.parentOrigin).toBe("");
    expect(ctx.color).toBe("");
  });

  it("hors widget : ni visite, ni site d'origine, ni aperçu", () => {
    const ctx = readEmbedContext(`?visit=${VISIT}&host=bistrot.fr&preview=1&utm_source=newsletter`);
    expect(ctx.embedded).toBe(false);
    expect(ctx.preview).toBe(false);
    expect(ctx.visitId).toBe("");
    expect(ctx.host).toBe("");
    expect(ctx.source).toBe("newsletter");
  });
});

describe("embedPath", () => {
  afterEach(() => setUrl(""));

  it("recopie les paramètres du widget dans les navigations internes", () => {
    setUrl(`?embed=1&lang=fr&visit=${VISIT}&src=site&other=x`);
    expect(embedPath("/restaurant/le-bistrot/booking/AB12")).toBe(
      `/restaurant/le-bistrot/booking/AB12?embed=1&lang=fr&visit=${VISIT}&src=site`
    );
    expect(embedPath("/a?b=1")).toBe(`/a?b=1&embed=1&lang=fr&visit=${VISIT}&src=site`);
  });

  it("ne change rien hors widget", () => {
    setUrl("?src=site");
    expect(embedPath("/restaurant/le-bistrot")).toBe("/restaurant/le-bistrot");
  });
});

describe("messages vers la page du restaurant", () => {
  const originalParent = Object.getOwnPropertyDescriptor(window, "parent");

  beforeEach(() => {
    document.documentElement.className = "";
  });

  afterEach(() => {
    if (originalParent) Object.defineProperty(window, "parent", originalParent);
    else delete (window as { parent?: unknown }).parent;
    document.body.innerHTML = "";
    setUrl("");
  });

  it("aucun message hors widget", () => {
    setUrl("");
    const post = fakeParent();
    postToParent("wr:ready");
    startEmbedBridge();
    expect(post).not.toHaveBeenCalled();
    expect(document.documentElement.classList.contains("wr-embed")).toBe(false);
  });

  it("vise l'origine de la page du restaurant", () => {
    setUrl(`?embed=1&parent=${encodeURIComponent("https://www.bistrot.fr")}`);
    const post = fakeParent();
    postToParent("wr:close");
    expect(post).toHaveBeenCalledWith({ type: "wr:close" }, "https://www.bistrot.fr");
  });

  it("signale le chargement et transmet Échap quand aucune fenêtre n'est ouverte", () => {
    setUrl("?embed=1&parent=https://www.bistrot.fr");
    const post = fakeParent();
    startEmbedBridge();
    expect(document.documentElement.classList.contains("wr-embed")).toBe(true);
    expect(post).toHaveBeenCalledWith({ type: "wr:ready" }, "https://www.bistrot.fr");

    post.mockClear();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(post).toHaveBeenCalledWith({ type: "wr:close" }, "https://www.bistrot.fr");

    // Feuille du parcours ouverte : Échap la ferme, pas le widget
    post.mockClear();
    const sheet = document.createElement("div");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("data-state", "open");
    document.body.appendChild(sheet);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(post).not.toHaveBeenCalled();
  });

  it("réservation confirmée : un seul message, sans donnée personnelle, aucun en aperçu", () => {
    setUrl("?embed=1&parent=https://www.bistrot.fr");
    const post = fakeParent();
    const data = { party_size: 4, date: "2026-12-24", status: "confirmed" };
    notifyBookingConfirmed("AB12", data);
    notifyBookingConfirmed("AB12", data);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith({ ...data, type: "wr:booking_confirmed" }, "https://www.bistrot.fr");

    setUrl("?embed=1&preview=1&parent=https://www.bistrot.fr");
    post.mockClear();
    notifyBookingConfirmed("CD34", data);
    expect(post).not.toHaveBeenCalled();
    expect(embedContext().preview).toBe(true);
  });
});
