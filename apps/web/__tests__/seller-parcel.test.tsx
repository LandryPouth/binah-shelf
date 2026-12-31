import type { SellerParcel } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";
import { renderWithIntl } from "./intl";
import { timelineOf } from "./order-timeline-fixture";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/orders/BNH-2611-0469", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { ParcelView } = await import("@/components/seller/parcel/parcel-view");
const { handOver, maskedPhone, markReady, pickItem } = await import("@/lib/seller-parcel");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const ITEM_IDS = ["0b6f3c1e-0000-4000-8000-000000000001", "0b6f3c1e-0000-4000-8000-000000000002", "0b6f3c1e-0000-4000-8000-000000000003"];
const PICKED_AT = "2026-11-27T09:10:00Z";

function parcel(over: Partial<SellerParcel> = {}, picked = [false, false, false]): SellerParcel {
  const merged: Omit<SellerParcel, "timeline"> & Partial<Pick<SellerParcel, "timeline">> = {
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
    handedOverAt: null,
    handedOverByAdmin: false,
    handoverBlocked: false,
    items: [
      { id: ITEM_IDS[0]!, title: "Contes et légendes", author: "Birago Diop", editionLabel: null, language: null, condition: "VERY_GOOD", quantity: 1, unitPriceXaf: 4800, photoUrl: null, shelfRef: "rayon Jeunesse, étagère 2", pickedAt: picked[0] ? PICKED_AT : null },
      { id: ITEM_IDS[1]!, title: "Kirikou", author: "Michel Ocelot", editionLabel: null, language: null, condition: "GOOD", quantity: 1, unitPriceXaf: 3500, photoUrl: null, shelfRef: null, pickedAt: picked[1] ? PICKED_AT : null },
      { id: ITEM_IDS[2]!, title: "Mon cahier CE1", author: "Collectif", editionLabel: null, language: null, condition: "NEW", quantity: 1, unitPriceXaf: 3500, photoUrl: null, shelfRef: null, pickedAt: picked[2] ? PICKED_AT : null },
    ],
    buyer: { name: "Mireille Tchouta", district: "Etoa-Meki", addressLine: "Rue 1.234", landmark: "immeuble jaune après la boulangerie", phone: "+237690123434", nthOrder: 4 },
    money: { booksXaf: 11800, deliveryFeeXaf: 2000, shopFeeXaf: 0, payoutXaf: 13800 },
    ...over,
  };
  return { timeline: timelineOf(merged), ...merged };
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

  it("money block: books, delivery, « Pour vous », no fee line at zero, never the reader's fee (story 08-03)", () => {
    renderWithIntl(<ParcelView parcel={parcel()} />);
    const money = screen.getByRole("region", { name: "L’argent" });
    const values = within(money).getAllByRole("definition").map((dd) => text(dd));
    expect(values).toEqual(["11 800 F", "2 000 F", "13 800 F"]);
    expect(text(money)).not.toMatch(/frais|commission/i);
    expect(text(money)).toContain("Pour vous, après la remise");
  });

  it("money block: the shop's part of the fee when the order kept one (story 08-03)", () => {
    renderWithIntl(<ParcelView parcel={parcel({ money: { booksXaf: 11800, deliveryFeeXaf: 2000, shopFeeXaf: 767, payoutXaf: 13033 } })} />);
    const money = screen.getByRole("region", { name: "L’argent" });
    expect(within(money).getAllByRole("definition").map((dd) => text(dd))).toEqual(["11 800 F", "2 000 F", "− 767 F", "13 033 F"]);
    expect(text(money)).toContain("Frais de service à votre charge");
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
    expect(within(money).getAllByRole("definition").map((dd) => text(dd))).toEqual(["11,800 FCFA", "2,000 FCFA", "13,800 FCFA"]);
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

  it("the timeline (story 09-02): the order's steps as the API sends them, the current one marked; English too", () => {
    const states = () => within(screen.getByRole("list", { name: "Où en est la commande" })).getAllByRole("listitem").map((step) => step.getAttribute("data-state"));
    const paid = renderWithIntl(<ParcelView parcel={parcel({ status: "PAID", acceptedAt: null })} />);
    expect(states()).toEqual(["current", "upcoming", "upcoming", "upcoming"]);
    paid.unmount();
    const ready = renderWithIntl(<ParcelView parcel={parcel({ status: "READY_FOR_HANDOVER", readyAt: PICKED_AT }, [true, true, true])} />);
    expect(states()).toEqual(["done", "done", "current", "upcoming"]);
    expect(text(screen.getByRole("list", { name: "Où en est la commande" }))).toContain("Prête à être livrée");
    ready.unmount();

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView parcel={parcel({}, [true, false, false])} />
      </NextIntlClientProvider>,
    );
    const steps = screen.getByRole("list", { name: "Where the order stands" });
    expect(text(steps)).toContain("Accepted");
    expect(text(steps)).toContain("Ready to be delivered");
    expect(steps.querySelector('[aria-current="step"]')?.textContent).toContain("Accepted");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Mireille Tchouta’s parcel");
    expect(screen.getByText("Tick each book once you have it in hand. 1 of 3.")).toBeTruthy();
    expect(screen.getByText("Etoa-Meki · 4th order with you")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Call · 6 •• •• •• 34" })).toBeTruthy();
  });
});

describe("« Remettre le colis » (story 09-01, board Vendeur-remise-mobile): the shop types the reader’s code", () => {
  const READY_AT = "2026-11-27T09:20:00Z";
  const HANDED_AT = "2026-12-16T14:04:00Z";
  const ready = (over: Partial<SellerParcel> = {}) => parcel({ status: "READY_FOR_HANDOVER", readyAt: READY_AT, ...over }, [true, true, true]);

  beforeEach(() => {
    refresh.mockClear();
    toast.success.mockClear();
    toast.error.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("the timeline: handed over, every step done, the handover with its day and time in Douala", () => {
    renderWithIntl(<ParcelView parcel={ready({ status: "HANDED_OVER", handedOverAt: HANDED_AT })} />);
    const steps = within(screen.getByRole("list", { name: "Où en est la commande" })).getAllByRole("listitem");
    expect(steps.map((step) => step.getAttribute("data-state"))).toEqual(["done", "done", "done", "done"]);
    expect(text(steps[3]!)).toBe("Remiseétape faite16 déc. · 15 h 04");
  });

  it("handOver: the parcel, the tries left, the lock’s end, and each refusal by its code", async () => {
    const answer = (body: unknown, status: number) => vi.fn(async () => json(body, status)) as unknown as typeof fetch;
    const ok = vi.fn(async () => json(ready({ status: "HANDED_OVER", handedOverAt: HANDED_AT })));
    expect(await handOver("BNH-2611-0469", "0427", ok as unknown as typeof fetch)).toMatchObject({ ok: true, parcel: { status: "HANDED_OVER" } });
    expect(ok).toHaveBeenCalledWith("/api/v1/seller/orders/BNH-2611-0469/handover", expect.objectContaining({ method: "POST", body: JSON.stringify({ code: "0427" }) }));
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "HANDOVER_CODE_WRONG", details: { triesLeft: 3 } } }, 422))).toEqual({ ok: false, triesLeft: 3 });
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "HANDOVER_CODE_LOCKED", details: { until: "2026-12-16T14:19:00.000Z" } } }, 429))).toEqual({
      ok: false,
      lockedUntil: "2026-12-16T14:19:00.000Z",
    });
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "RATE_LIMITED" } }, 429))).toEqual({ ok: false, form: "rateLimited" });
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "ORDER_ALREADY_HANDED_OVER" } }, 409))).toEqual({ ok: false, form: "alreadyHandedOver" });
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "ORDER_NOT_READY" } }, 409))).toEqual({ ok: false, form: "notReady" });
    expect(await handOver("BNH-2611-0469", "1111", answer({ error: { code: "ORDER_NOT_FOUND" } }, 404))).toEqual({ ok: false, form: "gone" });
    expect(await handOver("BNH-2611-0469", "1111", answer({}, 401))).toEqual({ ok: false, signedOut: true });
    const never = vi.fn();
    expect(await handOver("../../admin", "1111", never as unknown as typeof fetch)).toEqual({ ok: false, form: "gone" });
    expect(await handOver("BNH-2611-0469", "12a4", never as unknown as typeof fetch)).toEqual({ ok: false, form: "failed" });
    expect(never).not.toHaveBeenCalled();
  });

  it("ready: « Remettre le colis » opens the 4 boxes; a wrong code says the tries left, the right one reads « Remise » with its date", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ error: { code: "HANDOVER_CODE_WRONG", details: { triesLeft: 4 } } }, 422))
      .mockResolvedValueOnce(json(ready({ status: "HANDED_OVER", handedOverAt: HANDED_AT })));
    vi.stubGlobal("fetch", fetchMock);
    renderWithIntl(<ParcelView parcel={ready({ mode: "CUSTOMER_PICKUP", buyer: { ...parcel().buyer, name: "Aïcha Ndongo" } })} />);

    // No code on the shop's page: it asks the reader for it.
    fireEvent.click(screen.getByRole("button", { name: "Remettre le colis" }));
    expect(screen.getByRole("heading", { name: "Demandez le code à Aïcha Ndongo" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Code de remise à 4 chiffres"));
    const submit = screen.getByRole("button", { name: "Valider la remise" });
    expect(submit.hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "1111" } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Ce n’est pas le bon code. Encore 4 essais."));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // The boxes keep the focus after a wrong code: the next digit typed starts the new one (browser check).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Code de remise à 4 chiffres")));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ code: "1111" });

    fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "11110427" } });
    fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "0427" } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Colis BNH-2611-0469 remis."));
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string)).toEqual({ code: "0427" });
    expect(text(screen.getByRole("status"))).toContain("Remise · 16 déc. 15 h 04");
    expect(text(screen.getByRole("list", { name: "Où en est la commande" }))).toContain("Remise");
    expect(screen.queryByRole("button", { name: "Remettre le colis" })).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it("locked: the lock’s end in Douala, the boxes off; English too", async () => {
    // The clock before the lock's end: the boxes stay off while it holds.
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-16T14:10:00.000Z"));
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "HANDOVER_CODE_LOCKED", details: { until: "2026-12-16T14:19:00.000Z" } } }, 429)));
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView parcel={ready()} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hand over the parcel" }));
    fireEvent.change(screen.getByLabelText("4-digit handover code"), { target: { value: "9999" } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Too many wrong codes. Try again at 15:19."));
    expect(screen.getByRole("button", { name: "Confirm handover" }).hasAttribute("disabled")).toBe(true);
    expect((screen.getByLabelText("4-digit handover code") as HTMLInputElement).disabled).toBe(true);
    vi.useRealTimers();
  });

  it("locked, then the lock's end passes: the boxes open again, emptied, without reloading (review round 2)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date("2026-12-16T14:18:00.000Z"));
    try {
      vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "HANDOVER_CODE_LOCKED", details: { until: "2026-12-16T14:19:00.000Z" } } }, 429)));
      renderWithIntl(<ParcelView parcel={ready()} />);
      fireEvent.click(screen.getByRole("button", { name: "Remettre le colis" }));
      const boxes = screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement;
      fireEvent.change(boxes, { target: { value: "9999" } });
      await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
      expect((screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement).disabled).toBe(true);
      // 59 s on: still locked.
      await act(async () => vi.advanceTimersByTime(59_000));
      expect((screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement).disabled).toBe(true);
      // The minute passes: open again, empty, no refusal shown.
      await act(async () => vi.advanceTimersByTime(1_500));
      const open = screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement;
      expect(open.disabled).toBe(false);
      expect(open.value).toBe("");
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("handed over: no entry, « Remise » with its date", () => {
    renderWithIntl(<ParcelView parcel={ready({ status: "HANDED_OVER", handedOverAt: HANDED_AT })} />);
    expect(screen.queryByRole("button", { name: "Remettre le colis" })).toBeNull();
    expect(text(screen.getByRole("status"))).toContain("Remise · 16 déc. 15 h 04");
  });
});

