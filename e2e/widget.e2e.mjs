// Parcours de bout en bout du widget (docs/reservation-widget.md §11 de l'API),
// dans un vrai navigateur, sur deux origines différentes :
//   - site de réservation construit (dist/, `vite preview`) : http://localhost:4173
//   - faux site de restaurant qui colle le code du widget  : http://localhost:5510
// L'API est simulée (aucune requête ne sort de la machine : tout autre appel
// externe est coupé). Lancer après `npm run build` : `npm run test:widget-e2e`.

import http from "node:http";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { preview } from "vite";

const SITE = "http://localhost:4173";
const HOST_PORT = 5510;
const HOST = `http://localhost:${HOST_PORT}`;
const SLUG = "le-bistrot";
const SHOTS = process.env.WIDGET_E2E_SHOTS || "";

// --- Faux site du restaurant -------------------------------------------------

const page = (body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Le Bistrot</title>
<style>body{font-family:Georgia,serif;margin:0;padding:32px;background:#faf8f5;color:#333}main{max-width:720px;margin:auto}</style>
</head><body><main><h1>Le Bistrot</h1><p>Cuisine de saison.</p>${body}</main>
<script>window.__confirmed=[];addEventListener("welloresto:booking-confirmed",function(e){window.__confirmed.push(e.detail)});window.dataLayer=[];</script>
<script src="${SITE}/widget/v1.js" data-restaurant="${SLUG}" data-source="site" async></script>
</body></html>`;

const PAGES = {
  "/": page('<button id="site-button" data-wr-action="open">Réserver depuis le site</button><p style="height:1500px"></p>'),
  "/inline": page('<div data-wr-booking-inline></div><p>Bas de page</p>'),
};

function startHostSite() {
  const server = http.createServer((req, res) => {
    const html = PAGES[(req.url || "/").split("?")[0]];
    res.writeHead(html ? 200 : 404, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html || "");
  });
  return new Promise((resolve) => server.listen(HOST_PORT, () => resolve(server)));
}

// --- API simulée ---------------------------------------------------------------

const merchant = {
  merchant_id: "2",
  timezone: "Europe/Paris",
  logo_url: "",
  business_name: "Le Bistrot",
  handicap_access: true,
  phone: "+33 3 87 00 00 00",
  design: { primary_color: "#1F3D7A", text_color_on_primary_color: "#FFFFFF" },
  address: { street_number: "1", street: "rue de la Gare", zip_code: "57000", city: "Metz" },
  default_booking_duration: 90,
  slot_interval_minutes: 30,
  reserve_maximum_party_size: 8,
  reserve_minimum_party_size: 1,
  first_booking_offset_minutes: 0,
  last_booking_offset_minutes: 0,
  max_booking_horizon_days: 60,
  pending_expiration_hours: 24,
  cancelable_by_customer: true,
  cancel_booking_limit_offset_hours: 2,
  auto_accept_reserve_bookings: true,
};

const booking = (date) => ({
  booking_number: "AB12CD",
  status: "confirmed",
  party_size: 2,
  date_from: `${date}T19:00:00+01:00`,
  duration_minutes: 90,
  cancelable: true,
  modifiable: true,
  remaining_updates: 3,
  merchant: {
    business_name: merchant.business_name,
    phone: merchant.phone,
    address: merchant.address,
    logo_url: "",
    design: merchant.design,
    timezone: merchant.timezone,
  },
});

const recorded = { events: [], creates: [], external: [] };
let bookedDate = "";

function cors(extra = {}) {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type, idempotency-key, accept",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    ...extra,
  };
}

const json = (route, data, status = 200) =>
  route.fulfill({ status, headers: cors({ "Content-Type": "application/json" }), body: JSON.stringify({ id: "e2e", data }) });

async function handle(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin === SITE || url.origin === HOST) return route.continue();
  if (!url.pathname.startsWith("/rsv/")) {
    recorded.external.push(url.origin);
    return route.abort();
  }
  if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors() });
  const path = url.pathname.replace(/^\/rsv\//, "");

  if (path === "events") {
    try {
      recorded.events.push(JSON.parse(request.postData() || "{}"));
    } catch {
      recorded.events.push({ unreadable: true });
    }
    return route.fulfill({ status: 204, headers: cors() });
  }
  if (path === `${SLUG}/widget-config`) {
    return json(route, {
      enabled: true,
      color: "#7A1F3D",
      position: "bottom-right",
      show_button: true,
      auto_open_seconds: 0,
      languages: ["fr"],
    });
  }
  if (path === `${SLUG}/open-hours`) {
    return json(route, { status: "1", open_days: [1, 2, 3, 4, 5, 6, 7], maximum_party_size: 8, merchant });
  }
  if (path === `${SLUG}/booking-availability`) {
    // Rien aujourd'hui, quelle que soit l'heure du test : le parcours passe au
    // premier jour qui a des horaires.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: merchant.timezone }).format(new Date());
    const open = !url.search.includes(today);
    return json(route, {
      status: "1",
      slots: [
        { time: "19:00", available: open },
        { time: "19:30", available: open },
        { time: "20:00", available: false },
      ],
    });
  }
  if (path === `${SLUG}/booking/create`) {
    const body = JSON.parse(request.postData() || "{}");
    recorded.creates.push(body);
    bookedDate = String(body.booking?.start_date || "").slice(0, 10);
    return json(route, { status: "1", booking: booking(bookedDate) });
  }
  if (path === `${SLUG}/booking/AB12CD`) {
    return json(route, { status: "1", booking: booking(bookedDate || "2026-12-24") });
  }
  return json(route, { status: "-4" });
}

// --- Parcours ----------------------------------------------------------------

async function bookInFrame(frame) {
  await frame.getByRole("heading", { name: "Réserver une table" }).waitFor();
  // Les horaires du premier jour ouvert sont là sans rien toucher ; on en
  // choisit un autre dans le calendrier.
  await frame.getByRole("button", { name: "19:00" }).waitFor();
  await frame.getByRole("button", { name: "Calendrier" }).click();
  await frame.locator('button[name="day"]:not([disabled])').last().click();
  assert.equal(await frame.getByRole("button", { name: "20:00" }).count(), 0, "horaire complet affiché");
  await frame.getByRole("button", { name: "19:00" }).click();
  await frame.getByPlaceholder("Jean", { exact: true }).fill("Camille");
  await frame.getByPlaceholder("Dupont", { exact: true }).fill("Martin");
  await frame.getByPlaceholder("jean@email.com").fill("camille@example.test");
  await frame.getByPlaceholder("+33 6 12 34 56 78").fill("+33 6 12 34 56 78");
  await frame.getByRole("button", { name: "Confirmer la réservation" }).click();
  await frame.getByRole("heading", { name: "Réservation confirmée !" }).waitFor();
}

async function shot(target, name) {
  if (!SHOTS) return;
  await target.waitForTimeout(900); // fin des animations d'entrée
  await target.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function main() {
  const site = await preview({ preview: { port: 4173, strictPort: true }, logLevel: "warn" });
  const host = await startHostSite();
  const browser = await chromium.launch();
  const failures = [];
  const check = async (name, fn) => {
    try {
      await fn();
      console.log(`ok   ${name}`);
    } catch (e) {
      failures.push(name);
      console.log(`FAIL ${name}\n     ${String(e && e.message ? e.message : e).split("\n").join("\n     ")}`);
    }
  };

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    await context.route("**/*", handle);
    const p = await context.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));

    await check("panneau : réservation complète depuis un autre site", async () => {
      await p.goto(`${HOST}/`);
      const launcher = p.locator(".launcher");
      await launcher.waitFor();
      assert.equal((await launcher.textContent()).trim(), "Réserver une table");
      await shot(p, "1-bouton");
      await launcher.click();
      await p.locator('[role="dialog"]').waitFor();
      // À côté de la page, qui reste utilisable
      assert.equal(await p.evaluate(() => document.documentElement.style.overflow), "");
      // (largeur posée : l'ouverture animée agrandit le panneau)
      assert.equal(await p.locator(".dialog").evaluate((e) => e.offsetWidth), 400);
      const frame = p.frameLocator('iframe[title="Réservation"]');
      await bookInFrame(frame);
      await frame.getByRole("button", { name: "Terminer" }).waitFor();
      await shot(p, "2-confirmation");

      const confirmed = await p.evaluate(() => window.__confirmed);
      assert.deepEqual(confirmed, [{ party_size: 2, date: bookedDate, status: "confirmed" }]);
      assert.deepEqual(await p.evaluate(() => window.dataLayer), [
        { event: "welloresto_booking_confirmed", party_size: 2 },
      ]);

      const create = recorded.creates.at(-1);
      assert.equal(create.channel, "widget");
      assert.equal(create.visit_source, "site");
      assert.equal(create.host, "localhost");

      await frame.getByRole("button", { name: "Terminer" }).click();
      await p.locator(".overlay").waitFor({ state: "hidden" });
      assert.equal(await p.evaluate(() => document.documentElement.style.overflow), "");
    });

    await check("mesure d'audience : une visite, canal widget, étapes dans l'ordre", async () => {
      await p.waitForTimeout(2000);
      const events = recorded.events.flatMap((b) => (b.events || []).map((e) => ({ ...e, visit: b.visit_id })));
      const types = events.map((e) => e.type);
      for (const t of ["widget_load", "widget_open", "form_view", "slots_view", "slot_selected", "details_view"]) {
        assert.ok(types.includes(t), `${t} manquant (${types.join(", ")})`);
      }
      assert.equal(new Set(events.map((e) => e.visit)).size, 1, "plusieurs visites");
      assert.ok(events.every((e) => e.channel === "widget" && e.slug === SLUG && e.source === "site"));
      assert.equal(events.find((e) => e.type === "widget_open").detail, "button");
    });

    await check("Échap dans le parcours ferme la fenêtre, focus rendu au bouton du site", async () => {
      await p.goto(`${HOST}/`);
      await p.locator(".launcher").waitFor();
      await p.locator("#site-button").focus();
      await p.keyboard.press("Enter");
      const frame = p.frameLocator('iframe[title="Réservation"]');
      await frame.getByRole("button", { name: "2 personnes" }).click();
      await p.keyboard.press("Escape");
      await p.locator(".overlay").waitFor({ state: "hidden" });
      assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "site-button");
    });

    await check("mode dans la page : hauteur suivie", async () => {
      await p.goto(`${HOST}/inline`);
      const iframe = p.locator('iframe[title="Réservation"]');
      await iframe.waitFor();
      await p.frameLocator('iframe[title="Réservation"]').getByRole("heading", { name: "Réserver une table" }).waitFor();
      await p.waitForFunction(() => {
        const host = document.querySelector("[data-welloresto-inline]");
        const f = host && host.shadowRoot && host.shadowRoot.querySelector("iframe");
        return f && f.style.height && f.style.height !== "640px";
      });
      assert.equal(await p.locator(".launcher").count(), 0);
      await shot(p, "3-dans-la-page");
    });

    await check("mobile : feuille venant du bas, à la hauteur du parcours, sans défilement", async () => {
      const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
      await mobile.route("**/*", handle);
      const m = await mobile.newPage();
      await m.goto(`${HOST}/`);
      await m.locator(".launcher").tap();
      await m.frameLocator('iframe[title="Réservation"]').getByRole("heading", { name: "Réserver une table" }).waitFor();
      await m.frameLocator('iframe[title="Réservation"]').getByRole("button", { name: "19:00" }).waitFor();
      await m.waitForTimeout(600); // fin de l'ouverture
      const box = await m.locator(".dialog").boundingBox();
      assert.ok(box && box.width === 390 && box.y > 32 && Math.round(box.y + box.height) === 844, JSON.stringify(box));
      const page = m.frameLocator('iframe[title="Réservation"]').locator("html");
      assert.ok(await page.evaluate((e) => e.scrollHeight <= e.clientHeight), "le parcours défile");
      assert.equal(await m.evaluate(() => document.documentElement.style.overflow), "hidden");
      await shot(m, "4-mobile");
      await mobile.close();
    });

    await check("aucune erreur JavaScript, aucun appel externe hors API simulée", async () => {
      assert.deepEqual(errors, []);
      // Coupés aussi, mais attendus : polices et Stripe.js, chargés par le
      // site de réservation lui-même (pas par le script du widget).
      const expected = ["https://fonts.googleapis.com", "https://fonts.gstatic.com", "https://js.stripe.com"];
      const unexpected = [...new Set(recorded.external)].filter((o) => !expected.includes(o));
      assert.deepEqual(unexpected, []);
    });
  } finally {
    await browser.close();
    host.close();
    await new Promise((r) => site.httpServer.close(r));
  }

  if (failures.length) {
    console.log(`\n${failures.length} échec(s)`);
    process.exit(1);
  }
  console.log("\nParcours du widget : tout est passé.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
