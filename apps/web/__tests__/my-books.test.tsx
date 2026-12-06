import type { MyListing } from "@binah/openapi-client";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListingEditor } from "@/components/seller/listing-editor";
import { MyBooks } from "@/components/seller/my-books";
import { PriceHint } from "@/components/seller/price-hint";
import { RefusedRowActions } from "@/components/seller/refused-row-actions";
import { CLIENT_NAMESPACES, pickMessages } from "@/lib/client-messages";
import { NextIntlClientProvider } from "next-intl";
import messages from "../messages/fr.json";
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
    deletable: state === "DRAFT" || state === "REFUSED",
    book: { slug: `livre-${n}`, title: `Livre ${state}`, author: "Mongo Beti", language: "fr", rayon: "ROMANS" },
    edition: { id: `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`, publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, pages: 180, status: state === "WAITING_REVIEW" ? "PENDING_REVIEW" : "APPROVED" },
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
    // Without the page's stock provider (the stepper and « Corriger un stock » are story 05-01's, stock-correction.test.tsx): a plain number, no panel; no « Réservé » yet.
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
    renderWithIntl(<MyBooks items={[ALL[2]!]} filter="tout" />);
    const [row] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    const condition = row!.querySelector("[data-slot=condition-cell]")!;
    expect(within(condition as HTMLElement).getByText("État : Bon état")).toHaveClass("sr-only");
    expect(condition.querySelector("[aria-hidden=true]")).toHaveTextContent("Bon état");
    const price = row!.querySelector("[data-slot=price-cell]")!;
    expect(within(price as HTMLElement).getByText(/^Prix : 2\s500\sF$/)).toHaveClass("sr-only");
    expect(price.querySelector("[aria-hidden=true]")).toHaveTextContent(/2\s500\sF/);
    expect(within(row!.querySelector("[data-slot=stock-cell]") as HTMLElement).getByText("1 exemplaire en stock")).toHaveClass("sr-only");
  });

  it("a refused reference's row says how to go on, and deletes once confirmed (D1)", async () => {
    const copy = listing("REFUSED", { status: "WITHDRAWN" });
    api((_url, method) => (method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<MyBooks items={[copy, ALL[2]!]} filter="tout" />);
    const [refusedRow, onlineRow] = within(screen.getByRole("list", { name: "Mes livres" })).getAllByRole("listitem");
    expect(refusedRow).toHaveTextContent("Fiche refusée : Couverture illisible");
    expect(refusedRow).toHaveTextContent("Corrigez le titre ou l’auteur du livre, ou supprimez ce livre puis ajoutez-le à nouveau avec « Ajouter un livre ».");
    expect(onlineRow!.querySelector("[data-slot=refused-next]")).toBeNull();
    await user.click(within(refusedRow!).getByRole("button", { name: `Supprimer « ${copy.book.title} »` }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Supprimer ce livre ?");
    expect(sent.filter((s) => s.method === "DELETE")).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(sent.filter((s) => s.method === "DELETE").map((s) => s.url)).toEqual([`/api/v1/seller/listings/${copy.id}`]);
    expect(toastSuccess).toHaveBeenCalledWith(`« ${copy.book.title} » est supprimé. Ajoutez-le à nouveau avec « Ajouter un livre ».`);
  });

  it("the refused row's words reach the browser with the page's messages, never as keys (browser re-check, round 1)", () => {
    render(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.myBooks)}>
        <RefusedRowActions listing={listing("REFUSED")} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(/^Corrigez le titre ou l’auteur du livre/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Supprimer « Livre REFUSED »$/ })).toHaveTextContent("Supprimer ce livre");
  });

  it("what each state may do", () => {
    const of = (state: MyListing["state"]) => actionsOf(listing(state));
    // « Le livre » is editable in every state (story 04-07, A3): no state decides it any more.
    expect(of("DRAFT")).toEqual({ withdraw: false, publish: "publish", remove: "remove" });
    expect(actionsOf(listing("DRAFT", { deletable: false }))).toMatchObject({ remove: null });
    expect(of("REFUSED")).toEqual({ withdraw: false, publish: "publish", remove: "removeRefused" });
    // A withdrawn copy of a reference refused later (review P2-1): its book corrected, then « Remettre en ligne », or deleted.
    expect(actionsOf(listing("REFUSED", { status: "WITHDRAWN" }))).toEqual({ withdraw: false, publish: "republish", remove: "removeRefused" });
    expect(of("ONLINE")).toEqual({ withdraw: true, publish: null, remove: null });
    expect(of("SOLD_OUT")).toMatchObject({ withdraw: true, publish: null });
    expect(of("WAITING_REVIEW")).toMatchObject({ withdraw: true, publish: null });
    expect(of("WITHDRAWN")).toEqual({ withdraw: false, publish: "republish", remove: null });
  });

  it("a save sends the copy without its quantity, clearing empty texts; the book only when it changed", async () => {
    api(() => Response.json(ALL[2]));
    const copy = ALL[2]!;
    const outcome = await saveListing(copy, null, { ...valuesOf(copy), price: "3 000" }, ["p1"]);
    expect(outcome.ok).toBe(true);
    expect(sent).toEqual([
      {
        url: `/api/v1/seller/listings/${copy.id}`,
        method: "PATCH",
        body: { condition: "GOOD", priceXaf: 3000, description: null, sellerRef: null, photoUploadIds: ["p1"] },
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
    expect(screen.getByLabelText("Prix").getAttribute("aria-describedby")?.split(" ")).toContain(hint.id);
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
    expect(await screen.findByText("Ajoutez au moins une photo du livre pour le publier : les lecteurs achètent sur photo.")).toBeInTheDocument();
    expect(sent.filter((s) => s.method !== "GET").map((s) => s.method)).toEqual(["PATCH", "POST"]);
    expect(push).not.toHaveBeenCalled();
  });

  it("a refused reference's draft shows the reason; publishing sends its book, so it leaves the refused one (story 04-07)", async () => {
    const copy = listing("REFUSED");
    api((url, method) => (method === "PATCH" ? Response.json(copy) : url.endsWith("/publish") ? Response.json({ ...copy, state: "ONLINE" }) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    expect(screen.getByText("Fiche refusée : Couverture illisible")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Titre" })).toHaveValue(copy.book.title);
    // No proposal from the edit view.
    expect(screen.queryByRole("button", { name: /Créer la fiche du livre/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    const writes = sent.filter((s) => s.method !== "GET");
    expect(writes.map((s) => s.method)).toEqual(["PATCH", "POST"]);
    expect(writes[0]!.body).toMatchObject({ book: { title: copy.book.title, author: "Mongo Beti" }, fromEditionId: copy.edition.id });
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

  it("a withdrawn copy of a refused reference: its book corrected, « Remettre en ligne », or « Supprimer ce livre » and added again (P2-1, D1)", async () => {
    const copy = listing("REFUSED", { status: "WITHDRAWN" });
    api((_url, method) => (method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ range: null })));
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    expect(screen.getByText("Fiche refusée : Couverture illisible")).toBeInTheDocument();
    expect(screen.getByText("Ce livre n'est pas au catalogue sous la bonne fiche ? Corrigez « Le livre », ou supprimez-le et ajoutez-le à nouveau.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Titre" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remettre en ligne" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retirer de la vente" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Supprimer ce livre" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Supprimer ce livre ?");
    await user.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.filter((s) => s.method === "DELETE").map((s) => s.url)).toEqual([`/api/v1/seller/listings/${copy.id}`]);
    expect(toastSuccess).toHaveBeenCalledWith(`« ${copy.book.title} » est supprimé. Ajoutez-le à nouveau avec « Ajouter un livre ».`);
  });
});

describe("a copy whose stock was corrected (story 05-01, review P2-1)", () => {
  it("is not deleted: the API's refusal is said in French and the page is read again", async () => {
    const copy = listing("REFUSED", { status: "WITHDRAWN" });
    api((_url, method) =>
      method === "DELETE" ? Response.json({ error: { code: "STOCK_HISTORY_KEPT", message: "", requestId: "r" } }, { status: 409 }) : Response.json({ range: null }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ListingEditor listing={copy} shopName="Page 237" />);
    await user.click(screen.getByRole("button", { name: "Supprimer ce livre" }));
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