describe("« Le client doit demander un nouveau code » (story 09-03): the shop's side of a blocked code", () => {
  const READY_AT = "2026-11-27T09:20:00Z";
  const ready = (over: Partial<SellerParcel> = {}) => parcel({ status: "READY_FOR_HANDOVER", readyAt: READY_AT, ...over }, [true, true, true]);

  beforeEach(() => {
    refresh.mockClear();
    toast.success.mockClear();
    toast.error.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("handOver: a 423 HANDOVER_CODE_BLOCKED is the block, not a lock nor a failure", async () => {
    const blocked = vi.fn(async () => json({ error: { code: "HANDOVER_CODE_BLOCKED", message: "Le client doit demander un nouveau code." } }, 423));
    expect(await handOver("BNH-2611-0469", "0427", blocked as unknown as typeof fetch)).toEqual({ ok: false, blocked: true });
  });

  it("the third lock blocks: the sentence under the boxes, the boxes shut, no toast; « Le client a un nouveau code » opens them again", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "HANDOVER_CODE_BLOCKED" } }, 423)));
    renderWithIntl(<ParcelView parcel={ready()} />);
    fireEvent.click(screen.getByRole("button", { name: "Remettre le colis" }));
    fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "0427" } });
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Le client doit demander un nouveau code."));
    expect((screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Valider la remise" }).hasAttribute("disabled")).toBe(true);
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Le client a un nouveau code" }));
    expect((screen.getByLabelText("Code de remise à 4 chiffres") as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a parcel read already blocked: said as soon as the boxes open, in English too", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ParcelView parcel={ready({ handoverBlocked: true })} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hand over the parcel" }));
    expect(screen.getByRole("alert").textContent).toBe("The customer must ask for a new code.");
    expect((screen.getByLabelText("4-digit handover code") as HTMLInputElement).disabled).toBe(true);
    // The shop never sees the renewals left: the hint names both ways out (browser check, review 2).
    expect(document.body.textContent).toContain("with none left, Binah Shelf confirms the handover.");
  });

  it("a wrong code may be the old one: the page invites asking the new code (edge case of 09-03)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "HANDOVER_CODE_WRONG", details: { triesLeft: 4 } } }, 422)));
    renderWithIntl(<ParcelView parcel={ready()} />);
    fireEvent.click(screen.getByRole("button", { name: "Remettre le colis" }));
    fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "0427" } });
    await waitFor(() => expect(screen.getByText("Le client a peut-être demandé un nouveau code : demandez-lui celui affiché maintenant.")).toBeTruthy());
  });

  it("handed over by the owner: « Remise confirmée par Binah Shelf. », never the code", () => {
    renderWithIntl(<ParcelView parcel={ready({ status: "HANDED_OVER", handedOverAt: "2026-12-16T14:04:00Z", handedOverByAdmin: true })} />);
    expect(screen.getByText("Remise confirmée par Binah Shelf.")).toBeTruthy();
    expect(screen.queryByText("Code vérifié : la commande est terminée.")).toBeNull();
    expect(screen.queryByLabelText("Code de remise à 4 chiffres")).toBeNull();
    // The timeline's last step names Binah Shelf (review 1, P3; review 2, P2 on 09-02's timeline).
    const timeline = document.querySelector("[data-slot=order-timeline]") as HTMLElement;
    const last = [...timeline.querySelectorAll("li")].at(-1) as HTMLElement;
    expect(text(last)).toContain("Remise confirmée par Binah Shelf");
    expect(last.getAttribute("data-state")).toBe("done");
  });
});

