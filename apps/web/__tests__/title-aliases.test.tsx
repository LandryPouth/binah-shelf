import type { BookCard as Card, BookPage, SuggestResults } from "@binah/openapi-client";
import { cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";

/** Story 15-03: a book's titles in other languages, on the web. Titles are never machine-translated. */

const suggestListings = vi.fn<(q: string, signal: AbortSignal, client: unknown, lang?: string) => Promise<SuggestResults>>();
vi.mock("@/lib/search", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/search")>()),
  suggestListings: (q: string, signal: AbortSignal, client: unknown, lang?: string) => suggestListings(q, signal, client, lang),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { BookCard } = await import("@/components/catalog/book-card");
const { BookTitles } = await import("@/components/catalog/book-titles");
const { useLiveSearchSource } = await import("@/components/search/use-live-search");
const { OtherTitleField } = await import("@/components/seller/other-title-field");
const { bookJsonLd } = await import("@/lib/seo");
const { checkOtherTitle, otherTitleBody, sameOtherTitle, EMPTY_OTHER_TITLE } = await import("@/lib/other-title");
const { readRefusal } = await import("@/lib/seller-listings");
const { saveBodyOf } = await import("@/lib/listing-drafts");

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
  matchedAlias: null, titleLanguage: null,
  languages: ["fr"],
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
        { id: "a", title: "Houseboy", language: "en", linkedSlug: "houseboy", fullWeight: true, separates: false },
        { id: "b", title: "Boy du Roi", language: "en", linkedSlug: null, fullWeight: false, separates: false },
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
      page([{ id: "c", title: "Linked own sheet", language: "en", linkedSlug: "own-sheet", fullWeight: false, separates: false }]),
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

  it("saved with the studio's draft (story 15-06) when it changes; emptied, null takes it away", () => {
    expect(saveBodyOf({ other: { title: "The Little Prince", language: "en" } }, "fr")).toEqual({ otherTitle: { title: "The Little Prince", language: "en" } });
    // No language chosen: the other of fr and en.
    expect(saveBodyOf({ other: { title: "The Little Prince", language: null } }, "fr")).toEqual({ otherTitle: { title: "The Little Prince", language: "en" } });
    expect(saveBodyOf({ other: { title: "  ", language: "en" } }, "fr")).toEqual({ otherTitle: null });
    // Another field changed: the other title is not sent.
    expect(saveBodyOf({ copy: { price: "2500" } }, "fr")).not.toHaveProperty("otherTitle");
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

describe("« Réunir avec un autre titre » (story 15-16)", () => {
  const fetchMock = vi.fn<typeof fetch>();
  const vie = { slug: "une-vie-de-boy", author: "Ferdinand Oyono" };
  const house = { slug: "houseboy", title: "Houseboy", author: "Ferdinand Oyono", joinedWith: null };
  const medal = { slug: "the-old-man", title: "The Old Man and the Medal", author: "Oyono, Ferdinand", joinedWith: "Le vieux nègre et la médaille" };
  const list = (items: unknown[] = [house, medal]) => json({ title: "Une vie de boy", language: "fr", items });
  const refused = (status: number, code: string) => json({ error: { code, message: "…" } }, status);
  const line = { id: "a1", title: "Boy du Roi", language: "en", linkedSlug: null, fullWeight: false, separates: false };

  beforeEach(() => {
    fetchMock.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    refresh.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const titles = (props: Partial<Parameters<typeof BookTitles>[0]> = {}, locale: "fr" | "en" = "fr") =>
    render(withIntl(<BookTitles titles={[]} admin join={vie} {...props} />, locale));
  const open = async (name = "Réunir avec un autre titre") => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name }));
    return { user, panel: await screen.findByRole("dialog") };
  };

  it("criteria 5 and 7: the button on the admin's page only, with other titles or none, on a book that can be joined and has no partner", async () => {
    titles();
    expect(await screen.findByRole("button", { name: "Réunir avec un autre titre" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Autres titres du livre" })).toBeNull();
    cleanup();

    titles({ titles: [line] });
    expect(await screen.findByRole("button", { name: "Réunir avec un autre titre" })).toBeInTheDocument();
    cleanup();

    // A reader or a seller; a German, unknown-language or « Collectif » book (`join` null); a book with a partner.
    for (const props of [{ admin: false }, { join: null }, { titles: [{ ...line, separates: true }] }]) {
      titles({ titles: [line], ...props });
      // The button is loaded after the render: the same wait as above, then none.
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(screen.queryByRole("button", { name: "Réunir avec un autre titre" }), JSON.stringify(props)).toBeNull();
      cleanup();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("the list, read on opening: its title and author, one button a book, a joined one says with what and cannot be picked", async () => {
    let answer!: (res: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve)));
    titles();
    const { panel } = await open();
    expect(within(panel).getByRole("status")).toHaveTextContent("Chargement des livres…");
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/admin/title-links/candidates?slug=une-vie-de-boy");
    answer(list());
    expect(await within(panel).findByText("Le même livre en anglais")).toBeInTheDocument();
    expect(panel).toHaveTextContent("Les livres de Ferdinand Oyono au catalogue.");
    expect(within(panel).getByRole("button", { name: "Houseboy" })).toBeEnabled();
    const joined = within(panel).getByRole("button", { name: /The Old Man and the Medal/ });
    expect(joined).toBeDisabled();
    expect(joined).toHaveTextContent("Déjà réuni avec « Le vieux nègre et la médaille »");
    // Nothing is typed; the list is in the overlay's body, its ScrollArea, never a native bar.
    expect(within(panel).queryByRole("textbox")).toBeNull();
    expect(within(panel).getByRole("button", { name: "Houseboy" }).closest("[data-slot=overlay-body] [data-slot=scroll-area-viewport]")).not.toBeNull();
    expect(within(panel).getByRole("button", { name: "Houseboy" })).toHaveClass("min-h-12");
  });

  it("no book, a failed read, no second factor: one sentence each", async () => {
    for (const [response, sentence] of [
      [list([]), "Aucun autre livre de cet auteur dans cette langue."],
      [refused(500, "INTERNAL"), "La liste n’a pas pu être chargée. Réessayez."],
      [refused(403, "SECOND_FACTOR_REQUIRED"), "Ouvrez le guichet (/admin) pour saisir votre code, puis réessayez."],
    ] as const) {
      fetchMock.mockReset().mockResolvedValueOnce(response);
      titles();
      const { panel } = await open();
      expect(await within(panel).findByText(sentence)).toBeInTheDocument();
      cleanup();
    }
  });

  it("criterion 1: picked, then confirmed with both titles: one POST, « Les deux titres sont réunis. », the page read again", async () => {
    fetchMock.mockResolvedValueOnce(list()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    titles();
    const { user, panel } = await open();
    await user.click(await within(panel).findByRole("button", { name: "Houseboy" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Réunir « Une vie de boy » et « Houseboy » ?");
    expect(confirm).toHaveTextContent(
      "Les lecteurs verront un seul livre, avec les exemplaires des deux. Les lecteurs qui ont demandé l’un pourront être prévenus que l’autre est disponible.",
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.click(within(confirm).getByRole("button", { name: "Réunir" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Les deux titres sont réunis."));
    expect(fetchMock).toHaveBeenLastCalledWith("/api/v1/admin/title-links", expect.objectContaining({ method: "POST", body: JSON.stringify({ slug: "une-vie-de-boy", otherSlug: "houseboy" }) }));
    expect(refresh).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("in English: the list and the confirmation", async () => {
    fetchMock.mockResolvedValueOnce(list([house]));
    titles({}, "en");
    const { user, panel } = await open("Join with another title");
    expect(await within(panel).findByText("The same book in English")).toBeInTheDocument();
    expect(panel).toHaveTextContent("Books by Ferdinand Oyono in the catalogue.");
    await user.click(within(panel).getByRole("button", { name: "Houseboy" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Join “Une vie de boy” and “Houseboy”?");
    expect(confirm).toHaveTextContent("Readers will see one book, with the copies of both. Readers who asked for one may be told the other is available.");
    expect(within(confirm).getByRole("button", { name: "Join" })).toBeInTheDocument();
  });

  it("refused (joined or deleted meanwhile): one sentence, the list read again; a failure or an expired code: said, nothing read again", async () => {
    for (const [response, sentence, reads] of [
      [refused(409, "TITLE_ALREADY_JOINED"), "Ces deux titres ne peuvent pas être réunis.", 2],
      [refused(404, "BOOK_NOT_FOUND"), "Ces deux titres ne peuvent pas être réunis.", 2],
      [refused(500, "INTERNAL"), "Les titres n’ont pas pu être réunis. Réessayez.", 1],
      // Crossed twice by another write: a 409 too, but nothing says the two cannot be joined.
      [refused(409, "REFERENCE_DECIDED"), "Les titres n’ont pas pu être réunis. Réessayez.", 1],
      [refused(403, "SECOND_FACTOR_REQUIRED"), "Ouvrez le guichet (/admin) pour saisir votre code, puis réessayez.", 1],
    ] as const) {
      fetchMock.mockReset().mockResolvedValueOnce(list()).mockResolvedValueOnce(response).mockResolvedValue(list([medal]));
      toast.error.mockReset();
      refresh.mockReset();
      titles();
      const { user, panel } = await open();
      await user.click(await within(panel).findByRole("button", { name: "Houseboy" }));
      await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Réunir" }));
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(sentence));
      // Refused: something changed meanwhile, so the page under the list is read again too.
      expect(refresh, sentence).toHaveBeenCalledTimes(reads === 2 ? 1 : 0);
      const gets = () => fetchMock.mock.calls.filter(([url]) => String(url).includes("candidates")).length;
      await waitFor(() => expect(gets(), sentence).toBe(reads));
      if (reads === 2) await waitFor(() => expect(within(panel).queryByRole("button", { name: "Houseboy" })).toBeNull());
      expect(toast.success).not.toHaveBeenCalled();
      cleanup();
    }
  });

  it("after a join or a removal, the button used gone with the page read again: the focus goes to the titles under the book's", async () => {
    const pair = { ...line, title: "Houseboy", separates: true };
    const page = (shown: BookPage["otherTitles"]) => withIntl(<BookTitles titles={shown} admin join={vie} />);
    // `hidden`: jsdom never ends the drawer's closing animation, so the page stays aria-hidden here.
    const group = () => screen.getByRole("group", { name: "Autres titres du livre", hidden: true });

    fetchMock.mockResolvedValueOnce(list()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    const joining = render(page([]));
    const { user, panel } = await open();
    await user.click(await within(panel).findByRole("button", { name: "Houseboy" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Réunir" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    joining.rerender(page([pair]));
    await waitFor(() => expect(group()).toHaveFocus());
    // The next control is the keyboard's next stop.
    await user.tab();
    expect(screen.getByRole("button", { name: "Retirer ce titre" })).toHaveFocus();
    cleanup();

    refresh.mockReset();
    fetchMock.mockReset().mockResolvedValueOnce(new Response(null, { status: 204 }));
    const removing = render(page([pair]));
    const again = userEvent.setup();
    await again.click(screen.getByRole("button", { name: "Retirer ce titre" }));
    await again.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Retirer ce titre" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    removing.rerender(page([]));
    await waitFor(() => expect(group()).toHaveFocus());
  });

  it("a refused or failed join in the window: the focus stays in the list, never lost on the page's top", async () => {
    const original = window.matchMedia;
    window.matchMedia = (query: string) =>
      ({ matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList;
    try {
      for (const [status, code, sentence] of [
        [500, "INTERNAL", "Les titres n’ont pas pu être réunis. Réessayez."],
        [409, "TITLE_ALREADY_JOINED", "Ces deux titres ne peuvent pas être réunis."],
      ] as const) {
        let answer!: (res: Response) => void;
        fetchMock.mockReset().mockResolvedValueOnce(list()).mockReturnValueOnce(new Promise<Response>((resolve) => (answer = resolve))).mockResolvedValue(list());
        toast.error.mockReset();
        titles();
        const { user, panel } = await open();
        const pick = await within(panel).findByRole("button", { name: "Houseboy" });
        await user.click(pick);
        await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Réunir" }));
        // Still answering: the picked button keeps the focus, and a second press asks nothing.
        await waitFor(() => expect(pick, sentence).toHaveFocus());
        expect(pick).toHaveAttribute("aria-disabled", "true");
        await user.keyboard("{Enter}");
        expect(screen.queryByRole("alertdialog")).toBeNull();
        answer(refused(status, code));
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith(sentence));
        await waitFor(() => expect(panel.contains(document.activeElement), sentence).toBe(true));
        cleanup();
      }
    } finally {
      window.matchMedia = original;
    }
  });

  it("the last title removed and nothing to join: the focus goes to the page's title, never an empty block", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const page = (shown: BookPage["otherTitles"]) =>
      withIntl(
        <>
          <h1 tabIndex={-1}>Houseboy</h1>
          <BookTitles titles={shown} admin join={null} />
        </>,
      );
    const removing = render(page([line]));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Retirer ce titre" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Retirer ce titre" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    removing.rerender(page([]));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, hidden: true })).toHaveFocus());
  });

  it("criterion 8: removing a pair says that only the owner can join the two titles again, in both languages", async () => {
    for (const [locale, button, sentence] of [
      ["fr", "Retirer ce titre", "« Houseboy » redeviendra un livre à part, avec ses propres exemplaires. Vous seul pourrez réunir ces deux titres."],
      ["en", "Remove this title", "“Houseboy” will be a separate book again, with its own copies. Only you can join these two titles again."],
    ] as const) {
      titles({ titles: [{ ...line, title: "Houseboy", separates: true }] }, locale);
      await userEvent.setup().click(screen.getByRole("button", { name: button }));
      expect(screen.getByRole("alertdialog")).toHaveTextContent(sentence);
      cleanup();
    }
  });
});
