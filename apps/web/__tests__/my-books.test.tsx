import type { MyListing } from "@binah/openapi-client";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookRow } from "@/components/seller/book-row";
import { ListingEditor } from "@/components/seller/listing-editor";
import { MyBooks } from "@/components/seller/my-books";
import { PriceHint } from "@/components/seller/price-hint";
import { StockHistoryProvider } from "@/components/seller/stock-history";
import { actionsOf, bookValuesOf, chipsOf, readFilter, saveListing, valuesOf } from "@/lib/my-books";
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
    status: state === "DRAFT" ? "DRAFT" : state === "WITHDRAWN" ? "WITHDRAWN" : "PUBLISHED",
    state,
    condition: "GOOD",
    priceXaf: 2500,
    quantity: state === "SOLD_OUT" ? 0 : 1,
    reservedQuantity: 0,
    // No alert (threshold 0), as the API would then answer: « Stock bas » is stock-alerts.test.tsx.
    lowStockThreshold: 0,
    stockState: state === "SOLD_OUT" ? "SOLD_OUT" : state === "ONLINE" ? "IN_STOCK" : "OFF_SALE",
    description: null,
    otherTitle: null,
    sellerRef: null,
    publishedAt: state === "DRAFT" ? null : "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-02T10:00:00.000Z",
    deletable: state === "DRAFT",
    book: { slug: `livre-${n}`, title: `Livre ${state}`, author: "Mongo Beti", language: "fr", rayon: "ROMANS" },
    edition: { id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, pages: 180 },
    useEditionCover: false,
    photos: [{ id: `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`, url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg", isMain: false, tableOfContents: false }],
    ...extra,
  };
}