describe("« Préparer un colis »: the copy's language (story 15-15)", () => {
  function deepWork(...languages: (string | null)[]): SellerParcel {
    const base = parcel();
    return { ...base, itemCount: languages.length, items: languages.map((language, i) => ({ ...base.items[i]!, title: "Deep Work", language })) };
  }

  it("each book says its language beside its condition, and the tick names it when not the page's (criterion 7)", () => {
    renderWithIntl(<ParcelView parcel={deepWork("en", "fr")} />);
    const said = Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent);
    expect(said).toEqual(["Langue : Anglais", "Langue : Français"]);
    expect(document.querySelector("[data-slot=copy-language]")!.parentElement).toHaveTextContent("Très bon état · Langue : Anglais · rayon Jeunesse, étagère 2");
    expect(screen.getByRole("checkbox", { name: "Deep Work (anglais), en main" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Deep Work, en main" })).toBeInTheDocument();
  });

  it("no language kept: the condition and the shelf alone, no empty label (criterion 6)", () => {
    renderWithIntl(<ParcelView parcel={deepWork(null)} />);
    expect(document.querySelector("[data-slot=copy-language]")).toBeNull();
    expect(screen.getByText("Très bon état · rayon Jeunesse, étagère 2", { normalizer: (value) => value.replace(/\s+/g, " ").trim() })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Deep Work, en main" })).toBeInTheDocument();
  });
});
