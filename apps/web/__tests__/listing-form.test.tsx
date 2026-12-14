import { act, screen } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "next-intl";
import messages from "../messages/fr.json";
import { CopyFields } from "@/components/seller/copy-fields";
import { bookBody, bookOf, checkBook, EMPTY_BOOK } from "@/lib/book-fields";
import { checkCopy, clampQuantity, EMPTY_COPY, payout, readPrice, readRefusal } from "@/lib/seller-listings";
import { renderWithIntl } from "./intl";
import { answered, loader, wrapped } from "./top-loader-mock";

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
// Section 03 is story 04-03's (listing-photos.test.tsx): here a ready photo is one tap.
vi.mock("@/components/seller/listing-photos", () => ({
  ListingPhotos: ({ onChange }: { onChange: (state: { ids: string[]; busy: boolean; failed: boolean; main: string | null }) => void }) => (
    <button type="button" onClick={() => onChange({ ids: ["33333333-3333-4333-8333-333333333333"], busy: false, failed: false, main: null })}>
      Photo prête
    </button>
  ),
}));

const VILLE = {
  id: "11111111-1111-4111-8111-111111111111",
  workId: "44444444-4444-4444-8444-444444444444",
  title: "Ville cruelle",
  author: "Eza Boto",
  publisher: "Présence Africaine",
  format: "POCHE",
  publishedYear: 1954,
  isbn: "9782708701236",
  language: "fr",
  rayon: "ROMANS",
  pages: 220,
  status: "APPROVED",
} as const;
const LISTING = { id: "22222222-2222-4222-8222-222222222222", status: "PUBLISHED", condition: "GOOD", priceXaf: 2500, quantity: 1, description: null, sellerRef: null, publishedAt: "2026-12-02T10:00:00.000Z", createdAt: "2026-12-02T10:00:00.000Z", book: { slug: "ville-cruelle", title: "Ville cruelle" } };
/** Twelve books Binah knows: the list shows ten. */
const KNOWN = [VILLE, ...Array.from({ length: 11 }, (_, i) => ({ ...VILLE, id: `11111111-1111-4111-8111-1111111111${String(i).padStart(2, "0")}`, publishedYear: 1960 + i }))];

