import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { ListingForm } from "@/components/seller/listing-form";
import { checkCopy, createListing, EMPTY_COPY, payout, readPrice } from "@/lib/seller-listings";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "listingForm" }),
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));

/** A whitespace-tolerant match: amounts use narrow no-break spaces (`2 250 F`). */
const loose = (text: string) => new RegExp(text.replace(/ /g, "\\s"));

const VILLE = { id: "11111111-1111-4111-8111-111111111111", title: "Ville cruelle", author: "Eza Boto", publisher: "Présence Africaine", format: "POCHE", publishedYear: 1971, isbn: null } as const;
const LISTING = { id: "22222222-2222-4222-8222-222222222222", status: "PUBLISHED", condition: "GOOD", priceXaf: 2500, quantity: 1, description: null, sellerRef: null, publishedAt: "2026-12-02T10:00:00.000Z", createdAt: "2026-12-02T10:00:00.000Z", book: { slug: "ville-cruelle", title: "Ville cruelle" } };

let sent: Array<{ url: string; body?: unknown }> = [];
function api(listing: Record<string, unknown> = LISTING) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    sent.push({ url, body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (url.startsWith("/api/v1/seller/editions")) return Response.json({ items: [VILLE] });
    if (url === "/api/v1/seller/listings") return Response.json(listing, { status: 201 });
    return new Response(null, { status: 404 });
  });
}

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => vi.restoreAllMocks());

async function fill(user: ReturnType<typeof userEvent.setup>, price = "2 500") {
  await user.type(screen.getByLabelText("Titre, auteur ou ISBN"), "ville cruelle");
  await user.click(await screen.findByRole("button", { name: /Ville cruelle/ }));
  await user.click(screen.getByRole("radio", { name: "Bon état" }));
  await user.type(screen.getByLabelText(/^Prix/), price);
}

