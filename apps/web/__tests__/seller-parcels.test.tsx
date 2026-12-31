import type { SellerOrderRow, SellerOrders } from "@binah/openapi-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import { renderWithIntl } from "./intl";
import { answered, loader, wrapped } from "./top-loader-mock";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/orders", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { Parcels } = await import("@/components/seller/parcels/parcels");
const { acceptOrder, dueOf } = await import("@/lib/seller-orders");
const { SellerTabBar, SellerTopNav } = await import("@/components/shell/seller-navigation");

const NOW = new Date("2026-11-27T09:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000).toISOString();

const row = (over: Partial<SellerOrderRow>): SellerOrderRow => ({
  ref: "BNH-2711-0501",
  status: "PAID",
  itemCount: 1,
  titles: ["Cœur du Sahel"],
  languages: ["fr"],
  buyer: "Joël T.",
  district: "Nlongkak",
  payoutXaf: 9000,
  mode: "SELLER_DELIVERY",
  handoverLabel: "Demain",
  delay: null,
  pickupWindow: null,
  acceptBy: later(100),
  acceptedAt: null,
  handedOverAt: null,
  disputeOpen: false,
  ...over,
});

const ORDERS: SellerOrders = {
  toAccept: [row({})],
  toPrepare: [
    row({ ref: "BNH-2611-0477", status: "ACCEPTED", titles: ["Une vie de boy"], buyer: "Carine E.", district: null, payoutXaf: 3500, mode: "CUSTOMER_PICKUP", handoverLabel: "Samedi 28 nov. · 9 h – 12 h", acceptedAt: later(-30) }),
    row({ ref: "BNH-2611-0469", status: "ACCEPTED", itemCount: 3, titles: ["Contes et légendes", "Kirikou", "Mon cahier CE1"], buyer: "Mireille T.", district: "Etoa-Meki", payoutXaf: 12800, mode: "SELLER_DELIVERY", handoverLabel: "Sous 48 h", acceptedAt: later(-20) }),
  ],
  toHandOver: [],
  handedOver: [],
  counts: { toAccept: 1, toPrepare: 2, toHandOver: 0, handedOver: 0 },
  acceptHours: 2,
};

describe("« Vos colis » (story 07-06, boards Vendeur-colis and Vendeur-colis-mobile)", () => {
  beforeEach(() => {
    refresh.mockClear();
    toast.success.mockClear();
    toast.error.mockClear();
  });

  it("lanes from the boards: the sentence, « À accepter · réponse sous 2 h », « À préparer », the urgent first", () => {
    renderWithIntl(<Parcels orders={ORDERS} today="vendredi 27 novembre" now={NOW} />);
    expect(screen.getByRole("heading", { level: 1, name: "Vos colis" })).toBeInTheDocument();
    expect(screen.getByText("1 commande à accepter, 2 à préparer. Le plus urgent en haut.")).toBeInTheDocument();
    expect(screen.getByText("vendredi 27 novembre")).toBeInTheDocument();

    const accept = screen.getByRole("heading", { level: 2, name: /À accepter/ });
    expect(accept).toHaveTextContent("À accepter 1 · réponse sous 2 h");
    const toAccept = screen.getByRole("list", { name: "À accepter" });
    const first = within(toAccept).getByRole("listitem");
    expect(first).toHaveTextContent("Cœur du Sahel");
    expect(first).toHaveTextContent("Joël T., Nlongkak · BNH-2711-0501 · 9 000 F pour vous");
    expect(first).toHaveTextContent("Livraison · demain");
    // « Il reste 1 h 40 », in the accent under 2 h.
    const due = within(first).getAllByText("Il reste 1 h 40");
    expect(due[0]).toHaveClass("text-accent-strong");
    expect(within(first).getByRole("button", { name: "Accepter" })).toBeInTheDocument();

    expect(screen.getByRole("heading", { level: 2, name: /À préparer/ })).toHaveTextContent("À préparer 2");
    const toPrepare = within(screen.getByRole("list", { name: "À préparer" })).getAllByRole("listitem");
    expect(toPrepare.map((item) => item.getAttribute("data-ref"))).toEqual(["BNH-2611-0477", "BNH-2611-0469"]);
    expect(toPrepare[0]).toHaveTextContent("Carine E. · BNH-2611-0477 · 3 500 F pour vous");
    expect(toPrepare[0]).toHaveTextContent("Retrait à la boutique · samedi 28 nov. · 9 h – 12 h");
    expect(toPrepare[1]).toHaveTextContent("Contes et légendes, Kirikou, Mon cahier CE1");
    expect(within(toPrepare[1]!).getByRole("link", { name: "Préparer" })).toHaveAttribute("href", "/seller/orders/BNH-2611-0469");
    // « En route » is not drawn (story 09-01: one « À remettre » lane for both modes); « Remis cette semaine » only once one is.
    expect(screen.queryByText(/En route|Remis cette semaine/)).not.toBeInTheDocument();
    // No buyer data beyond a first name, an initial and a district.
    expect(document.body.textContent).not.toMatch(/\+237|Rue/);
  });

  it("story 09-01: « À remettre » with « Saisir le code », then « Remis cette semaine » with its moment", () => {
    const orders: SellerOrders = {
      ...ORDERS,
      toHandOver: [row({ ref: "BNH-2611-0480", status: "READY_FOR_HANDOVER", titles: ["Mission terminée"], buyer: "Aïcha N.", mode: "CUSTOMER_PICKUP", handoverLabel: "Samedi 28 nov. · 9 h – 12 h", acceptedAt: later(-60) })],
      handedOver: [row({ ref: "BNH-2611-0470", status: "HANDED_OVER", titles: ["Le Monde s’effondre"], buyer: "Paul M.", acceptedAt: later(-600), handedOverAt: "2026-11-26T14:04:00Z" })],
      counts: { toAccept: 1, toPrepare: 2, toHandOver: 1, handedOver: 1 },
    };
    renderWithIntl(<Parcels orders={orders} today="" now={NOW} />);
    expect(screen.getByRole("heading", { level: 2, name: /À remettre/ })).toHaveTextContent("À remettre 1");
    const ready = within(screen.getByRole("list", { name: "À remettre" })).getByRole("listitem");
    expect(ready).toHaveTextContent("Mission terminée");
    expect(within(ready).getByRole("link", { name: "Saisir le code" })).toHaveAttribute("href", "/seller/orders/BNH-2611-0480");

    expect(screen.getByRole("heading", { level: 2, name: /Remis cette semaine/ })).toHaveTextContent("Remis cette semaine 1");
    const done = within(screen.getByRole("list", { name: "Remis cette semaine" })).getByRole("listitem");
    expect(done).toHaveTextContent("Le Monde s’effondre");
    expect(done).toHaveTextContent("Remis le 26 nov. à 15 h 04");
    expect(within(done).getByRole("link", { name: "Voir" })).toHaveAttribute("href", "/seller/orders/BNH-2611-0470");
    // No code anywhere on the shop's list.
    expect(within(done).queryByRole("link", { name: "Saisir le code" })).toBeNull();
  });

  it("story 09-04: a parcel with an open dispute shows the « Litige » chip, the others none", () => {
    const orders: SellerOrders = {
      ...ORDERS,
      handedOver: [row({ ref: "BNH-2611-0470", status: "HANDED_OVER", titles: ["Le Monde s’effondre"], handedOverAt: "2026-11-26T14:04:00Z", disputeOpen: true })],
      counts: { ...ORDERS.counts, handedOver: 1 },
    };
    renderWithIntl(<Parcels orders={orders} today="" now={NOW} />);
    const done = within(screen.getByRole("list", { name: "Remis cette semaine" })).getByRole("listitem");
    expect(done.querySelector('[data-slot="dispute-chip"]')).toHaveTextContent("Litige");
    expect(document.querySelectorAll('[data-slot="dispute-chip"]')).toHaveLength(1);
  });

  it("the lane names the API's answer time, never a fixed 2 h; the box's count is a shadcn Badge", () => {
    renderWithIntl(<Parcels orders={{ ...ORDERS, acceptHours: 6 }} today="" now={NOW} />);
    expect(screen.getByRole("heading", { level: 2, name: /À accepter/ })).toHaveTextContent("À accepter 1 · réponse sous 6 h");
    const box = within(screen.getByRole("list", { name: "À accepter" })).getByRole("listitem").querySelector('[data-slot="badge"]');
    expect(box).toHaveTextContent("1");
  });

  it("« Accepter » posts, says so and reads the page again", async () => {
    loader.start.mockClear();
    loader.done.mockClear();
    const send = vi.spyOn(globalThis, "fetch").mockImplementation(() => answered(new Response(JSON.stringify(row({ status: "ACCEPTED" })), { status: 200 })));
    renderWithIntl(<Parcels orders={ORDERS} today="" now={NOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Accepter" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(send).toHaveBeenCalledWith("/api/v1/seller/orders/BNH-2711-0501/accept", expect.objectContaining({ method: "POST" }));
    expect(toast.success).toHaveBeenCalledWith("Commande BNH-2711-0501 acceptée : elle passe « À préparer ».");
    // The top bar runs while the request is on its way (story 16-02).
    expect(wrapped(send)).toBe(true);
    send.mockRestore();
  });

  it("an order no longer acceptable: an error, and the page reads again", async () => {
    const send = vi.fn(async () => new Response(JSON.stringify({ error: { code: "ORDER_NOT_FOUND" } }), { status: 404 }));
    expect(await acceptOrder("BNH-2711-0501", send as unknown as typeof fetch)).toEqual({ ok: false, form: "gone" });
    expect(await acceptOrder("../../admin", send as unknown as typeof fetch)).toEqual({ ok: false, form: "gone" });
    expect(send).toHaveBeenCalledTimes(1);
    const refused = vi.fn(async () => new Response("{}", { status: 403 }));
    expect(await acceptOrder("BNH-2711-0501", refused as unknown as typeof fetch)).toEqual({ ok: false, form: "notApproved" });
  });

  it("the due text: hours and minutes, minutes alone, past the deadline", () => {
    expect(dueOf(later(100), NOW)).toEqual({ key: "leftHours", values: { hours: 1, minutes: "40" }, urgent: true });
    expect(dueOf(later(125), NOW)).toEqual({ key: "leftHours", values: { hours: 2, minutes: "05" }, urgent: false });
    expect(dueOf(later(12), NOW)).toEqual({ key: "leftMinutes", values: { minutes: 12 }, urgent: true });
    expect(dueOf(later(-5), NOW)).toEqual({ key: "overdue", values: {}, urgent: true });
    expect(dueOf(null, NOW)).toBeNull();
  });

  it("in English, the half-day, the delay and the total are English; French from the facts too (story 16-04)", () => {
    const orders: SellerOrders = {
      ...ORDERS,
      toAccept: [row({ delay: "NEXT_DAY" })],
      toPrepare: [row({ ref: "BNH-2611-0477", status: "ACCEPTED", district: null, payoutXaf: 3500, mode: "CUSTOMER_PICKUP", handoverLabel: "Samedi 28 nov. · 9 h – 12 h", pickupWindow: { day: "2026-11-28", weekday: 6, from: 540, to: 720 }, acceptedAt: later(-30) })],
    };
    const { unmount } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Parcels orders={orders} today="" now={NOW} />
      </NextIntlClientProvider>,
    );
    const [paid] = screen.getAllByRole("listitem").filter((item) => item.getAttribute("data-slot") === "parcel");
    expect(paid).toHaveTextContent("Joël T., Nlongkak · BNH-2711-0501 · 9,000 FCFA");
    expect(paid).toHaveTextContent("Next-day delivery");
    expect(document.body.textContent).toContain("Pickup at the shop · Saturday 28 Nov · 09:00 – 12:00");
    expect(document.body.textContent).not.toMatch(/Samedi|Demain| F\b/);
    unmount();

    renderWithIntl(<Parcels orders={orders} today="" now={NOW} />);
    expect(document.body.textContent).toContain("Livraison le lendemain");
    expect(document.body.textContent).toMatch(/Retrait à la boutique · samedi 28 nov/);
  });

  it("no order yet: each lane says so", () => {
    renderWithIntl(<Parcels orders={{ toAccept: [], toPrepare: [], toHandOver: [], handedOver: [], counts: { toAccept: 0, toPrepare: 0, toHandOver: 0, handedOver: 0 }, acceptHours: 2 }} today="" now={NOW} />);
    expect(screen.getByText("Aucune commande à accepter, aucune à préparer. Le plus urgent en haut.")).toBeInTheDocument();
    // « À accepter », « À préparer », « À remettre »; « Remis cette semaine » is not drawn empty.
    expect(screen.getAllByText("Rien ici pour l’instant.")).toHaveLength(3);
    expect(screen.queryByText("Remis cette semaine")).not.toBeInTheDocument();
  });

  it("Colis count: 1 to accept and 2 to prepare read 3, in the top bar and the tab bar", () => {
    renderWithIntl(
      <>
        <SellerTopNav parcels={3} />
        <SellerTabBar parcels={3} />
      </>,
    );
    expect(screen.getByRole("link", { name: /Colis.*3 commandes à traiter/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Colis.*3/ })).toHaveLength(2);
  });
});

describe("« Vos colis »: the copy's language (story 15-15)", () => {
  it("each title names its language when it is not the page's, none when unknown (criteria 6, 8)", () => {
    const orders: SellerOrders = { ...ORDERS, toAccept: [row({ itemCount: 3, titles: ["Deep Work", "Deep Work", "Kirikou"], languages: ["en", "fr", null] })], toPrepare: [] };
    renderWithIntl(<Parcels orders={orders} today="" now={NOW} />);
    expect(document.body.textContent).toContain("Deep Work (anglais), Deep Work, Kirikou");
  });
});
