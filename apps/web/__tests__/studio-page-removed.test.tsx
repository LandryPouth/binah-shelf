import { screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/**
 * Story 10-04, review round 3 P2: `/seller/studio/{draftId}` opened on the change of a copy the owner
 * removed (a studio left open, a bookmark, « Retour ») shows « Retiré par Binah Shelf » with the
 * reason, as `/seller/books/{id}` does, never the form.
 */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller/studio/d" }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => "session-refresh" }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
/** What the page hands the studio. */
const studio = vi.hoisted(() => vi.fn<(props: { shopRateBps?: number | null }) => void>());
vi.mock("@/components/seller/studio/listing-studio", () => ({
  ListingStudio: (props: { shopRateBps?: number | null }) => {
    studio(props);
    return "listing-studio";
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "studio" }),
}));
vi.mock("@/lib/shops", () => ({ getMySuspension: async () => null }));

const DRAFT_ID = "22222222-2222-4222-8222-000000000101";
const COPY_ID = "00000000-0000-4000-8000-000000000101";
const REMOVAL = { reason: "photos d’un autre exemplaire", removedAt: "2026-12-14T09:30:00.000Z" };
const copy = { id: COPY_ID, state: "REMOVED", status: "REMOVED", book: { title: "Ville cruelle" }, removal: REMOVAL };

const server = vi.hoisted(() => ({ listingStatus: "REMOVED" as string, copyStatus: 200 }));
const client = {
  GET: vi.fn(async (path: string) => {
    if (path === "/v1/seller/drafts/{id}")
      return { data: { id: DRAFT_ID, listingId: COPY_ID, listingStatus: server.listingStatus }, response: new Response(null, { status: 200 }) };
    if (path === "/v1/seller/listings/{id}")
      return server.copyStatus === 200 ? { data: copy, response: new Response(null, { status: 200 }) } : { data: undefined, error: undefined, response: new Response(null, { status: server.copyStatus }) };
    if (path === "/v1/seller/store") return { data: { name: "Page 237" }, response: new Response(null, { status: 200 }) };
    if (path === "/v1/pricing") return { data: { shopRateBps: 650 }, response: new Response(null, { status: 200 }) };
    return { data: { available: true }, response: new Response(null, { status: 200 }) };
  }),
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: StudioPage } = await import("@/app/[locale]/(seller)/seller/studio/[draftId]/page");
const page = async () => renderWithIntl(await StudioPage({ params: Promise.resolve({ draftId: DRAFT_ID }) }));

beforeEach(() => {
  server.listingStatus = "REMOVED";
  server.copyStatus = 200;
  client.GET.mockClear();
  studio.mockClear();
});

describe("the studio of a removed copy's change (story 10-04)", () => {
  it("shows why the copy was removed, with the reason, never the form", async () => {
    await page();
    expect(screen.getByRole("heading", { name: "Binah Shelf a retiré « Ville cruelle » de la vente." })).toBeInTheDocument();
    expect(screen.getByText("Raison : photos d’un autre exemplaire")).toBeInTheDocument();
    expect(screen.queryByText("listing-studio")).toBeNull();
    expect(client.GET).toHaveBeenCalledWith("/v1/seller/listings/{id}", expect.objectContaining({ params: { path: { id: COPY_ID } } }));
  });

  it("a copy that cannot be read still never opens the form", async () => {
    server.copyStatus = 404;
    await page();
    expect(screen.queryByText("listing-studio")).toBeNull();
  });

  it("a copy still on sale opens the studio, without reading the copy", async () => {
    server.listingStatus = "PUBLISHED";
    await page();
    expect(screen.getByText("listing-studio")).toBeInTheDocument();
    expect(client.GET).not.toHaveBeenCalledWith("/v1/seller/listings/{id}", expect.anything());
  });

  it("the studio gets the shop's share of the service fee for its preview (story 08-12, AC 7)", async () => {
    server.listingStatus = "PUBLISHED";
    await page();
    expect(studio).toHaveBeenCalledWith(expect.objectContaining({ shopRateBps: 650 }));
  });
});
