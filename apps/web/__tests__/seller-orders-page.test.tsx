import { screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

type MyParcels = Awaited<ReturnType<typeof import("@/lib/seller-orders-server").getMyParcels>>;
let mine: MyParcels = { kind: "forbidden" };

vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "sellerParcels" }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/orders", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
vi.mock("@/lib/seller-orders-server", () => ({ getMyParcels: async () => mine }));
// A shop not suspended (story 10-03): seller-suspended.test.tsx covers the suspended one.
vi.mock("@/lib/shops", () => ({ getMySuspension: async () => null }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: SellerOrdersPage } = await import("@/app/[locale]/(seller)/seller/orders/page");

describe("/seller/orders, the page (story 07-06, review P3)", () => {
  it("an admin (403 from @Roles('SELLER')): an honest « réservé aux libraires » state, never a blank page", async () => {
    mine = { kind: "forbidden" };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.getByRole("heading", { level: 1, name: "Cette page est réservée aux libraires." })).toBeInTheDocument();
  });

  it("no order yet: the empty state names the API's answer time", async () => {
    mine = { kind: "orders", orders: { toAccept: [], toPrepare: [], toHandOver: [], handedOver: [], counts: { toAccept: 0, toPrepare: 0, toHandOver: 0, handedOver: 0 }, acceptHours: 4 } };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.getByText("Une commande payée arrive ici, à accepter sous 4 h, puis à préparer.")).toBeInTheDocument();
  });

  it("story 09-01: a shop with only handed-over parcels is not « no order yet »", async () => {
    mine = { kind: "orders", orders: { toAccept: [], toPrepare: [], toHandOver: [], handedOver: [], counts: { toAccept: 0, toPrepare: 0, toHandOver: 0, handedOver: 2 }, acceptHours: 4 } };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.queryByText("Aucune commande pour l’instant.")).not.toBeInTheDocument();
    mine = { kind: "orders", orders: { toAccept: [], toPrepare: [], toHandOver: [], handedOver: [], counts: { toAccept: 0, toPrepare: 0, toHandOver: 1, handedOver: 0 }, acceptHours: 4 } };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.queryByText("Aucune commande pour l’instant.")).not.toBeInTheDocument();
  });
});
