import type { MyListing } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListingEditor } from "@/components/seller/listing-editor";
import { MyBooks } from "@/components/seller/my-books";
import { PriceHint } from "@/components/seller/price-hint";
import { actionsOf, chipsOf, readFilter, saveListing, valuesOf } from "@/lib/my-books";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }), usePathname: () => "/seller/books" }));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));

let n = 0;
function listing(state: MyListing["state"], extra: Partial<MyListing> = {}): MyListing {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status: state === "DRAFT" || state === "REFUSED" ? "DRAFT" : state === "WITHDRAWN" ? "WITHDRAWN" : "PUBLISHED",
    state,
    refusalReason: state === "REFUSED" ? "Couverture illisible" : null,
    condition: "GOOD",
    priceXaf: 2500,
    quantity: state === "SOLD_OUT" ? 0 : 1,
    description: null,
    sellerRef: null,
    publishedAt: state === "DRAFT" ? null : "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-02T10:00:00.000Z",
    deletable: state === "DRAFT",
    book: { slug: `livre-${n}`, title: `Livre ${state}`, author: "Mongo Beti" },
    edition: { id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, status: state === "WAITING_REVIEW" ? "PENDING_REVIEW" : "APPROVED" },
    photos: [{ id: `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`, url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" }],
    ...extra,
  };
}

const ALL = (["DRAFT", "WAITING_REVIEW", "ONLINE", "SOLD_OUT", "WITHDRAWN", "REFUSED"] as const).map((state) => listing(state));

let sent: Array<{ url: string; method?: string; body?: unknown }> = [];
function api(answer: (url: string, method: string) => Response = () => Response.json({ range: null })) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const method = init?.method ?? "GET";
    sent.push({ url, method, body: init?.body ? JSON.parse(init.body as string) : undefined });
    return answer(url, method);
  });
}

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("« Mes livres » (story 04-06)", () => {
  it("every status and the refusal reason", () => {
    renderWithIntl(<MyBooks items={ALL} filter="tout" />);
    expect(screen.getByRole("heading", { level: 1, name: "Mes livres" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter un livre" })).toHaveAttribute("href", "/seller/books/new");
    const rows = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const notes = rows.map((row) => row.querySelector("[data-slot=book-note]")!.firstChild!.textContent);
    expect(notes).toEqual(["Brouillon", "En attente de vérification", "En ligne", "Épuisé", "Retiré", "Fiche refusée : Couverture illisible"]);
    // The row: its title opens its edit view, its condition, price and stock (a plain number).
    const online = within(rows[2]!);
    expect(online.getByRole("link", { name: "Modifier « Livre ONLINE »" })).toHaveAttribute("href", `/seller/books/${ALL[2]!.id}`);
    expect(rows[2]).toHaveTextContent("Bon état");
    expect(rows[2]).toHaveTextContent(/2\s500\sF/);
    expect(rows[2]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("1");
    expect(rows[3]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("0");
    // Epic 05's places: no stepper, no « Réservé » yet; the right column waits empty.
    expect(screen.queryByRole("button", { name: /exemplaire/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Réservé|Corriger un stock|Scanner/);
    expect(document.querySelector("[data-slot=stock-panel]")).toBeEmptyDOMElement();
  });

  it("the chips count and filter, from the URL", () => {
    const used = listing("ONLINE", { condition: "NEW" });
    const items = [...ALL, used];
    expect(chipsOf(items, "tout").map(({ filter, count }) => [filter, count])).toEqual([
      ["tout", 7],
      ["occasion", 6],
      ["brouillons", 1],
      ["en-attente", 1],
      ["retires", 1],
      ["refusees", 1],
    ]);
    // A chip of this story shows only when it holds a copy; the board's three always.
    expect(chipsOf([used], "tout").map(({ filter }) => filter)).toEqual(["tout", "occasion", "brouillons"]);
    expect(readFilter("retires")).toBe("retires");
    expect(readFilter(["brouillons", "x"])).toBe("brouillons");
    expect(readFilter("inconnu")).toBe("tout");
    expect(readFilter(undefined)).toBe("tout");

    renderWithIntl(<MyBooks items={items} filter="refusees" />);
    const chips = within(screen.getByRole("navigation", { name: "Filtrer mes livres" })).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Tout · 7", "Occasion · 6", "Brouillons · 1", "En attente · 1", "Retirés · 1", "Fiches refusées · 1"]);
    expect(chips.map((chip) => chip.getAttribute("href"))).toEqual([
      "/seller/books",
      "/seller/books?filtre=occasion",
      "/seller/books?filtre=brouillons",
      "/seller/books?filtre=en-attente",
      "/seller/books?filtre=retires",
      "/seller/books?filtre=refusees",
    ]);
    expect(chips[5]).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("no book yet: the empty state leads to « Ajouter un livre »", () => {
    renderWithIntl(<MyBooks items={[]} filter="tout" />);
    expect(screen.getByRole("heading", { level: 1, name: "Vous n'avez pas encore de livre en vente" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter un livre" })).toHaveAttribute("href", "/seller/books/new");
  });

  it("what each state may do", () => {
    const of = (state: MyListing["state"]) => actionsOf(listing(state));
    expect(of("DRAFT")).toEqual({ changeEdition: true, withdraw: false, publish: "publish", remove: true });
    expect(of("REFUSED")).toEqual({ changeEdition: true, withdraw: false, publish: "publish", remove: false });
    expect(of("ONLINE")).toEqual({ changeEdition: false, withdraw: true, publish: null, remove: false });
    expect(of("SOLD_OUT")).toMatchObject({ withdraw: true, publish: null });
    expect(of("WAITING_REVIEW")).toMatchObject({ withdraw: true, publish: null });
    expect(of("WITHDRAWN")).toEqual({ changeEdition: false, withdraw: false, publish: "republish", remove: false });
  });

  it("a save sends the copy without its quantity, clearing empty texts", async () => {
    api(() => Response.json(ALL[2]));
    const copy = ALL[2]!;
    const outcome = await saveListing(copy, copy.edition.id, { ...valuesOf(copy), price: "3 000" }, ["p1"]);
    expect(outcome.ok).toBe(true);
    expect(sent).toEqual([
      {
        url: `/api/v1/seller/listings/${copy.id}`,
        method: "PATCH",
        body: { condition: "GOOD", priceXaf: 3000, description: null, sellerRef: null, photoUploadIds: ["p1"] },
      },
    ]);
    // A price under the floor is said before sending.
    expect(await saveListing(copy, copy.edition.id, { ...valuesOf(copy), price: "99" }, [])).toEqual({ ok: false, fields: { price: "priceLow" } });
    expect(sent).toHaveLength(1);
  });

  it("« Retirer de la vente » asks first, then withdraws and goes back to the list", async () => {
    const copy = listing("ONLINE");
    api((url, method) => (url.endsWith("/withdraw") && method === "POST" ? Response.json({ ...copy, state: "WITHDRAWN" }) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    expect(screen.getByRole("heading", { level: 1, name: copy.book.title })).toBeInTheDocument();
    expect(screen.getByText("Statut : En ligne")).toBeInTheDocument();
    // A published copy keeps its book, and its quantity is only read.
    expect(screen.queryByLabelText("Titre, auteur ou ISBN")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Un de plus" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Supprimer le brouillon" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retirer de la vente" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Retirer « Livre ONLINE » de la vente ?");
    expect(sent.filter((s) => s.method === "POST")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.filter((s) => s.method === "POST").map((s) => s.url)).toEqual([`/api/v1/seller/listings/${copy.id}/withdraw`]);
    expect(toastSuccess).toHaveBeenCalledWith("« Livre ONLINE » est retiré de la vente.");
  });

  it("« Remettre en ligne » saves, then publishes; a missing photo is said by the API's answer", async () => {
    const copy = listing("WITHDRAWN");
    api((url, method) => {
      if (method === "PATCH") return Response.json(copy);
      if (url.endsWith("/publish")) return Response.json({ error: { code: "PHOTO_REQUIRED", message: "", requestId: "r" } }, { status: 400 });
      return Response.json({ range: null });
    });
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    await user.click(screen.getByRole("button", { name: "Remettre en ligne" }));
    expect(await screen.findByText("Ajoutez au moins la photo de couverture : un livre d'occasion se vend sur ses photos.")).toBeInTheDocument();
    expect(sent.filter((s) => s.method !== "GET").map((s) => s.method)).toEqual(["PATCH", "POST"]);
    expect(push).not.toHaveBeenCalled();
  });

  it("a refused reference's draft shows the reason and must pick another book to publish", async () => {
    const copy = listing("REFUSED");
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    expect(screen.getByText("Fiche refusée : Couverture illisible")).toBeInTheDocument();
    expect(screen.getByLabelText("Titre, auteur ou ISBN")).toBeInTheDocument();
    // No proposal from the edit view.
    expect(screen.queryByRole("button", { name: /Créer la fiche du livre/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText("Choisissez le livre dans le catalogue.")).toBeInTheDocument();
    expect(sent.filter((s) => s.method !== "GET")).toEqual([]);
  });
});

describe("the price hint (story 04-06)", () => {
  it("says the other shops' range for the edition and condition", async () => {
    api(() => Response.json({ range: { minXaf: 2000, maxXaf: 3500 } }));
    renderWithIntl(<PriceHint editionId="e1" condition="GOOD" />);
    expect(await screen.findByText(/Autres « bon état » : 2\s000 – 3\s500 F/)).toBeInTheDocument();
    expect(sent.map((s) => s.url)).toEqual(["/api/v1/seller/editions/e1/price-range?condition=GOOD"]);
  });

  it("says nothing below three shops, or without an edition", async () => {
    api(() => Response.json({ range: null }));
    const { container } = renderWithIntl(<PriceHint editionId="e1" condition="NEW" />);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
    const none = renderWithIntl(<PriceHint editionId={null} condition="NEW" />);
    expect(none.container).toBeEmptyDOMElement();
    expect(sent).toHaveLength(1);
  });
});
