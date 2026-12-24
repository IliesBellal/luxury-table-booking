import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api";
import Index from "@/pages/Index";

vi.mock("@/lib/audience", () => ({ trackStep: vi.fn(), audienceContext: () => ({}) }));

const merchant = {
  timezone: "Europe/Paris",
  business_name: "Le Bistrot",
  phone: "+33 3 87 00 00 00",
  logo_url: "",
  handicap_access: false,
  max_booking_horizon_days: 60,
  address: { street_number: "1", street: "rue de la Gare", zip_code: "57000", city: "Metz" },
};

const info = (over: Record<string, unknown> = {}) =>
  ({ merchant, openDays: [0, 1, 2, 3, 4, 5, 6], minimumPartySize: 1, maximumPartySize: 12, ...over }) as unknown as api.RestaurantInfo;

const slot = (time: string, available = true) => ({ time, available, hoo_id: time < "15:00" ? "a" : "b" });
let availability: ReturnType<typeof vi.spyOn>;

function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/restaurant/le-bistrot"]}>
        <Routes>
          <Route path="/restaurant/:slug" element={<Index />} />
          <Route path="/restaurant/:slug/booking/:bookingNumber" element={<p>page de la réservation</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T09:00:00+01:00") });
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(api, "getOpenHours").mockResolvedValue(info());
  availability = vi.spyOn(api, "getAvailability");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const requested = () => availability.mock.calls.map((c: unknown[]) => [c[1], c[2]]);

describe("parcours de réservation", () => {
  it("premier jour libre présélectionné, un appui sur l'horaire mène aux coordonnées", async () => {
    availability.mockImplementation(async (_: string, date: string) => [
      slot("12:00", date === "2026-12-26"),
      slot("19:00", date === "2026-12-26"),
    ]);
    const create = vi.spyOn(api, "createBooking").mockResolvedValue({
      booking: { booking_number: "AB12", status: "confirmed" },
    } as unknown as Awaited<ReturnType<typeof api.createBooking>>);
    show();
    // Un service déroulé à la fois, le premier qui a des horaires
    await screen.findByRole("button", { name: "12:00" }, { timeout: 4000 });
    expect(screen.queryByRole("button", { name: "19:00" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Soir/ }));
    expect(screen.queryByRole("button", { name: "12:00" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "19:00" }));
    expect(requested()).toEqual([
      ["2026-12-24", 2],
      ["2026-12-25", 2],
      ["2026-12-26", 2],
    ]);

    // Envoi incomplet : premier champ en erreur sous le curseur
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer la réservation" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Prénom"));
    expect(screen.getByLabelText("Prénom").getAttribute("aria-invalid")).toBe("true");
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Prénom"), { target: { value: "Camille" } });

    // Revenir changer l'horaire garde la saisie
    fireEvent.click(screen.getByRole("button", { name: "Modifier" }));
    // Au retour, le service de l'horaire choisi est déroulé
    expect((await screen.findByRole("button", { name: "19:00" })).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /^Midi/ }));
    fireEvent.click(screen.getByRole("button", { name: "12:00" }));
    expect(((await screen.findByLabelText("Prénom")) as HTMLInputElement).value).toBe("Camille");

    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Martin" } });
    fireEvent.change(screen.getByLabelText("Téléphone"), { target: { value: "06 12 34 56 78" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "c@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));
    await screen.findByText("page de la réservation");
    expect(create.mock.calls[0][1]).toMatchObject({ date: "2026-12-26", time: "12:00", partySize: 2 });
  });

  it("aucun jour libre : recherche bornée, retour au premier jour, liste d'attente proposée", async () => {
    availability.mockResolvedValue([slot("19:00", false)]);
    show();
    await screen.findByRole("button", { name: "Rejoindre la liste d'attente" }, { timeout: 4000 });
    expect(requested()).toHaveLength(6);
    expect(screen.getByText("Complet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "jeudi 24 décembre" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("le choix du visiteur n'est pas remplacé, même un jour complet", async () => {
    availability.mockImplementation(async (_: string, date: string) => [slot("19:00", date !== "2026-12-27")]);
    show();
    await screen.findByRole("button", { name: "19:00" });
    fireEvent.click(screen.getByRole("button", { name: "dimanche 27 décembre" }));
    await screen.findByText("Complet");
    expect(requested().at(-1)).toEqual(["2026-12-27", 2]);
    expect(screen.getByRole("button", { name: "dimanche 27 décembre" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("grands groupes : compteur au-delà de 7, téléphone au-delà du maximum", async () => {
    availability.mockResolvedValue([slot("19:00")]);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Plus de convives" }));
    fireEvent.click(screen.getByRole("button", { name: "Plus de convives" }));
    await waitFor(() => expect(requested().at(-1)).toEqual(["2026-12-24", 9]));
    fireEvent.click(screen.getByRole("button", { name: "Plus de 12 ?" }));
    expect(screen.getByRole("link", { name: "+33 3 87 00 00 00" }).getAttribute("href")).toBe("tel:+33 3 87 00 00 00");
  });
});
