import type { SellerParcel } from "@binah/openapi-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/orders/BNH-2611-0469", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { ParcelView } = await import("@/components/seller/parcel/parcel-view");
const { maskedPhone, markReady, parcelSteps, pickItem } = await import("@/lib/seller-parcel");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const ITEM_IDS = ["0b6f3c1e-0000-4000-8000-000000000001", "0b6f3c1e-0000-4000-8000-000000000002", "0b6f3c1e-0000-4000-8000-000000000003"];
const PICKED_AT = "2026-11-27T09:10:00Z";

function parcel(over: Partial<SellerParcel> = {}, picked = [false, false, false]): SellerParcel {
  return {
    ref: "BNH-2611-0469",
    status: "ACCEPTED",
    mode: "SELLER_DELIVERY",
    shopName: "Librairie des Peuples",
    itemCount: 3,
    handoverLabel: "Demain",
    delay: "NEXT_DAY",
    pickupWindow: null,
    pickupAddress: null,
    paidAt: "2026-11-26T15:02:00Z",
    acceptBy: "2026-11-26T17:02:00Z",
    acceptedAt: "2026-11-26T15:40:00Z",
    readyAt: null,
    items: [
      { id: ITEM_IDS[0]!, title: "Contes et légendes", author: "Birago Diop", editionLabel: null, condition: "VERY_GOOD", quantity: 1, unitPriceXaf: 4800, photoUrl: null, shelfRef: "rayon Jeunesse, étagère 2", pickedAt: picked[0] ? PICKED_AT : null },
      { id: ITEM_IDS[1]!, title: "Kirikou", author: "Michel Ocelot", editionLabel: null, condition: "GOOD", quantity: 1, unitPriceXaf: 3500, photoUrl: null, shelfRef: null, pickedAt: picked[1] ? PICKED_AT : null },
      { id: ITEM_IDS[2]!, title: "Mon cahier CE1", author: "Collectif", editionLabel: null, condition: "NEW", quantity: 1, unitPriceXaf: 3500, photoUrl: null, shelfRef: null, pickedAt: picked[2] ? PICKED_AT : null },
    ],
    buyer: { name: "Mireille Tchouta", district: "Etoa-Meki", addressLine: "Rue 1.234", landmark: "immeuble jaune après la boulangerie", phone: "+237690123434", nthOrder: 4 },
    money: { booksXaf: 11800, deliveryFeeXaf: 2000, commissionRateBps: 1000, commissionXaf: 1180, payoutXaf: 12620 },
    ...over,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const text = (el: HTMLElement | null) => (el?.textContent ?? "").replace(/\s+/g, " ");

describe("« Préparer un colis » (story 07-07, boards Vendeur-commande and Vendeur-commande-mobile)", () => {
  beforeEach(() => {
    refresh.mockClear();
    toast.success.mockClear();
    toast.error.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("checklist progress: each tick is saved, « n sur 3 » follows, ready enabled when all items are picked", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const picked = (JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { picked: boolean }).picked;
      const index = ITEM_IDS.findIndex((id) => url.includes(id));
      // The API answers the parcel with that one tick added to the two already in hand.
      return json(parcel({}, [true, true, true].map((_, i) => (i === index ? picked : i < 2))));
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithIntl(<ParcelView parcel={parcel({}, [true, true, false])} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Le colis de Mireille Tchouta");
    expect(screen.getByText("Cochez chaque livre quand vous l’avez en main. 2 sur 3.")).toBeTruthy();
    const ready = screen.getByRole("button", { name: "Colis prêt pour la livraison" }) as HTMLButtonElement;
    expect(ready.disabled).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "Mon cahier CE1, en main" }));
    await waitFor(() => expect(screen.getByText("Cochez chaque livre quand vous l’avez en main. 3 sur 3.")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/seller/orders/BNH-2611-0469/items/${ITEM_IDS[2]}/picked`, expect.objectContaining({ method: "PUT", body: JSON.stringify({ picked: true }) }));
    expect((screen.getByRole("button", { name: "Colis prêt pour la livraison" }) as HTMLButtonElement).disabled).toBe(false);
    // The shelf note of the seller beside the condition.
    expect(screen.getByText("Très bon état · rayon Jeunesse, étagère 2")).toBeTruthy();
  });

  it("« Colis prêt »: the parcel reads READY, the page refreshes; the API's refusal is said", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(parcel({ status: "READY_FOR_HANDOVER", readyAt: "2026-11-27T09:20:00Z" }, [true, true, true]))));
    renderWithIntl(<ParcelView parcel={parcel({ mode: "CUSTOMER_PICKUP", handoverLabel: "Samedi · 9 h – 12 h" }, [true, true, true])} />);
    fireEvent.click(screen.getByRole("button", { name: "Colis prêt pour le retrait" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Colis BNH-2611-0469 prêt : c’est affiché dans sa commande."));
    expect(refresh).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("Colis prêt");
    expect(screen.getAllByRole("checkbox").every((box) => box.hasAttribute("disabled"))).toBe(true);
    // Story 16-04: the words never assume the buyer's gender (« la cliente » before).
    expect(screen.getByRole("region", { name: "Destinataire" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bclient(e)?\b/i);

    const refused = vi.fn(async () => json({ error: { code: "ITEMS_NOT_PICKED" } }, 409));
    expect(await markReady("BNH-2611-0469", refused as unknown as typeof fetch)).toEqual({ ok: false, form: "notPicked" });
    const moved = vi.fn(async () => json({ error: { code: "PARCEL_NOT_IN_PREPARATION" } }, 409));
    expect(await pickItem("BNH-2611-0469", ITEM_IDS[0]!, true, moved as unknown as typeof fetch)).toEqual({ ok: false, form: "notInPreparation" });
    expect(await pickItem("../../admin", ITEM_IDS[0]!, true, moved as unknown as typeof fetch)).toEqual({ ok: false, form: "gone" });
    expect(await pickItem("BNH-2611-0469", "../x", true, moved as unknown as typeof fetch)).toEqual({ ok: false, form: "gone" });
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it("money block: books, delivery, commission at the copied rate, « Pour vous »", () => {
    renderWithIntl(<ParcelView parcel={parcel()} />);
    const money = screen.getByRole("region", { name: "L’argent" });
    const values = within(money).getAllByRole("definition").map((dd) => text(dd));
    expect(values).toEqual(["11 800 F", "2 000 F", "− 1 180 F", "12 620 F"]);
    expect(text(money)).toContain("Commission · 10 % des livres");
    expect(text(money)).toContain("Pour vous, après la remise");
  });

  it("masked phone, full tel: link and WhatsApp; no phone before acceptance", () => {
    const { unmount } = renderWithIntl(<ParcelView parcel={parcel()} />);
    const call = screen.getByRole("link", { name: "Appeler · 6 •• •• •• 34" });
    expect(call.getAttribute("href")).toBe("tel:+237690123434");
    // Story 11-08: the WhatsApp link carries the shop's message (its text is tested in order-contact.test.tsx).
    expect(screen.getByRole("link", { name: "Écrire à Mireille sur WhatsApp" }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/237690123434\?text=/);
    expect(screen.getByText("Etoa-Meki · 4e commande chez vous")).toBeTruthy();
    expect(screen.getByText("Adresse : Rue 1.234")).toBeTruthy();
    expect(screen.getByText("Repère : immeuble jaune après la boulangerie")).toBeTruthy();
    // No partner courier is ever named (owner 12/12/2026).
    expect(document.body.textContent).not.toMatch(/coursier/i);
    unmount();

    // Story 11-08: before « Accepter » the API gives the name and the district only (seller-parcel.e2e-spec).
    renderWithIntl(<ParcelView parcel={parcel({ status: "PAID", acceptedAt: null, buyer: { ...parcel().buyer, phone: null, addressLine: null, landmark: null } })} />);
    expect(screen.getByText("Etoa-Meki · 4e commande chez vous")).toBeTruthy();
    expect(screen.queryByText(/^Adresse/)).toBeNull();
    expect(screen.queryByText(/^Repère/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Appeler/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).toBeNull();
    expect(screen.getByText("Le numéro de Mireille s’affiche quand vous acceptez la commande.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accepter" })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();

    expect(maskedPhone("+237690123434")).toBe("6 •• •• •• 34");
    expect(maskedPhone("+33612345678")).toBe("•• 78");
  });

  it("in English, the pickup half-day and the money are English (story 16-04)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView
          parcel={parcel({ mode: "CUSTOMER_PICKUP", delay: null, handoverLabel: "Lundi 14 déc. · 9 h – 12 h", pickupWindow: { day: "2026-12-14", weekday: 1, from: 540, to: 720 } })}
        />
      </NextIntlClientProvider>,
    );
    const page = text(document.body);
    expect(page).not.toMatch(/Lundi|déc\.| h /);
    expect(screen.getByText(/^Pickup: Monday/).textContent).toBe("Pickup: Monday 14 Dec · 09:00 – 12:00");
    const money = screen.getByRole("region", { name: /money/i });
    expect(within(money).getAllByRole("definition").map((dd) => text(dd))).toEqual(["11,800 FCFA", "2,000 FCFA", "− 1,180 FCFA", "12,620 FCFA"]);
  });

  it("a delivery shows its delay in the page's language: « Livraison le lendemain », « Delivery within 48 hours » (review 16-04)", () => {
    const { unmount } = renderWithIntl(<ParcelView parcel={parcel({ mode: "SELLER_DELIVERY", delay: "NEXT_DAY", handoverLabel: "Demain" })} />);
    expect(screen.getByText("Livraison le lendemain")).toBeTruthy();
    expect(screen.queryByText(/^Retrait :/)).toBeNull();
    unmount();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView parcel={parcel({ mode: "SELLER_DELIVERY", delay: "WITHIN_48H", handoverLabel: "Sous 48 h" })} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(en.orders.delays.WITHIN_48H)).toBeTruthy();
    expect(text(document.body)).not.toMatch(/Sous 48 h/);
  });

  it("with only the messages the page sends the browser, the half-day and the delay are words, never a key (browser pass 16-04)", () => {
    for (const [locale, all] of [["fr", fr], ["en", en]] as const) {
      const messages = pickMessages(all, CLIENT_NAMESPACES.sellerParcel);
      const { unmount } = render(
        <NextIntlClientProvider locale={locale} messages={messages} onError={() => undefined}>
          <ParcelView parcel={parcel({ mode: "CUSTOMER_PICKUP", delay: null, handoverLabel: "Lundi 14 déc. · 9 h – 12 h", pickupWindow: { day: "2026-12-14", weekday: 1, from: 540, to: 720 } })} />
        </NextIntlClientProvider>,
      );
      expect(text(document.body)).not.toMatch(/orders\.(slot|weekdays|delays)/);
      expect(screen.getByText(locale === "fr" ? /^Retrait : lundi|^Retrait : Lundi/ : /^Pickup: Monday/)).toBeTruthy();
      unmount();
      const delivery = render(
        <NextIntlClientProvider locale={locale} messages={messages} onError={() => undefined}>
          <ParcelView parcel={parcel({ mode: "SELLER_DELIVERY", delay: "NEXT_DAY", handoverLabel: "Demain" })} />
        </NextIntlClientProvider>,
      );
      expect(screen.getByText(all.orders.delays.NEXT_DAY)).toBeTruthy();
      delivery.unmount();
    }
  });

  it("an old order without the facts keeps its French label (story 16-04)", () => {
    renderWithIntl(<ParcelView parcel={parcel({ mode: "CUSTOMER_PICKUP", delay: null, handoverLabel: "Samedi · 9 h – 12 h", pickupWindow: null })} />);
    expect(screen.getByText("Retrait : Samedi · 9 h – 12 h")).toBeTruthy();
  });

  it("the steps: done with their moment, « maintenant », « ensuite »; English too", () => {
    expect(parcelSteps(parcel()).map((step) => step.state)).toEqual(["done", "done", "now", "next"]);
    expect(parcelSteps(parcel({ status: "PAID", acceptedAt: null })).map((step) => step.state)).toEqual(["done", "now", "next", "next"]);
    expect(parcelSteps(parcel({ status: "READY_FOR_HANDOVER", readyAt: PICKED_AT })).map((step) => step.state)).toEqual(["done", "done", "done", "now"]);

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView parcel={parcel({}, [true, false, false])} />
      </NextIntlClientProvider>,
    );
    const steps = screen.getByRole("list", { name: "Progress" });
    expect(text(steps)).toContain("To prepare");
    expect(text(steps)).toContain("next");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Mireille Tchouta’s parcel");
    expect(screen.getByText("Tick each book once you have it in hand. 1 of 3.")).toBeTruthy();
    expect(screen.getByText("Etoa-Meki · 4th order with you")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Call · 6 •• •• •• 34" })).toBeTruthy();
  });
});
