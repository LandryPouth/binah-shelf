import type { ApiClient } from "@binah/openapi-client";
import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListingPreview } from "@/components/seller/listing-preview";
import { getShopRateBps } from "@/lib/pricing-server";
import { renderWithIntl } from "./intl";

/** Story 08-12, AC 7: what the seller is told they receive follows the split. */
const show = (shopRateBps?: number | null) => renderWithIntl(<ListingPreview edition={null} condition={null} priceXaf={7500} shopName="Page 237" shopRateBps={shopRateBps} />);
const receive = () => document.querySelector("[data-slot=preview-receive]")?.textContent?.replace(/\s/g, " ") ?? null;

describe("the preview of a copy", () => {
  it("the reader pays it all: the price in full", () => {
    show(0);
    expect(receive()).toBe("7 500 F");
    expect(screen.getByText("Votre prix en entier, après la remise. Le lecteur paie des frais de service en plus.")).toBeInTheDocument();
  });

  it("the shop pays a share: its rate, never « en entier »", () => {
    show(650);
    expect(receive()).toBe("Votre prix moins 6,5 %");
    expect(screen.getByText("Après la remise. Votre part des frais de service est retirée du prix de vos livres.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/en entier|Le lecteur paie/);
  });

  it.each([null, undefined])("the rate unknown (%j): no amount, no promise", (shopRateBps) => {
    show(shopRateBps);
    expect(receive()).toBeNull();
    expect(screen.getByText("Votre part des frais de service est écrite sur chaque commande.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/en entier|Vous recevrez/);
  });
});

describe("getShopRateBps", () => {
  const answering = (GET: unknown) => ({ GET }) as unknown as ApiClient;

  it("asks the public route, reused for 60 s", async () => {
    const GET = vi.fn(async (..._args: unknown[]) => ({ data: { shopRateBps: 650 } }));
    expect(await getShopRateBps(answering(GET))).toBe(650);
    expect(GET.mock.calls[0]![0]).toBe("/v1/pricing");
    expect(GET.mock.calls[0]![1]).toMatchObject({ next: { revalidate: 60 } });
  });

  it.each([undefined, {}, { shopRateBps: -1 }, { shopRateBps: 10_001 }, { shopRateBps: 6.5 }, { shopRateBps: "650" }])("answered %j: unknown", async (data) => {
    expect(await getShopRateBps(answering(async () => ({ data })))).toBeNull();
  });

  it("the API unreachable: unknown, never a thrown page", async () => {
    expect(await getShopRateBps(answering(async () => Promise.reject(new Error("offline"))))).toBeNull();
  });
});
