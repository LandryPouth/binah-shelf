import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Story 11-05 inside 15-06's studio: « Mettre en vente » of a request opens
 * `/seller/books/new?title=…&author=…&price=…&condition=…`. The page starts a draft, fills it with the
 * request's book, price and condition through the visitor's own save, then opens the studio on it.
 */
const redirect = vi.hoisted(() => vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT ${url}`); }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));

const DRAFT = { id: "d-1", revision: 1, listingId: null };
const calls: Array<{ method: string; path: string; body?: unknown }> = [];
const client = {
  POST: async (path: string) => {
    calls.push({ method: "POST", path });
    return { data: DRAFT, error: undefined, response: new Response(null, { status: 201 }) };
  },
  PATCH: async (path: string, init: { params: { path: { id: string } }; body: unknown }) => {
    calls.push({ method: "PATCH", path: path.replace("{id}", init.params.path.id), body: init.body });
    return { data: { ...DRAFT, revision: 2 }, error: undefined, response: new Response(null, { status: 200 }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: NewBookPage } = await import("@/app/[locale]/(seller)/seller/books/new/page");

const open = (searchParams: Record<string, string>) => NewBookPage({ params: Promise.resolve({ locale: "fr" }), searchParams: Promise.resolve(searchParams) });

describe("/seller/books/new with a request's prefill (story 11-05)", () => {
  beforeEach(() => {
    calls.length = 0;
    redirect.mockClear();
  });

  it("starts a draft, saves the request's book, price and condition, then opens the studio", async () => {
    await expect(open({ title: "Le Monde s'effondre", author: "Chinua Achebe", price: "4500", condition: "GOOD" })).rejects.toThrow(/NEXT_REDIRECT/);
    expect(calls).toEqual([
      { method: "POST", path: "/v1/seller/drafts" },
      {
        method: "PATCH",
        path: "/v1/seller/drafts/d-1",
        body: { revision: 1, book: { title: "Le Monde s'effondre", author: "Chinua Achebe" }, copy: { condition: "GOOD", priceXaf: 4500 } },
      },
    ]);
    expect(redirect).toHaveBeenCalledWith("/fr/seller/studio/d-1");
  });

  it("without a title, nothing is saved: the empty studio opens", async () => {
    await expect(open({ price: "4500" })).rejects.toThrow(/NEXT_REDIRECT/);
    expect(calls.map((call) => call.method)).toEqual(["POST"]);
    expect(redirect).toHaveBeenCalledWith("/fr/seller/studio/d-1");
  });
});
