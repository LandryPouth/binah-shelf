import type { ListingCopy, ListingDraft, MyRequest, SellerRequest } from "@binah/openapi-client";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, push: vi.fn(), replace }) };
});
const where = vi.hoisted(() => ({ pathname: "/seller/requests" }));
vi.mock("next/navigation", () => ({
  usePathname: () => where.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ refresh, push: vi.fn(), replace }),
}));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { SellerRequests, SellerRequestTabs } = await import("@/components/seller/requests/seller-requests");
const { TableOfContentsPhoto } = await import("@/components/seller/table-of-contents-photo");
const { prefillDraft } = await import("@/lib/seller-drafts-server");
const { saveBodyOf, valuesOfDraft } = await import("@/lib/listing-drafts");
const { MyRequests } = await import("@/components/requests/my-requests");
const { SellerTabBar, SellerTopNav } = await import("@/components/shell/seller-navigation");
const { putOnSaleHref, putOnSalePrefill } = await import("@/lib/requests");
const { CLIENT_NAMESPACES } = await import("@/lib/client-messages");

const EMPTY_DRAFT: ListingDraft = {
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  listingId: null,
  listingStatus: null,
  requestId: null,
  request: null,
  revision: 1,
  book: {},
  fromEditionId: null,
  copy: {},
  photos: [],
  mainUploadId: null,
  tableOfContents: null,
  isbnLookup: null,
  useEditionCover: true,
  otherTitle: null,
  missing: ["TITLE", "AUTHOR", "CONDITION", "PRICE", "PICTURES"],
  errors: [],
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
};

