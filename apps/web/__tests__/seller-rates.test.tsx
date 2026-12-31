import type { ApiClient } from "@binah/openapi-client";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListingPreview } from "@/components/seller/listing-preview";
import { getShopRateBps } from "@/lib/pricing-server";
import { renderWithIntl } from "./intl";

/** The two server clients of `lib/api`: the anonymous one, and the one that names the visitor. */
const clients = vi.hoisted(() => ({ anonymous: vi.fn(async () => ({ data: { shopRateBps: 0 } })), visitor: vi.fn(async () => ({ data: { shopRateBps: 650 } })) }));
vi.mock("@/lib/api", () => ({ api: { GET: clients.anonymous }, visitorApi: async () => ({ GET: clients.visitor }) }));

/** Story 08-12, AC 7: what the seller is told they receive follows the split. */
const show = (shopRateBps?: number | null) => renderWithIntl(<ListingPreview edition={null} condition={null} priceXaf={7500} shopName="Page 237" shopRateBps={shopRateBps} />);
const receive = () => document.querySelector("[data-slot=preview-receive]")?.textContent?.replace(/\s/g, " ") ?? null;

describe("the preview of a copy", () => {
  it("the reader pays it all: the price in full", () => {
    show(0);
    expect(receive()).toBe("7 500 F");
    // Story 08-12, review P3-2: true too when both rates are 0 and nobody pays a fee.
    expect(screen.getByText("Votre prix en entier, après la remise. S’il y a des frais de service, le lecteur les paie en plus.")).toBeInTheDocument();
  });

  it("the shop pays a share: its rate, never « en entier »", () => {
    show(650);
    expect(receive()).toBe("Votre prix moins 6,5 %");
    expect(screen.getByText("Après la remise. Votre part des frais de service est retirée du prix de vos livres.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/en entier|le lecteur les paie|Le lecteur paie/);
  });

  it.each([null, undefined])("the rate unknown (%j): no amount, no promise", (shopRateBps) => {
    show(shopRateBps);
    expect(receive()).toBeNull();
    expect(screen.getByText("Votre part éventuelle des frais de service est écrite sur chaque commande.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/en entier|Vous recevrez/);
  });
});

describe("getShopRateBps", () => {
  const answering = (GET: unknown) => ({ GET }) as unknown as ApiClient;

  it("asks the public route afresh at each visit: a saved change shows on the first one", async () => {
    const GET = vi.fn(async (..._args: unknown[]) => ({ data: { shopRateBps: 650 } }));
    expect(await getShopRateBps(answering(GET))).toBe(650);
    expect(GET.mock.calls[0]![0]).toBe("/v1/pricing");
    expect(GET.mock.calls[0]![1]).toMatchObject({ cache: "no-store" });
    // A revalidated answer is served once more after it expired: days, on a quiet site.
    expect(GET.mock.calls[0]![1]).not.toHaveProperty("next");
  });

  it("gives up after 3 s: a slow API never holds the page", async () => {
    const signal = new AbortController().signal;
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
    const GET = vi.fn(async (..._args: unknown[]) => ({ data: { shopRateBps: 650 } }));
    await getShopRateBps(answering(GET));
    expect(timeout).toHaveBeenCalledWith(3_000);
    expect((GET.mock.calls[0]![1] as RequestInit).signal).toBe(signal);
    timeout.mockRestore();
  });

  it("asks as the visitor: every view shares no limit with the others at the web server's address", async () => {
    expect(await getShopRateBps()).toBe(650);
    expect(clients.visitor).toHaveBeenCalledOnce();
    expect(clients.anonymous).not.toHaveBeenCalled();
  });

  it.each([undefined, {}, { shopRateBps: -1 }, { shopRateBps: 10_001 }, { shopRateBps: 6.5 }, { shopRateBps: "650" }])("answered %j: unknown", async (data) => {
    expect(await getShopRateBps(answering(async () => ({ data })))).toBeNull();
  });

  it("the API unreachable: unknown, never a thrown page", async () => {
    expect(await getShopRateBps(answering(async () => Promise.reject(new Error("offline"))))).toBeNull();
  });
});
