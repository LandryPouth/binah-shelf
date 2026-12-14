import type { ListingDraft, MyRequest, SellerRequest } from "@binah/openapi-client";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
// The book choices of an unlinked request come from the shared live search: none here.
vi.mock("@/lib/search", () => ({ suggestListings: vi.fn(async () => ({ items: [] })) }));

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
  budgetXaf: 5000,
  acceptedCondition: "USED",
  school: true,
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
  it("tabs and inline answer: the accepted conditions only, the suggested price, sent to the readers", async () => {
    renderWithIntl(<SellerRequestTabs tab="popular" counts={{ popular: 5, mineShelves: 2, school: 1, answered: 0 }} />);
    expect(screen.getByRole("tab", { name: "Les plus demandés" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Dans mes rayons · 2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Mes réponses · 0" })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Dans mes rayons · 2" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/seller/requests?tab=mine-shelves", { scroll: false }));

    const send = vi.fn(async () => ({ ok: true }) as const);
    renderWithIntl(<SellerRequests items={[WANTED]} send={send} report={vi.fn()} />);
    // The green dot: a book the shop has had on its shelves.
    expect(screen.getByText("Vous l’avez déjà eu en rayon")).toHaveClass("sr-only");
    expect(screen.getByText(/^Budget · 5\s000\sF$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Je l’ai" }));
    // « Occasion acceptée »: never « Neuf ».
    expect(screen.queryByRole("radio", { name: "Neuf" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Très bon état" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Votre prix")).toHaveValue("4500");
    // « Disponible » in the board's words (review round 1).
    expect(screen.getByLabelText("Disponible")).toHaveTextContent("En rayon, tout de suite");
    fireEvent.click(screen.getByRole("radio", { name: "Bon état" }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer aux 3 lecteurs" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(WANTED.id, { priceXaf: 4500, condition: "GOOD", availability: "IN_SHOP" }));
    expect(await screen.findByText(/^Vous avez répondu · 4\s500\sF$/)).toBeInTheDocument();
  });

  it("put on sale prefills the studio's new draft", async () => {
    // After the answer, « Mettre en vente » opens « Ajouter un livre » with the book, the price and the condition.
    renderWithIntl(
      <SellerRequests items={[{ ...WANTED, answeredByMe: true, myPriceXaf: 4500, myAnswer: { priceXaf: 4500, condition: "GOOD", availability: "IN_SHOP", answeredAt: WANTED.createdAt } }]} send={vi.fn()} report={vi.fn()} />,
    );
    const link = screen.getByRole("link", { name: "Mettre en vente" });
    const href = new URL(link.getAttribute("href")!, "http://x");
    expect(href.pathname).toMatch(/\/seller\/books\/new$/);
    expect(Object.fromEntries(href.searchParams)).toEqual({ title: "Ville cruelle", author: "Eza Boto", price: "4500", condition: "GOOD" });
    // A request linked to a book: the book's own title and author.
    expect(putOnSaleHref({ title: "ville cruel", author: null, book: { title: "Ville cruelle", author: "Eza Boto" } }, { priceXaf: 4500, condition: null })).toBe(
      "/seller/books/new?title=Ville+cruelle&price=4500&author=Eza+Boto",
    );

    // « Mettre en vente » opens the studio (15-06) on a new draft saved with the book, the price and the condition.
    const patch = vi.fn(async (_path: string, init: { params: { path: { id: string } }; body: Record<string, unknown> }) => ({
      data: { ...EMPTY_DRAFT, id: init.params.path.id, revision: 2, book: init.body.book as object, copy: init.body.copy as object },
    }));
    const client = { PATCH: patch } as unknown as Parameters<typeof prefillDraft>[0];
    const filled = await prefillDraft(client, EMPTY_DRAFT, { book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { price: "4500", condition: "GOOD" } });
    expect(patch).toHaveBeenCalledWith("/v1/seller/drafts/{id}", expect.objectContaining({
      params: { path: { id: EMPTY_DRAFT.id } },
      body: { revision: 1, book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 4500 } },
    }));
    expect(filled.revision).toBe(2);
    // The photo is still required to publish (rule P4): the photos are left to the seller.
    expect(patch.mock.calls[0]![1].body).not.toHaveProperty("photoUploadIds");
    // A draft already typed in (the seller's own) is never overwritten.
    patch.mockClear();
    const typed = { ...EMPTY_DRAFT, revision: 3 };
    expect(await prefillDraft(client, typed, { book: { title: "Ville cruelle", author: "" }, copy: {} })).toBe(typed);
    expect(patch).not.toHaveBeenCalled();

    // The page reads each value only when the form takes it.
    expect(putOnSalePrefill({ title: " Ville cruelle ", author: "Eza Boto", price: "4500", condition: "GOOD" })).toEqual({
      book: { title: "Ville cruelle", author: "Eza Boto" },
      copy: { price: "4500", condition: "GOOD" },
    });
    expect(putOnSalePrefill({ title: "Ville cruelle", price: "45,00", condition: "MINT" })).toEqual({ book: { title: "Ville cruelle", author: "" }, copy: {} });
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
    renderWithIntl(<SellerRequests items={[WANTED]} send={vi.fn()} report={report} />);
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
    renderWithIntl(<SellerRequests items={[{ ...WANTED, reportedByMe: true }]} send={vi.fn()} report={vi.fn()} />);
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

  it("the reader sees the shop, the condition, the price, when, and over the budget", () => {
    const request: MyRequest = {
      id: WANTED.id,
      title: "Ville cruelle",
      author: null,
      details: null,
      city: "YAOUNDE",
      status: "OPEN",
      acceptedCondition: "USED",
      budgetXaf: 4000,
      school: false,
      supportCount: 0,
      found: null,
      photoUrl: null,
      createdAt: WANTED.createdAt,
      expiresAt: "2027-02-11T09:00:00.000Z",
      answers: [{ shopName: "Page 237", priceXaf: 4500, answeredAt: WANTED.createdAt, condition: "GOOD", availability: "ORDER_7_DAYS", overBudget: true }],
    };
    renderWithIntl(<MyRequests items={[request]} signInHref="/requests" now={new Date("2026-12-13T12:00:00.000Z")} />);
    expect(screen.getByText(/^Page 237 · Bon état · 4\s500\sF · Sur commande, sous 7 jours/)).toBeInTheDocument();
    expect(screen.getByText(/Au-dessus de votre budget/)).toBeInTheDocument();
  });

  it("the words of another group reach the browser with their page (browser check 11-05)", () => {
    // The seller's rows say the accepted condition and their chips; the reader's answer line, the availability.
    expect(CLIENT_NAMESPACES.sellerRequests).toEqual(expect.arrayContaining(["requests.form.conditions", "book.conditions"]));
    expect(CLIENT_NAMESPACES.requests).toEqual(expect.arrayContaining(["book.conditions", "sellerRequests.availabilities"]));
  });
});
