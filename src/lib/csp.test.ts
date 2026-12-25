import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveApiBase } from "./apiBaseUrl";
import { contentSecurityPolicy, withPolicy } from "./csp";

const API = "https://api.example.test";
const directive = (name: string) =>
  contentSecurityPolicy(API)
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.split(" ")
    .slice(1);

describe("politique de sécurité", () => {
  it("n'exécute que nos scripts et ceux de Stripe", () => {
    const scripts = directive("script-src")!;
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts.filter((s) => s !== "'self'").every((s) => s.endsWith(".stripe.com"))).toBe(true);
  });

  it("autorise l'API de l'environnement, sans son chemin", () => {
    expect(contentSecurityPolicy(`${API}/v1`)).toContain(`connect-src 'self' ${API} `);
    expect(resolveApiBase(" https://api.example.test/ ")).toBe(API);
    expect(resolveApiBase(undefined)).toContain("staging");
  });

  it("est posée avant toute ressource de la page, qui n'a aucun script en ligne", () => {
    const html = withPolicy(readFileSync("index.html", "utf8"), API);
    const at = html.indexOf("Content-Security-Policy");
    expect(at).toBeGreaterThan(0);
    for (const tag of ["<link", "<style", "<script"]) expect(html.indexOf(tag)).toBeGreaterThan(at);
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)/);
    expect(() => withPolicy("<html></html>", API)).toThrow();
  });
});
