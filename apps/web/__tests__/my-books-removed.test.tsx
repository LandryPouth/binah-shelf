import type { MyListing } from "@binah/openapi-client";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MyBooks } from "@/components/seller/my-books";
import { RemovedState } from "@/components/seller/removed-state";
import { StockHistoryProvider } from "@/components/seller/stock-history";
import { chipsOf } from "@/lib/my-books";
import { openListingDraft } from "@/lib/seller-drafts-server";
import { renderWithIntl } from "./intl";

/** Story 10-04: a copy the owner removed, as its seller sees it in « Mes livres ». */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/seller/books" }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const REMOVAL = { reason: "photos d’un autre exemplaire", removedAt: "2026-12-14T09:30:00.000Z" };
/** A change of the copy, opened in the studio before the owner removed it (story 15-06). */
const OPEN_CHANGE = {
  id: "22222222-2222-4222-8222-000000000101",
  listingId: "00000000-0000-4000-8000-000000000101",
  title: "Ville cruelle",
  photoUrl: null,
  missing: [],
  updatedAt: "2026-12-14T09:00:00.000Z",
};
const REMOVED: MyListing = {
  id: "00000000-0000-4000-8000-000000000101",
  status: "REMOVED",
  state: "REMOVED",
  condition: "GOOD",
  priceXaf: 4300,
  quantity: 2,
  reservedQuantity: 0,
  lowStockThreshold: 0,
  stockState: "OFF_SALE",
  description: null,
  otherTitle: null,
  sellerRef: null,
  publishedAt: "2026-12-02T10:00:00.000Z",
  createdAt: "2026-12-02T10:00:00.000Z",
  deletable: false,
  book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Mongo Beti", language: "fr", rayon: "ROMANS" },
  edition: { id: "11111111-1111-4111-8111-000000000101", publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, pages: 180 },
  useEditionCover: false,
  removal: REMOVAL,
  photos: [],
};

describe("a copy removed by Binah Shelf (story 10-04)", () => {
  it("removed row shows reason", () => {
    renderWithIntl(
      <StockHistoryProvider listings={[REMOVED]}>
        <MyBooks items={[REMOVED]} filter="tout" drafts={[OPEN_CHANGE]} />
      </StockHistoryProvider>,
    );
    const row = within(screen.getByRole("list", { name: "Mes livres" })).getByRole("listitem");
    expect(row.querySelector("[data-slot=book-note]")).toHaveTextContent("Retiré par Binah Shelf");
    // The title opens why, never the history or the form; the stock is read only.
    const open = within(row).getByRole("link", { name: "« Ville cruelle », retiré par Binah Shelf : voir pourquoi" });
    expect(open).toHaveAttribute("href", `/seller/books/${REMOVED.id}`);
    expect(within(row).queryByRole("button", { name: /stock|ajouter|retirer un/i })).toBeNull();
    expect(row.querySelector("[data-slot=stock-cell]")).toHaveTextContent("2");
    // Counted with the copies off sale.
    expect(chipsOf([REMOVED], "tout").find((chip) => chip.filter === "retires")?.count).toBe(1);
    // A change left open in the studio (story 15-06) is never offered on it: no « Reprendre », no studio link (review round 2, P2-2).
    expect(row.querySelector("[data-slot=pending-change]")).toBeNull();
    expect(within(row).queryByRole("link", { name: /reprendre/i })).toBeNull();
    for (const link of within(row).getAllByRole("link")) expect(link.getAttribute("href")).not.toContain("/seller/studio");

    renderWithIntl(<RemovedState title="Ville cruelle" removal={REMOVAL} />);
    // The page names the book: a seller may have several copies removed (browser pass, review round 1).
    expect(screen.getByRole("heading", { name: "Binah Shelf a retiré « Ville cruelle » de la vente." })).toBeInTheDocument();
    expect(screen.getByText("Raison : photos d’un autre exemplaire")).toBeInTheDocument();
    expect(screen.getByText("Retiré le 14 déc.", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nous contacter" })).toHaveAttribute("href", "/help#contact");
  });

  it("edit page shows why, never the studio", async () => {
    // « Modifier » (`/seller/books/{id}`) asks the studio for the copy's draft; a removed copy answers 409 LISTING_REMOVED.
    const refused = { error: { code: "LISTING_REMOVED" } };
    const client = { POST: vi.fn(async () => ({ data: undefined, error: refused, response: new Response(null, { status: 409 }) })) };
    expect(await openListingDraft(client as never, REMOVED.id)).toEqual({ kind: "removed" });
    expect(client.POST).toHaveBeenCalledWith("/v1/seller/listings/{id}/draft", expect.objectContaining({ params: { path: { id: REMOVED.id } } }));
    // Any other 409 is not taken for a removal.
    client.POST.mockResolvedValueOnce({ data: undefined, error: { error: { code: "DRAFT_LIMIT" } }, response: new Response(null, { status: 409 }) });
    expect(await openListingDraft(client as never, REMOVED.id)).toEqual({ kind: "limit" });
  });
});
