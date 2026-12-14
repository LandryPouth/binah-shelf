import type { BookCard as Card, BookPage, MyListing, SuggestResults } from "@binah/openapi-client";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";

/** Story 15-03: a book's titles in other languages, on the web. Titles are never machine-translated. */

const suggestListings = vi.fn<(q: string, signal: AbortSignal, client: unknown, lang?: string) => Promise<SuggestResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  suggestListings: (q: string, signal: AbortSignal, client: unknown, lang?: string) => suggestListings(q, signal, client, lang),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const { BookCard } = await import("@/components/catalog/book-card");
const { useLiveSearchSource } = await import("@/components/search/use-live-search");
const { OtherTitleField } = await import("@/components/seller/other-title-field");
const { bookJsonLd } = await import("@/lib/seo");
const { checkOtherTitle, otherTitleBody, sameOtherTitle, EMPTY_OTHER_TITLE } = await import("@/lib/other-title");
const { createListing, readRefusal } = await import("@/lib/seller-listings");
const { saveListing } = await import("@/lib/my-books");

function withIntl(ui: ReactNode, locale: "fr" | "en" = "fr") {
  return (
    <NextIntlClientProvider locale={locale} messages={locale === "fr" ? french : english}>
      {ui}
    </NextIntlClientProvider>
  );
}