let sent: Array<{ url: string; body?: unknown }> = [];
function api(listing: Record<string, unknown> | ((body: unknown) => Response) = LISTING) {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    sent.push({ url, body });
    if (url.startsWith("/api/v1/seller/editions?")) return Response.json({ items: KNOWN });
    if (url.startsWith("/api/v1/seller/editions/")) return Response.json({ range: null });
    if (url === "/api/v1/seller/listings") return answered(typeof listing === "function" ? listing(body) : Response.json(listing, { status: 201 }));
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


describe("the quantity stepper (story 05-01)", () => {
  // The bounds are proven on the stepper's own component with real state, started next to
  // each bound: 1020 clicks on the whole form proved the same thing but took 29 s under load.
  it("the quantity stays within 1–999 (ceiling 999, story 05-01)", () => {
    api();
    function Stepper({ start }: { start: number }) {
      const [values, setValues] = useState({ ...EMPTY_COPY, quantity: start });
      return <CopyFields id="q" values={values} errors={{}} attempt={0} onChange={(patch) => setValues((v) => ({ ...v, ...patch }))} />;
    }
    const top = renderWithIntl(<Stepper start={998} />);
    const more = screen.getByRole("button", { name: "Un de plus" });
    expect(more).toBeEnabled();
    act(() => more.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("999");
    expect(more).toBeDisabled();
    act(() => more.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("999");
    top.unmount();

    renderWithIntl(<Stepper start={2} />);
    const less = screen.getByRole("button", { name: "Un de moins" });
    act(() => less.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("1");
    expect(less).toBeDisabled();
    act(() => less.click());
    expect(screen.getByRole("group", { name: "Quantité" })).toHaveTextContent("1");

    expect([clampQuantity(0), clampQuantity(1), clampQuantity(999), clampQuantity(1000), clampQuantity(1020), clampQuantity(998.6)]).toEqual([1, 1, 999, 999, 999, 999]);
  });
});

describe("the rules the form checks before the API", () => {
  it("reads prices as whole francs", () => {
    expect(readPrice("2 500")).toBe(2500);
    expect(readPrice("2 500 F")).toBe(2500);
    expect(readPrice("2500,5")).toBeNull();
    expect(readPrice("2 500.5")).toBeNull();
    expect(readPrice("")).toBeNull();
  });

  it("computes the preview from the shared rate, rounded as the commission is", () => {
    expect(payout(2500)).toEqual({ priceXaf: 2500, commissionXaf: 250, receivedXaf: 2250, ratePercent: 10 });
    expect(payout(105)).toEqual({ priceXaf: 105, commissionXaf: 11, receivedXaf: 94, ratePercent: 10 });
    expect(payout(null)).toBeNull();
  });

  it("holds the API's bounds for the copy: the description optional whatever the condition", () => {
    const good = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    expect(checkCopy(good)).toEqual({});
    expect(checkCopy({ ...good, price: "99" })).toEqual({ price: "priceLow" });
    expect(checkCopy({ ...good, price: "500 001" })).toEqual({ price: "priceHigh" });
    expect(checkCopy({ ...good, price: "100" })).toEqual({});
    expect(checkCopy({ ...good, price: "500 000" })).toEqual({});
    expect(checkCopy({ ...good, description: "📚".repeat(500) })).toEqual({});
    expect(checkCopy({ ...good, description: "📚".repeat(501) })).toEqual({ description: "descriptionLong" });
    expect(checkCopy({ ...good, description: "a​b" })).toEqual({ description: "descriptionHidden" });
    expect(checkCopy({ ...good, sellerRef: "R".repeat(41) })).toEqual({ sellerRef: "refLong" });
    expect(checkCopy({ ...good, condition: "ACCEPTABLE", description: "  " })).toEqual({});
  });

  it("holds the API's bounds for the book", () => {
    const book = { ...EMPTY_BOOK, title: "Ville cruelle", author: "Eza Boto" };
    expect(checkBook(book)).toEqual({});
    expect(checkBook(EMPTY_BOOK)).toEqual({ title: "titleMissing", author: "authorMissing" });
    expect(checkBook({ ...book, title: "📚".repeat(201) })).toEqual({ title: "titleLong" });
    expect(checkBook({ ...book, author: "a​b" })).toEqual({ author: "textHidden" });
    expect(checkBook({ ...book, isbn: "978-2-7087-0123-6" })).toEqual({});
    expect(checkBook({ ...book, isbn: "9782708701237" })).toEqual({ isbn: "isbnInvalid" });
    expect(checkBook({ ...book, year: "1449" })).toEqual({ year: "yearInvalid" });
    expect(checkBook({ ...book, pages: "0" })).toEqual({ pages: "pagesInvalid" });
    // Only what is filled goes; a suggestion's fields as it had them.
    expect(bookBody({ ...book, publisher: "  " })).toEqual({ title: "Ville cruelle", author: "Eza Boto" });
    expect(bookBody(bookOf(VILLE))).toEqual({ title: "Ville cruelle", author: "Eza Boto", publisher: "Présence Africaine", publishedYear: 1954, isbn: "9782708701236", language: "fr", rayon: "ROMANS", pages: 220 });
  });

  it("maps the API's refusals (the studio's publish reads them the same way)", () => {
    expect(readRefusal({ code: "PHOTO_REQUIRED" })).toEqual({ fields: { photos: "photoMissing" }, book: {} });
    expect(readRefusal({ code: "PHOTO_NOT_AVAILABLE" })).toEqual({ fields: { photos: "photoGone" }, book: {} });
    expect(readRefusal({ code: "ISBN_INVALID" })).toEqual({ fields: {}, book: { isbn: "isbnInvalid" } });
    expect(readRefusal({ code: "ISBN_OTHER_BOOK", details: { edition: VILLE } })).toEqual({ fields: {}, book: {}, isbnOther: VILLE });
    // A book the shop may not see: said on the ISBN, unnamed (review round 2, P3-A).
    expect(readRefusal({ code: "ISBN_OTHER_BOOK" })).toEqual({ fields: {}, book: { isbn: "isbnTaken" } });
    expect(readRefusal({ code: "VALIDATION_FAILED", details: [{ field: "priceXaf" }, { field: "book.author" }, { field: "book.pages" }] })).toMatchObject({
      fields: { price: "priceInvalid" },
      book: { author: "authorMissing", pages: "pagesInvalid" },
    });
    expect(readRefusal({ code: "INTERNAL" })).toBeNull();
  });
});


describe("the copy fields keep their 13px titles (story 01-06 review P2-1)", () => {
  it("the description label and the read-only quantity title stay 13px, the label medium", () => {
    api();
    const props = { id: "c", values: EMPTY_COPY, errors: {}, attempt: 0, onChange: vi.fn() };
    const { unmount } = renderWithIntl(<CopyFields {...props} quantityLocked />);
    const description = screen.getByText("Votre description (facultatif)", { selector: "label" });
    expect(description).toHaveClass("text-[13px]");
    expect(description.className).not.toMatch(/font-normal|data-\[variant=label\]/);
    const quantity = screen.getByText("Quantité en stock", { selector: "p" });
    expect(quantity).toHaveClass("text-[13px]");
    expect(quantity.className).not.toMatch(/data-\[variant=label\]/);
    unmount();
  });
});