const ALL = (["DRAFT", "ONLINE", "SOLD_OUT", "WITHDRAWN"] as const).map((state) => listing(state));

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
  it("every status; none names a pending or refused book sheet (story 04-08)", async () => {
    api(() => Response.json({ items: [], next: null }));
    // As the page renders it: inside its stock history (story 05-03).
    renderWithIntl(
      <StockHistoryProvider listings={ALL}>
        <MyBooks items={ALL} filter="tout" />
      </StockHistoryProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Mes livres" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ajouter un livre" })).toHaveAttribute("href", "/seller/books/new");
    const rows = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const notes = rows.map((row) => row.querySelector("[data-slot=book-note]")!.firstChild!.textContent);
    expect(notes).toEqual(["Brouillon", "En ligne", "Épuisé", "Retiré"]);
    expect(document.body).not.toHaveTextContent(/vérification|refusée|En attente/);
    // The row: its condition, price and stock (a plain number). Its title opens the book's stock
    // history (story 05-03), whose footer « Modifier ce livre » leads to the edit view.
    expect(rows[1]).toHaveTextContent("Bon état");
    expect(rows[1]).toHaveTextContent(/2\s500\sF/);
    expect(rows[1]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("1");
    expect(rows[2]!.querySelector("[data-slot=stock-cell]")).toHaveTextContent("0");
    // Without the page's stock provider (the stepper and « Corriger un stock » are story 05-01's, stock-correction.test.tsx): a plain number, no panel. « Réservé » is story 05-02's column (« the reserved column » below).
    expect(screen.queryByRole("button", { name: /exemplaire/ })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Corriger un stock|Scanner/);
    expect(document.querySelector("[data-slot=stock-panel]")).toBeEmptyDOMElement();
    await userEvent.setup().click(within(rows[1]!).getByRole("button", { name: "Historique du stock de « Livre ONLINE »" }));
    const history = await screen.findByRole("dialog", { name: "Livre ONLINE" });
    expect(within(history).getByRole("link", { name: "Modifier ce livre" })).toHaveAttribute("href", `/seller/books/${ALL[1]!.id}`);
  });

  it("the chips count and filter, from the URL", () => {
    const used = listing("ONLINE", { condition: "NEW" });
    const items = [...ALL, used];
    expect(chipsOf(items, "tout").map(({ filter, count }) => [filter, count])).toEqual([
      ["tout", 5],
      // Story 05-04's stock chips, after « Tout » (stock-alerts.test.tsx).
      ["stock-bas", 0],
      ["epuises", 1],
      ["reserves", 0],
      ["occasion", 4],
      ["brouillons", 1],
      ["retires", 1],
    ]);
    // « En attente » and « Fiches refusées » are gone (story 04-08): their old URLs read « Tout ».
    expect(readFilter("en-attente")).toBe("tout");
    expect(readFilter("refusees")).toBe("tout");
    // A chip of this story shows only when it holds a copy; the board's six always.
    expect(chipsOf([used], "tout").map(({ filter }) => filter)).toEqual(["tout", "stock-bas", "epuises", "reserves", "occasion", "brouillons"]);
    expect(readFilter("retires")).toBe("retires");
    expect(readFilter(["brouillons", "x"])).toBe("brouillons");
    expect(readFilter("inconnu")).toBe("tout");
    expect(readFilter(undefined)).toBe("tout");

    renderWithIntl(<MyBooks items={items} filter="retires" />);
    const chips = within(screen.getByRole("navigation", { name: "Filtrer mes livres" })).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Tout · 5", "Stock bas · 0", "Épuisés · 1", "Réservés · 0", "Occasion · 4", "Brouillons · 1", "Retirés · 1"]);
    expect(chips.map((chip) => chip.getAttribute("href"))).toEqual([
      "/seller/books",
      "/seller/books?filtre=stock-bas",
      "/seller/books?filtre=epuises",
      "/seller/books?filtre=reserves",
      "/seller/books?filtre=occasion",
      "/seller/books?filtre=brouillons",
      "/seller/books?filtre=retires",
    ]);
    expect(chips[6]).toHaveAttribute("aria-current", "page");
    expect(within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("no book yet: the page head stays above the empty state, both lead to « Ajouter un livre » (review P3-8)", () => {
    renderWithIntl(<MyBooks items={[]} filter="tout" />);
    const title = screen.getByRole("heading", { level: 1, name: "Mes livres" });
    const empty = screen.getByRole("heading", { level: 2, name: "Vous n'avez pas encore de livre en vente" });
    expect(title.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const adds = screen.getAllByRole("link", { name: "Ajouter un livre" });
    expect(adds).toHaveLength(2);
    for (const add of adds) expect(add).toHaveAttribute("href", "/seller/books/new");
  });

  it("each cell of a row is named for a screen reader (review P3-8)", () => {
    renderWithIntl(<MyBooks items={[ALL[1]!]} filter="tout" />);
    const [row] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const condition = row!.querySelector("[data-slot=condition-cell]")!;
    expect(within(condition as HTMLElement).getByText("État : Bon état")).toHaveClass("sr-only");
    expect(condition.querySelector("[aria-hidden=true]")).toHaveTextContent("Bon état");
    const price = row!.querySelector("[data-slot=price-cell]")!;
    expect(within(price as HTMLElement).getByText(/^Prix : 2\s500\sF$/)).toHaveClass("sr-only");
    expect(price.querySelector("[aria-hidden=true]")).toHaveTextContent(/2\s500\sF/);
    expect(within(row!.querySelector("[data-slot=stock-cell]") as HTMLElement).getByText("1 exemplaire en stock")).toHaveClass("sr-only");
  });

  it("the reserved column: « n · paiement en cours », else « — », hidden under 1100 px like the price, where the note says it (story 05-02)", () => {
    const held = listing("ONLINE", { quantity: 1, reservedQuantity: 1 });
    renderWithIntl(<MyBooks items={[held, ALL[1]!]} filter="tout" />);
    const [heldRow, freeRow] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const cell = heldRow!.querySelector<HTMLElement>("[data-slot=reserved-cell]")!;
    expect(cell.querySelector("[aria-hidden=true]")).toHaveTextContent("1 · paiement en cours");
    expect(within(cell).getByText("Réservé : 1 exemplaire, paiement en cours")).toHaveClass("sr-only");
    expect(cell).toHaveClass("hidden", "min-[1101px]:block");
    const free = freeRow!.querySelector<HTMLElement>("[data-slot=reserved-cell]")!;
    expect(free.querySelector("[aria-hidden=true]")).toHaveTextContent("—");
    expect(within(free).getByText("Réservé : aucun")).toHaveClass("sr-only");
    // Under 1100 px, where the column is hidden, the held count joins the row's note (as the price does).
    expect(heldRow!.querySelector("[data-slot=reserved-note]")).toHaveTextContent("· 1 réservé, paiement en cours");
    expect(heldRow!.querySelector("[data-slot=reserved-note]")).toHaveClass("min-[1101px]:hidden");
    expect(freeRow!.querySelector("[data-slot=reserved-note]")).toBeNull();
    // The head names the column, at the same breakpoint.
    expect(screen.getByText("Réservé", { selector: "span" })).toHaveClass("hidden", "min-[1101px]:block");
  });

  it("what each state may do", () => {
    const of = (state: MyListing["state"]) => actionsOf(listing(state));
    // « Le livre » is editable in every state (story 04-07, A3): no state decides it any more.
    expect(of("DRAFT")).toEqual({ withdraw: false, publish: "publish", remove: "remove" });
    expect(actionsOf(listing("DRAFT", { deletable: false }))).toMatchObject({ remove: null });
    expect(of("ONLINE")).toEqual({ withdraw: true, publish: null, remove: null });
    expect(of("SOLD_OUT")).toMatchObject({ withdraw: true, publish: null });
    expect(of("WITHDRAWN")).toEqual({ withdraw: false, publish: "republish", remove: null });
  });

  it("a save sends the copy without its quantity, clearing empty texts; the book only when it changed", async () => {
    api(() => Response.json(ALL[1]));
    const copy = ALL[1]!;
    const outcome = await saveListing(copy, null, { ...valuesOf(copy), price: "3 000" }, ["p1"]);
    expect(outcome.ok).toBe(true);
    expect(sent).toEqual([
      {
        url: `/api/v1/seller/listings/${copy.id}`,
        method: "PATCH",
        body: { condition: "GOOD", priceXaf: 3000, description: null, sellerRef: null, photoUploadIds: ["p1"], mainUploadId: null, useEditionCover: false },
      },
    ]);
    // A price under the floor, or an author emptied, is said before sending.
    expect(await saveListing(copy, null, { ...valuesOf(copy), price: "99" }, [])).toEqual({ ok: false, fields: { price: "priceLow" }, book: {} });
    expect(await saveListing(copy, { values: { ...bookValuesOf(copy), author: " " }, fromEditionId: null }, valuesOf(copy), [])).toEqual({ ok: false, fields: {}, book: { author: "authorMissing" } });
    expect(sent).toHaveLength(1);
    // The book corrected goes with the copy's edition as the hint (story 04-07).
    await saveListing(copy, { values: { ...bookValuesOf(copy), author: "Mongo Béti" }, fromEditionId: null }, valuesOf(copy), []);
    expect(sent.at(-1)!.body).toMatchObject({
      book: { title: copy.book.title, author: "Mongo Béti", publisher: "Clé", publishedYear: 1971, language: "fr", rayon: "ROMANS", pages: 180 },
      fromEditionId: copy.edition.id,
    });
    // A suggestion tapped is the hint, not the copy's edition (review P2-2).
    await saveListing(copy, { values: bookValuesOf(copy), fromEditionId: "e-tapped" }, valuesOf(copy), []);
    expect(sent.at(-1)!.body).toMatchObject({ fromEditionId: "e-tapped" });
  });

  it("« Retirer de la vente » asks first, then withdraws and goes back to the list", async () => {
    const copy = listing("ONLINE");
    api((url, method) => (url.endsWith("/withdraw") && method === "POST" ? Response.json({ ...copy, state: "WITHDRAWN" }) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    expect(screen.getByRole("heading", { level: 1, name: "Modifier le livre" })).toBeInTheDocument();
    expect(screen.getByText("Statut : En ligne")).toBeInTheDocument();
    // « Le livre » filled with the copy's, editable even published (A3); its quantity only read.
    expect(screen.getByRole("combobox", { name: "Titre" })).toHaveValue(copy.book.title);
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

  it("« Retirer » saves a changed field first (review P3-5)", async () => {
    const copy = listing("ONLINE");
    api((url, method) => {
      if (method === "PATCH") return Response.json({ ...copy, priceXaf: 3000 });
      if (url.endsWith("/withdraw")) return Response.json({ ...copy, state: "WITHDRAWN" });
      return Response.json({ range: null });
    });
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    const price = screen.getByLabelText("Prix");
    await user.clear(price);
    await user.type(price, "3000");
    await user.click(screen.getByRole("button", { name: "Retirer de la vente" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    const writes = sent.filter((s) => s.method !== "GET");
    expect(writes.map((s) => [s.method, s.url])).toEqual([
      ["PATCH", `/api/v1/seller/listings/${copy.id}`],
      ["POST", `/api/v1/seller/listings/${copy.id}/withdraw`],
    ]);
    expect(writes[0]!.body).toMatchObject({ priceXaf: 3000 });
  });

  it("a conflict (the copy changed meanwhile) refreshes the page (review P3-4)", async () => {
    const copy = listing("ONLINE");
    api((url) =>
      url.endsWith("/withdraw") ? Response.json({ error: { code: "NOT_PUBLISHED", message: "", requestId: "r" } }, { status: 409 }) : Response.json({ range: null }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    await user.click(screen.getByRole("button", { name: "Retirer de la vente" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Retirer" }));
    expect(await screen.findByText("Ce livre vient de changer : la page est à jour, réessayez.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("the price hint describes the price input (review P3-8)", async () => {
    api(() => Response.json({ range: { minXaf: 2000, maxXaf: 3500 } }));
    renderWithIntl(<ListingEditor listing={listing("ONLINE")} shopName="Page 237" />);
    const hint = await screen.findByText(/Autres « bon état » : 2\s000 – 3\s500 F/);
    expect(hint.id).not.toBe("");
    // The hint reports itself shown (`onShown`), then the input takes its id on the next render.
    await waitFor(() => expect(screen.getByLabelText("Prix").getAttribute("aria-describedby")?.split(" ")).toContain(hint.id));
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
    expect(await screen.findByText("Ajoutez au moins une photo de votre exemplaire.")).toBeInTheDocument();
    expect(sent.filter((s) => s.method !== "GET").map((s) => s.method)).toEqual(["PATCH", "POST"]);
    expect(push).not.toHaveBeenCalled();
  });

  it("an edited author goes with the save; unchanged, the book is not sent", async () => {
    const copy = listing("ONLINE");
    api((_url, method) => (method === "PATCH" ? Response.json(copy) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.find((s) => s.method === "PATCH")!.body).not.toHaveProperty("book");
    push.mockReset();
    const author = screen.getByLabelText("Auteur");
    await user.clear(author);
    await user.type(author, "Mongo Béti");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.filter((s) => s.method === "PATCH").at(-1)!.body).toMatchObject({ book: { author: "Mongo Béti" }, fromEditionId: copy.edition.id });
  });

  describe("the main photo (story 15-02)", () => {
    const A = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" };
    const B = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", url: "https://res.cloudinary.com/x/image/upload/v1/b.jpg" };

    it("the row shows the chosen main photo, else the first", () => {
      const chosen = listing("ONLINE", { photos: [{ ...A, isMain: false, tableOfContents: false }, { ...B, isMain: true, tableOfContents: false }] });
      const first = renderWithIntl(<BookRow listing={chosen} />);
      expect(first.container.querySelector("img")).toHaveAttribute("src", B.url);
      first.unmount();
      const none = renderWithIntl(<BookRow listing={listing("ONLINE", { photos: [{ ...A, isMain: false, tableOfContents: false }, { ...B, isMain: false, tableOfContents: false }] })} />);
      expect(none.container.querySelector("img")).toHaveAttribute("src", A.url);
    });

    it("chosen in the edit view: saved with the copy, the preview shows it; « Retirer » sees it as a change", async () => {
      const copy = listing("ONLINE", { photos: [{ ...A, isMain: false, tableOfContents: false }, { ...B, isMain: false, tableOfContents: false }] });
      api((_url, method) => (method === "PATCH" ? Response.json(copy) : Response.json({ range: null })));
      const user = userEvent.setup();
      renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
      expect(screen.getByRole("button", { name: "Photo principale : photo 1" })).toHaveAttribute("aria-pressed", "false");
      await user.click(screen.getByRole("button", { name: "Photo principale : photo 2" }));
      const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
      expect(within(preview).getByRole("img", { name: "Photo de l'exemplaire" })).toHaveAttribute("src", B.url);
      await user.click(screen.getByRole("button", { name: "Enregistrer" }));
      await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
      expect(sent.find((s) => s.method === "PATCH")!.body).toMatchObject({ photoUploadIds: [A.id, B.id], mainUploadId: B.id });
    });
  });

  it("a language another shop's book keeps is said under its field, nothing saved (review P2-3)", async () => {
    const copy = listing("ONLINE");
    api((_url, method) =>
      method === "PATCH"
        ? Response.json({ error: { code: "BOOK_SHARED", message: "", requestId: "r", details: [{ field: "book.language", rules: ["shared"] }] } }, { status: 409 })
        : Response.json({ range: null }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    const author = screen.getByLabelText("Auteur");
    await user.clear(author);
    await user.type(author, "Mongo Béti");
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));
    expect(await screen.findByText("D'autres boutiques vendent ce livre : il garde celui de sa fiche.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

});

describe("a copy whose stock was corrected (story 05-01, review P2-1)", () => {
  it("is not deleted: the API's refusal is said in French and the page is read again", async () => {
    const copy = listing("DRAFT");
    api((_url, method) =>
      method === "DELETE" ? Response.json({ error: { code: "STOCK_HISTORY_KEPT", message: "", requestId: "r" } }, { status: 409 }) : Response.json({ range: null }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    await user.click(screen.getByRole("button", { name: "Supprimer le brouillon" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Le stock de ce livre a déjà été corrigé : son historique est gardé, ce livre ne peut plus être supprimé.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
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