const card = (over: Partial<Card> = {}): Card => ({
  slug: "le-petit-prince",
  title: "Le Petit Prince",
  author: "Antoine de Saint-Exupéry",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: 3000,
  matchedAlias: null,
  ...over,
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("the search card says which title matched (criteria 1, 4)", () => {
  it("found by another title: the book's own title, then « Paru en anglais sous le titre … »", () => {
    render(withIntl(<BookCard book={card({ matchedAlias: { title: "The Little Prince", language: "en" } })} />));
    // The cover draws the title too: the link reads the book's own title first.
    expect(screen.getByRole("link").textContent).toMatch(/^Le Petit Prince/);
    expect(document.querySelector("[data-slot=published-as]")).toHaveTextContent("Paru en anglais sous le titre The Little Prince");
    expect(screen.getByText("The Little Prince").tagName).toBe("I");
  });

  it("on /en, in English; found by its own title, no line", () => {
    render(withIntl(<BookCard book={card({ title: "Une vie de boy", matchedAlias: { title: "Houseboy", language: "en" } })} />, "en"));
    expect(document.querySelector("[data-slot=published-as]")).toHaveTextContent("Published in English as Houseboy");
    render(withIntl(<BookCard book={card({ slug: "houseboy", title: "Houseboy" })} />, "en"));
    expect(document.querySelectorAll("[data-slot=published-as]")).toHaveLength(1);
  });
});

describe("the live search row (criterion 8)", () => {
  beforeEach(() => suggestListings.mockReset());

  it("asks in the page's language and shows « *The Little Prince* (anglais) » under the book's title", async () => {
    suggestListings.mockResolvedValue({ query: "little pri", total: 1, items: [card({ matchedAlias: { title: "The Little Prince", language: "en" } })], authors: [] });
    const { result } = renderHook(() => useLiveSearchSource(), { wrapper: ({ children }) => withIntl(children) });
    const answer = await result.current.fetch("little pri", new AbortController().signal);
    expect(suggestListings).toHaveBeenCalledWith("little pri", expect.anything(), expect.anything(), "fr");
    render(withIntl(<>{answer.books[0]!.matched}</>));
    expect(document.querySelector("[data-slot=matched-alias]")).toHaveTextContent("The Little Prince (anglais)");
  });
});

describe("the book's JSON-LD (criterion 9)", () => {
  const page = (otherTitles: BookPage["otherTitles"]) =>
    ({ slug: "une-vie-de-boy", title: "Une vie de boy", author: "Ferdinand Oyono", isbn: null, offers: [], otherTitles }) as unknown as BookPage;

  it("names the trusted titles (`alternateName`) and the linked book on sale (`workTranslation`)", () => {
    const data = bookJsonLd(
      page([
        { id: "a", title: "Houseboy", language: "en", linkedSlug: "houseboy", fullWeight: true },
        { id: "b", title: "Boy du Roi", language: "en", linkedSlug: null, fullWeight: false },
      ]),
      "https://binah.cm/fr/books/une-vie-de-boy",
      (slug) => `https://binah.cm/fr/books/${slug}`,
    );
    expect(data).toMatchObject({
      alternateName: ["Houseboy"],
      workTranslation: [{ "@type": "Book", name: "Houseboy", inLanguage: "en", url: "https://binah.cm/fr/books/houseboy" }],
    });
  });

  it("a page link the search does not trust fully names no translation (review round 4)", () => {
    const data = bookJsonLd(
      page([{ id: "c", title: "Linked own sheet", language: "en", linkedSlug: "own-sheet", fullWeight: false }]),
      "https://binah.cm/fr/books/une-vie-de-boy",
      (slug) => `https://binah.cm/fr/books/${slug}`,
    );
    expect(data).not.toHaveProperty("workTranslation");
    expect(data).not.toHaveProperty("alternateName");
  });

  it("no other title: neither key", () => {
    const data = bookJsonLd(page([]), "https://binah.cm/fr/books/une-vie-de-boy");
    expect(data).not.toHaveProperty("alternateName");
    expect(data).not.toHaveProperty("workTranslation");
  });
});

describe("the form's other title (criteria 1, 2)", () => {
  it("the other of fr and en, said before sending: too long, the book's own title, no language", () => {
    expect(otherTitleBody({ title: "  The Little  Prince ", language: null }, "fr")).toEqual({ title: "The Little Prince", language: "en" });
    expect(otherTitleBody({ title: "  ", language: null }, "fr")).toBeNull();
    expect(checkOtherTitle({ title: "x".repeat(201), language: null }, "fr", "Le Petit Prince")).toBe("long");
    expect(checkOtherTitle({ title: "le petit PRINCE", language: null }, "fr", "Le Petit Prince")).toBe("sameAsTitle");
    expect(checkOtherTitle({ title: "Der kleine Prinz", language: null }, "de", "Le Petit Prince")).toBe("languageMissing");
    expect(checkOtherTitle({ title: "Der kleine Prinz", language: "en" }, "de", "Le Petit Prince")).toBeUndefined();
    expect(sameOtherTitle({ title: "Houseboy", language: null }, { title: "Houseboy", language: "en" }, "fr")).toBe(true);
    expect(sameOtherTitle(EMPTY_OTHER_TITLE, null, "fr")).toBe(true);
    expect(sameOtherTitle(EMPTY_OTHER_TITLE, { title: "Houseboy", language: "en" }, "fr")).toBe(false);
  });

  it("the API's refusals are said under the field: the book's own title, a contact detail (14-02)", () => {
    expect(readRefusal({ code: "ALIAS_SAME_AS_TITLE" })).toMatchObject({ otherTitle: "sameAsTitle" });
    expect(readRefusal({ code: "VALIDATION_FAILED", details: [{ field: "otherTitle.title", rules: ["TEXT_CONTAINS_PHONE"] }] })).toMatchObject({ otherTitle: "contact:phone" });
    expect(readRefusal({ code: "ALIAS_SAME_LANGUAGE" })).toMatchObject({ otherTitle: "sameLanguage" });
  });

  it("the 14-02 refusal reads as its sentence in the seller's language under the field (criterion 1)", () => {
    const shown = (locale: "fr" | "en", error: "contact:phone" | "contact:link" | "sameLanguage") => {
      const { unmount } = render(
        withIntl(<OtherTitleField id="r" values={{ title: "x", language: null }} bookLanguage="fr" editionId={null} error={error} attempt={1} onChange={() => undefined} />, locale),
      );
      const text = document.body.textContent;
      unmount();
      return text;
    };
    expect(shown("fr", "contact:phone")).toContain("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.");
    expect(shown("en", "contact:phone")).toContain("Remove the phone number: readers order on Binah.");
    expect(shown("fr", "contact:link")).toContain("Retirez le lien : les lecteurs commandent sur Binah.");
    expect(shown("fr", "sameLanguage")).toContain("Ce titre doit être dans une autre langue que le livre.");
  });

  it("« Mes livres », a withdrawn copy: the field says the withdrawal took its other title (review P3-7)", () => {
    render(withIntl(<OtherTitleField id="w" values={EMPTY_OTHER_TITLE} bookLanguage="fr" editionId={null} error={undefined} attempt={0} note={french.listingForm.otherTitle.afterWithdrawal} onChange={() => undefined} />));
    expect(screen.getByText(/Le retrait a ôté l’autre titre de ce livre/)).toBeInTheDocument();
  });

  it("sent with the copy; « Mes livres » sends null to take it away", async () => {
    const send = vi.fn<typeof fetch>(async () => json({ id: "l1", status: "PUBLISHED", book: { slug: "s", title: "t" } }, 201));
    await createListing(
      { values: { title: "Le Petit Prince", author: "Saint-Exupéry", publisher: "", year: "", isbn: "", language: "fr", rayon: null, pages: "" }, fromEditionId: null },
      { condition: "GOOD", description: "", price: "2500", quantity: 1, sellerRef: "" },
      false,
      send,
      [],
      null,
      false,
      { title: "The Little Prince", language: "en" },
    );
    expect(JSON.parse(String(send.mock.calls[0]![1]!.body))).toMatchObject({ otherTitle: { title: "The Little Prince", language: "en" } });

    const edit = vi.fn<typeof fetch>(async () => json({}, 200));
    const copy = { id: "l1", edition: { id: "e1" }, description: null } as unknown as Pick<MyListing, "id" | "edition">;
    await saveListing(copy, null, { condition: "GOOD", description: "", price: "2500", quantity: 1, sellerRef: "" }, ["p1"], edit, null, false, null);
    expect(JSON.parse(String(edit.mock.calls[0]![1]!.body))).toHaveProperty("otherTitle", null);
    const keep = vi.fn<typeof fetch>(async () => json({}, 200));
    await saveListing(copy, null, { condition: "GOOD", description: "", price: "2500", quantity: 1, sellerRef: "" }, ["p1"], keep);
    expect(JSON.parse(String(keep.mock.calls[0]![1]!.body))).not.toHaveProperty("otherTitle");
  });

  function Field({ bookLanguage, editionId }: { bookLanguage: string | null; editionId: string | null }) {
    const [values, setValues] = useState(EMPTY_OTHER_TITLE);
    return <OtherTitleField id="o" values={values} bookLanguage={bookLanguage} editionId={editionId} error={undefined} attempt={0} onChange={setValues} />;
  }

  it("a French book: « … en anglais … », the system's suggestions, one tap fills the field", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      json({ items: [{ title: "Houseboy", language: "en", kind: "ALIAS" }, { title: "The Old Man and the Medal", language: "en", kind: "CATALOGUE" }] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(withIntl(<Field bookLanguage="fr" editionId="e-1" />));
    const input = screen.getByLabelText("Ce livre existe aussi en anglais sous le titre…");
    await waitFor(() => expect(screen.getByText("Suggestions")).toBeInTheDocument());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/seller/editions/e-1/title-suggestions?language=en");
    await userEvent.setup().click(screen.getByRole("button", { name: "Houseboy" }));
    expect(input).toHaveValue("Houseboy");
    vi.unstubAllGlobals();
  });

  it("a book Binah does not know yet: no suggestion asked; a book in neither fr nor en: the language is chosen", () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
    render(withIntl(<Field bookLanguage={null} editionId={null} />));
    expect(screen.getByLabelText("Ce livre existe aussi sous le titre…")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Langue de ce titre" })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