describe("« Ajouter un livre » (story 04-02)", () => {
  it("preview at 10 % and Remise à venir", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    expect(screen.getByRole("heading", { level: 1, name: "Ajouter un livre" })).toBeInTheDocument();
    // The crumb « Mes livres · nouveau livre », its first word leading back to the list (story 04-06).
    expect(screen.getByRole("link", { name: "Mes livres" })).toHaveAttribute("href", "/seller/books");
    expect(screen.getByRole("link", { name: "Mes livres" }).parentElement).toHaveTextContent("Mes livres · nouveau livre");
    // Before anything: a drawn preview, never an empty block.
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(preview).toHaveTextContent("Votre livre");
    expect(preview).toHaveTextContent("Prix à fixer");

    await fill(user);
    expect(sent[0]!.url).toBe("/api/v1/seller/editions?q=ville%20cruelle");
    expect(screen.getByText("Sélectionné")).toBeInTheDocument();
    expect(screen.getByText(/Présence Africaine · poche · 1971/)).toBeInTheDocument();
    expect(preview).toHaveTextContent("Ville cruelle");
    expect(preview).toHaveTextContent("Page 237");
    expect(within(preview).getByText(loose("2 500 F"))).toBeInTheDocument();
    expect(preview).toHaveTextContent(loose("Vous recevrez2 250 F"));
    expect(preview).toHaveTextContent(loose("Commission · 10 %250 F"));
    expect(preview).not.toHaveTextContent(/5 %|pilote/);

    // Sections 01 to 04 (photos: story 04-03, listing-photos.test.tsx); no scan (Phase 2). « Pas dans le catalogue ? » is story 04-04's (edition-proposal.test.tsx).
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "01Quel livre ?",
      "02Votre exemplaire",
      "03Photos de l'exemplaire",
      "04Remiseà venir",
      "Ce que verront les lecteurs",
    ]);
    expect(document.body).not.toHaveTextContent(/Scanner|code-barres/);
  });

  it("publishes, then a toast leads to the copy's page and the form starts again", async () => {
    api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await fill(user);
    // A new copy publishes without photo (story 04-03; a used one with its photos: listing-photos.test.tsx).
    await user.click(screen.getByRole("radio", { name: "Neuf" }));
    await user.click(screen.getByRole("button", { name: "Un de plus" }));
    await user.type(screen.getByLabelText("Votre référence (facultatif)"), "  RAYON-B3 ");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(sent.at(-1)).toEqual({
      url: "/api/v1/seller/listings",
      body: { editionId: VILLE.id, condition: "NEW", priceXaf: 2500, quantity: 2, sellerRef: "RAYON-B3", publish: true },
    });
    const [message, options] = toastSuccess.mock.calls[0] as [string, { action: { label: string; onClick: () => void } }];
    expect(message).toBe("« Ville cruelle » est en vente sur votre vitrine.");
    expect(options.action.label).toBe("Voir sa page");
    options.action.onClick();
    expect(push).toHaveBeenCalledWith(`/books/ville-cruelle?listing=${LISTING.id}`);
    expect(screen.getByLabelText("Titre, auteur ou ISBN")).toHaveValue("");
  });

  it("keeps a draft with « Garder en brouillon »", async () => {
    api({ ...LISTING, status: "DRAFT", publishedAt: null });
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await fill(user);
    await user.click(screen.getByRole("button", { name: "Garder en brouillon" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("« Ville cruelle » est gardé en brouillon. Les lecteurs ne le voient pas."));
    expect((sent.at(-1)!.body as { publish: boolean }).publish).toBe(false);
  });

  it("says the ACCEPTABLE rule before sending, and sends nothing until it is met", async () => {
    const fetchMock = api();
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await fill(user);
    await user.click(screen.getByRole("radio", { name: "Acceptable" }));
    // Said as soon as the condition is chosen, before any send.
    expect(screen.getByLabelText("Défauts à signaler (obligatoire)")).toHaveAttribute("aria-required", "true");
    expect(screen.getByText(/Pour un exemplaire « Acceptable », décrivez/)).toBeInTheDocument();
    const calls = fetchMock.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    // Said at its field (the cover photo's rule, story 04-03, is said at the photos).
    expect(await screen.findByText("Décrivez les défauts d'un exemplaire « Acceptable ».")).toHaveAttribute("role", "alert");
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  it("refuses a missing book, condition or price, and the price out of bounds", async () => {
    const fetchMock = api();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    fireEvent.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((a) => a.textContent)).toEqual(["Choisissez le livre dans le catalogue.", "Choisissez l'état de l'exemplaire.", "Indiquez le prix."]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the search inside the API's bound, and says a refused question at the field, with no retry", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ error: { code: "INVALID_QUERY" } }, { status: 400 }),
    );
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    const field = screen.getByLabelText("Titre, auteur ou ISBN");
    expect(field).toHaveAttribute("maxLength", "100");
    await user.type(field, "ville cruelle");
    expect(await screen.findByText("Tapez un titre, un auteur ou un ISBN, en 100 caractères au plus.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("the quantity stays within 1–99", async () => {
    api();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    const less = screen.getByRole("button", { name: "Un de moins" });
    expect(less).toBeDisabled();
    const more = screen.getByRole("button", { name: "Un de plus" });
    for (let i = 0; i < 120; i++) act(() => more.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("99");
    expect(more).toBeDisabled();
  });
});

describe("the rules the form checks before the API", () => {
  it("reads prices as whole francs", () => {
    expect(readPrice("2 500")).toBe(2500);
    expect(readPrice("2 500 F")).toBe(2500);
    expect(readPrice("2500,5")).toBeNull();
    expect(readPrice("2 500.5")).toBeNull();
    expect(readPrice("")).toBeNull();
  });

  it("computes the preview from the shared rate, rounded as the commission is", () => {
    expect(payout(2500)).toEqual({ priceXaf: 2500, commissionXaf: 250, receivedXaf: 2250, ratePercent: 10 });
    expect(payout(105)).toEqual({ priceXaf: 105, commissionXaf: 11, receivedXaf: 94, ratePercent: 10 });
    expect(payout(null)).toBeNull();
  });

  it("holds the API's bounds", () => {
    const good = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    expect(checkCopy("e", good)).toEqual({});
    expect(checkCopy("e", { ...good, price: "99" })).toEqual({ price: "priceLow" });
    expect(checkCopy("e", { ...good, price: "500 001" })).toEqual({ price: "priceHigh" });
    expect(checkCopy("e", { ...good, price: "100" })).toEqual({});
    expect(checkCopy("e", { ...good, price: "500 000" })).toEqual({});
    expect(checkCopy("e", { ...good, description: "📚".repeat(500) })).toEqual({});
    expect(checkCopy("e", { ...good, description: "📚".repeat(501) })).toEqual({ description: "defectsLong" });
    expect(checkCopy("e", { ...good, description: "a​b" })).toEqual({ description: "defectsHidden" });
    expect(checkCopy("e", { ...good, sellerRef: "R".repeat(41) })).toEqual({ sellerRef: "refLong" });
    expect(checkCopy("e", { ...good, condition: "ACCEPTABLE", description: "  " })).toEqual({ description: "defectsMissing" });
    expect(checkCopy(null, good)).toEqual({ edition: "editionMissing" });
  });

  it("maps the API's refusals", async () => {
    const good = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    const answer = (status: number, body: unknown) => (async () => Response.json(body, { status })) as typeof fetch;
    expect(await createListing("e", good, true, answer(403, { error: { code: "SHOP_NOT_APPROVED" } }))).toEqual({ ok: false, fields: {}, form: "notApproved" });
    expect(await createListing("e", good, true, answer(404, { error: { code: "EDITION_NOT_FOUND" } }))).toEqual({ ok: false, fields: { edition: "editionMissing" }, form: "editionGone" });
    // The shop's pending reference refused or merged away by the desk meanwhile (story 04-05, review P2-3): choose the book again.
    expect(await createListing("e", good, true, answer(409, { error: { code: "REFERENCE_DECIDED" } }))).toEqual({ ok: false, fields: { edition: "editionMissing" }, form: "editionGone" });
    expect(await createListing("e", good, true, answer(400, { error: { code: "VALIDATION_FAILED", details: [{ field: "priceXaf" }] } }))).toEqual({ ok: false, fields: { price: "priceInvalid" } });
    expect(await createListing("e", good, true, answer(500, {}))).toEqual({ ok: false, fields: {}, form: "failed" });
  });
});