const WANTED: SellerRequest = {
  id: "8f1d2c3b-0000-4000-8000-000000000011",
  title: "Ville cruelle",
  author: "Eza Boto",
  details: "Édition Présence Africaine",
  city: "YAOUNDE",
  createdAt: "2026-12-13T09:00:00.000Z",
  readers: 3,
  acceptedCondition: "USED",
  school: true,
  found: false,
  onMyShelves: true,
  suggestedPriceXaf: 4500,
  book: null,
  answeredByMe: false,
  reportedByMe: false,
  myPriceXaf: null,
  myAnswer: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("seller requests (story 11-05)", () => {
  it("tabs, « Demandé N fois » and « Je l'ai » opening the studio for the request (11-09)", async () => {
    renderWithIntl(<SellerRequestTabs tab="popular" counts={{ popular: 5, mineShelves: 2, school: 1, answered: 0 }} />);
    expect(screen.getByRole("tab", { name: "Les plus demandés" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Dans mes rayons · 2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mes réponses · 0" })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Dans mes rayons · 2" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/seller/requests?tab=mine-shelves", { scroll: false }));

    renderWithIntl(<SellerRequests items={[WANTED]} report={vi.fn()} />);
    // The green dot: a book the shop has had on its shelves.
    expect(screen.getByText("Vous l’avez déjà eu en rayon")).toHaveClass("sr-only");
    // The demand in one line, at every width: the request and its « moi aussi ».
    expect(document.querySelector('[data-slot="demand"]')).toHaveTextContent("Demandé 3 fois");
    // No budget any more, no answer form: « Je l'ai » is a link to the studio.
    expect(screen.queryByText(/Budget/)).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
    const link = screen.getByRole("link", { name: "Je l’ai" });
    const href = new URL(link.getAttribute("href")!, "http://x");
    expect(href.pathname).toMatch(/\/seller\/books\/new$/);
    // « Occasion » accepted: « Bon état », a condition the reader accepts (review 11-09); the price the shop starts from is the suggested one.
    expect(Object.fromEntries(href.searchParams)).toEqual({ request: WANTED.id, title: "Ville cruelle", author: "Eza Boto", price: "4500", condition: "GOOD" });
    // The heading is the title alone: the green dot is beside it, never in its name (review 11-09).
    expect(screen.getByRole("heading", { name: "Ville cruelle" })).toBeInTheDocument();
    expect(screen.queryByText("Trouvé")).toBeNull();
    // A tap says the studio is opening; a second tap does nothing (review 11-09).
    fireEvent.click(link);
    expect(link).toHaveTextContent("Ouverture…");
    expect(link).toHaveAttribute("aria-disabled", "true");
  });

  it("a request another shop's copy found reads « Trouvé »; the shop's own copy on sale hides « déjà eu en rayon » and shows its price now (review 11-09)", () => {
    renderWithIntl(
      <SellerRequests
        items={[
          { ...WANTED, found: true },
          {
            ...WANTED,
            id: "8f1d2c3b-0000-4000-8000-000000000012",
            title: "Le Pauvre Christ de Bomba",
            found: true,
            answeredByMe: true,
            myPriceXaf: 5000,
            myAnswer: { priceXaf: 4200, condition: "GOOD", availability: null, answeredAt: WANTED.createdAt, copyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
          },
        ]}
        report={vi.fn()}
      />,
    );
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first!).getByText("Trouvé")).toBeInTheDocument();
    expect(within(first!).getByText("Vous l’avez déjà eu en rayon")).toBeInTheDocument();
    expect(within(second!).queryByText("Vous l’avez déjà eu en rayon")).toBeNull();
    expect(within(second!).getByText(/^Vous avez répondu · 4\s200\sF$/)).toBeInTheDocument();
    expect(within(second!).queryByRole("link", { name: /Je l’ai|Mettre en vente/ })).toBeNull();
  });

  it("« Je l'ai » carries the linked book, « Neuf » for a new-only request, and no price when none is known", () => {
    const linked = { ...WANTED, title: "ville cruel", author: null, book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Eza Boto" }, acceptedCondition: "NEW_ONLY" as const, suggestedPriceXaf: null };
    expect(putOnSaleHref(linked)).toBe(`/seller/books/new?request=${WANTED.id}&title=Ville+cruelle&author=Eza+Boto&condition=NEW`);
  });

  it("answered by a copy: « Répondu · price », no second « Je l'ai »; an answer of before may still put its copy on sale", () => {
    const byCopy = { priceXaf: 4500, condition: "GOOD" as const, availability: null, answeredAt: WANTED.createdAt, copyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
    renderWithIntl(<SellerRequests items={[{ ...WANTED, answeredByMe: true, myPriceXaf: 4500, myAnswer: byCopy }]} report={vi.fn()} />);
    expect(screen.getByText(/^Vous avez répondu · 4\s500\sF$/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();

    const before = { ...byCopy, condition: null, copyId: null, priceXaf: 4200 };
    renderWithIntl(<SellerRequests items={[{ ...WANTED, answeredByMe: true, myPriceXaf: 4200, myAnswer: before }]} report={vi.fn()} />);
    expect(screen.getByText(/^Vous avez répondu · 4\s200\sF$/)).toBeInTheDocument();
    expect(new URL(screen.getByRole("link", { name: "Mettre en vente" }).getAttribute("href")!, "http://x").searchParams.get("request")).toBe(WANTED.id);
  });

  it("put on sale prefills the studio's new draft with the request", async () => {
    // « Je l'ai » opens the studio (15-06) on a new draft saved with the request, the book, the price and the condition.
    const patch = vi.fn(async (_path: string, init: { params: { path: { id: string } }; body: Record<string, unknown> }) => ({
      data: { ...EMPTY_DRAFT, id: init.params.path.id, revision: 2, requestId: init.body.requestId as string, book: init.body.book as object, copy: init.body.copy as object },
    }));
    const client = { PATCH: patch } as unknown as Parameters<typeof prefillDraft>[0];
    const filled = await prefillDraft(client, EMPTY_DRAFT, { requestId: WANTED.id, book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { price: "4500", condition: "GOOD" } });
    expect(patch).toHaveBeenCalledWith("/v1/seller/drafts/{id}", expect.objectContaining({
      params: { path: { id: EMPTY_DRAFT.id } },
      body: { revision: 1, requestId: WANTED.id, book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 4500 } },
    }));
    expect(filled.revision).toBe(2);
    expect(filled.requestId).toBe(WANTED.id);
    // The photo is still required to publish (rule P4): the photos are left to the seller.
    expect(patch.mock.calls[0]![1].body).not.toHaveProperty("photoUploadIds");
    // No request (« Ajouter un livre » alone): none sent.
    patch.mockClear();
    await prefillDraft(client, EMPTY_DRAFT, { book: { title: "Ville cruelle", author: "" }, copy: {} });
    expect(patch.mock.calls[0]![1].body).not.toHaveProperty("requestId");
    // A draft already typed in (the seller's own) is never overwritten.
    patch.mockClear();
    const typed = { ...EMPTY_DRAFT, revision: 3 };
    expect(await prefillDraft(client, typed, { book: { title: "Ville cruelle", author: "" }, copy: {} })).toBe(typed);
    expect(patch).not.toHaveBeenCalled();

    // The page reads each value only when the form takes it; the request only as a uuid.
    expect(putOnSalePrefill({ request: WANTED.id.toUpperCase(), title: " Ville cruelle ", author: "Eza Boto", price: "4500", condition: "GOOD" })).toEqual({
      requestId: WANTED.id,
      book: { title: "Ville cruelle", author: "Eza Boto" },
      copy: { price: "4500", condition: "GOOD" },
    });
    expect(putOnSalePrefill({ request: "1; drop", title: "Ville cruelle", price: "45,00", condition: "MINT" })).toEqual({ book: { title: "Ville cruelle", author: "" }, copy: {} });
    expect(putOnSalePrefill({ title: ["a", "b"], price: "1234567" })).toBeUndefined();
    expect(putOnSalePrefill({ title: "x".repeat(300) })?.book.title).toHaveLength(200);
  });

  it("add-book studio offers table of contents photo", async () => {
    // The studio's photo step (15-06), a new copy's draft: the slot is there.
    renderWithIntl(<TableOfContentsPhoto id="toc" room={5} onChange={vi.fn()} />);
    expect(screen.getByText("Table des matières (si possible)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajouter la table des matières" })).toBeEnabled();

    // The table of contents goes with the draft, apart from its photos, and comes back when the studio opens again.
    const toc = "44444444-4444-4444-8444-444444444444";
    expect(saveBodyOf({ photos: { ids: ["33333333-3333-4333-8333-333333333333"], mainUploadId: null }, tableOfContents: toc }, "fr")).toMatchObject({
      photoUploadIds: ["33333333-3333-4333-8333-333333333333"],
      tableOfContentsUploadId: toc,
    });
    expect(saveBodyOf({ tableOfContents: null }, "fr")).toEqual({ tableOfContentsUploadId: null });
    const saved = { ...EMPTY_DRAFT, tableOfContents: { id: toc, url: `https://res.cloudinary.com/x/image/upload/v1/${toc}.jpg` } };
    expect(valuesOfDraft(saved).tableOfContents).toBe(toc);
  });

  it("« Signaler » reports once; the request stays", async () => {
    const report = vi.fn(async () => ({ ok: true }) as const);
    renderWithIntl(<SellerRequests items={[WANTED]} report={report} />);
    fireEvent.click(screen.getByRole("button", { name: "Signaler" }));
    // Asked first: nothing sent until confirmed.
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Signaler « Ville cruelle » ?");
    expect(report).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole("button", { name: "Signaler" }));
    await waitFor(() => expect(report).toHaveBeenCalledWith(WANTED.id));
    await waitFor(() => expect(document.querySelector('[role="alertdialog"][data-state="open"]')).toBeNull());
    expect(await screen.findByRole("button", { name: "Signalée", hidden: true })).toBeDisabled();
    expect(screen.getByText("Ville cruelle")).toBeInTheDocument();
  });

  it("a request reported before stays « Signalée » after a reload", () => {
    renderWithIntl(<SellerRequests items={[{ ...WANTED, reportedByMe: true }]} report={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Signalée" })).toBeDisabled();
  });

  it("the navigation counts the new requests", () => {
    where.pathname = "/seller";
    const nav = (requests: number) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        <SellerTopNav requests={requests} />
        <SellerTabBar requests={requests} />
      </NextIntlClientProvider>
    );
    const { rerender } = render(nav(4));
    expect(screen.getByRole("link", { name: /Demandes.*4 nouvelles demandes/ })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Demandes.*4/ })).toHaveLength(2);

    // Opening « Demandes » is the visit: 0 there, and still 0 once left, the layout's count unchanged (soft navigation).
    where.pathname = "/seller/requests";
    rerender(nav(4));
    expect(screen.queryAllByRole("link", { name: /Demandes.*4/ })).toHaveLength(0);
    where.pathname = "/seller";
    rerender(nav(4));
    expect(screen.queryAllByRole("link", { name: /Demandes.*4/ })).toHaveLength(0);
    // A new count read by the layout shows again.
    rerender(nav(6));
    expect(screen.getAllByRole("link", { name: /Demandes.*6/ })).toHaveLength(2);
    where.pathname = "/seller/requests";
  });

  it("the reader sees the book the shops put on sale: each shop's condition, price and « Voir le livre »; gone or of before, said (11-09)", () => {
    const copy = (over: Partial<ListingCopy> = {}): ListingCopy => ({
      listingId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Eza Boto" } as ListingCopy["book"],
      store: null,
      condition: "GOOD",
      photoUrl: null,
      photoIsCover: false,
      priceXaf: 4500,
      inStock: true,
      withdrawn: false, language: "fr",
      ...over,
    });
    const request: MyRequest = {
      id: WANTED.id,
      title: "ville cruel",
      author: null,
      details: null,
      city: "YAOUNDE",
      status: "FOUND",
      acceptedCondition: "USED",
      school: false,
      supportCount: 0,
      found: null,
      photoUrl: null,
      createdAt: WANTED.createdAt,
      expiresAt: "2027-02-11T09:00:00.000Z",
      answers: [
        { shopName: "Page 237", priceXaf: 4500, answeredAt: WANTED.createdAt, condition: "GOOD", availability: null, byCopy: true, copy: copy() },
        { shopName: "Librairie du Lac", priceXaf: 4000, answeredAt: "2026-12-13T09:30:00.000Z", condition: "VERY_GOOD", availability: null, byCopy: true, copy: copy({ listingId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", inStock: false }) },
        { shopName: "Terre des livres", priceXaf: 3800, answeredAt: "2026-12-13T09:40:00.000Z", condition: null, availability: null, byCopy: false, copy: null },
        // A copy deleted since (review 11-09 P3): never « Prix proposé », it is gone.
        { shopName: "Kiosque Ngoa", priceXaf: 3000, answeredAt: "2026-12-13T09:50:00.000Z", condition: "GOOD", availability: null, byCopy: true, copy: null },
      ],
    };
    renderWithIntl(<MyRequests items={[request]} signInHref="/requests" now={new Date("2026-12-13T12:00:00.000Z")} />);
    const found = document.querySelector('[data-slot="found-book"]') as HTMLElement;
    // The book, its title and author as the catalogue knows them (never as typed).
    expect(within(found).getByText("Ville cruelle", { selector: "p" })).toBeInTheDocument();
    expect(within(found).getByText("Eza Boto", { selector: "p" })).toBeInTheDocument();
    const shops = within(found).getAllByRole("listitem").filter((item) => item.dataset.slot === "found-shop");
    expect(shops[0]).toHaveTextContent(/^Page 237 · Bon état · 4\s500\sFVoir le livre$/);
    expect(within(shops[0]!).getByRole("link", { name: "Voir le livre" })).toHaveAttribute("href", "/books/ville-cruelle?listing=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(shops[1]).toHaveTextContent("Plus disponible chez Librairie du Lac");
    expect(within(shops[1]!).queryByRole("link")).toBeNull();
    // An answer of before 11-09: its price stays readable.
    expect(shops[2]).toHaveTextContent(/^Terre des livres · Prix proposé · 3\s800\sF$/);
    expect(shops[3]).toHaveTextContent("Plus disponible chez Kiosque Ngoa");
    expect(screen.queryByText(/budget/i)).toBeNull();
  });

  it("the words of another group reach the browser with their page (browser check 11-05)", () => {
    // The seller's rows say the accepted condition; the reader's shop lines, the copy's condition.
    expect(CLIENT_NAMESPACES.sellerRequests).toEqual(expect.arrayContaining(["requests.form.conditions"]));
    expect(CLIENT_NAMESPACES.requests).toEqual(expect.arrayContaining(["book.conditions"]));
  });
});
