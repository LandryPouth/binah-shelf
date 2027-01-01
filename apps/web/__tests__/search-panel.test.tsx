import type { DiscoverBook, DiscoverData } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { realCover } from "@/lib/kept-covers";

/** The search panel before anything is typed: the shelves of the books in stock and a few searches. */
const ask = vi.fn<(path: string) => Promise<{ data?: DiscoverData; response: Response }>>();
/** The signal of the last request: the panel stops a request that takes too long. */
let asked: AbortSignal | undefined;
vi.mock("@binah/openapi-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@binah/openapi-client")>()),
  createApiClient: () => ({ GET: (path: string, init?: { signal?: AbortSignal }) => ((asked = init?.signal), ask(path)) }),
}));

const book = (slug: string, over: Partial<DiscoverBook> = {}): DiscoverBook => ({
  slug,
  title: `Livre ${slug}`,
  author: "Mongo Beti",
  photoUrl: null,
  photoIsCover: false,
  shopsCount: 1,
  minPriceXaf: 3000,
  matchedAlias: null,
  titleLanguage: null,
  languages: ["fr"],
  badge: null,
  ...over,
});
const DATA: DiscoverData = {
  popular: [
    book("copie", { photoUrl: "/seed/copie.webp" }),
    book("dessine"),
    book("couverture", { photoUrl: "/seed/couverture.webp", photoIsCover: true, shopsCount: 3, minPriceXaf: 2000 }),
    book("gardee", { title: "Petit Pays" }),
  ],
  rayons: [{ rayon: "ROMANS", books: [book("roman")] }],
};
const answer = (data: DiscoverData) => ({ data, response: new Response() });
const down = () => ({ response: new Response(null, { status: 500 }) });

const onPick = vi.fn();
/** The panel with its own copy of the tab's kept shelves: each test starts with none. */
async function renderPanel() {
  const { NextIntlClientProvider } = await import("next-intl");
  const { SearchPanel } = await import("@/components/search/search-panel");
  const ui = () => (
    <NextIntlClientProvider locale="fr" messages={messages}>
      <SearchPanel onPick={onPick} />
    </NextIntlClientProvider>
  );
  return { ...render(ui()), again: () => render(ui()) };
}
const shelf = (name: string) => screen.findByRole("list", { name: `Livres : ${name}` });
const hrefs = (list: HTMLElement) => within(list).getAllByRole("link").map((link) => link.getAttribute("href"));
const stay = (event: Event) => event.preventDefault();

beforeEach(() => {
  vi.resetModules();
  window.localStorage.clear();
  onPick.mockReset();
  ask.mockReset();
  ask.mockResolvedValue(answer(DATA));
  document.addEventListener("click", stay);
});
afterEach(() => {
  document.removeEventListener("click", stay);
});

describe.each([
  ["a computer", 1440],
  ["a phone", 390],
])("the panel's shelf on %s", (_, width) => {
  beforeEach(() => setViewport(width));

  it("asks GET /v1/discover and shows « Les plus demandés »: real covers first, drawn ones next, copies' photos last", async () => {
    await renderPanel();
    const list = await shelf("Les plus demandés");
    expect(ask).toHaveBeenCalledWith("/v1/discover");
    expect(hrefs(list)).toEqual(["/books/couverture", "/books/gardee", "/books/dessine", "/books/copie"]);
    const [cover, kept, drawn] = within(list).getAllByRole("link");
    expect(cover!.querySelector("img")).toHaveAttribute("src", "/seed/couverture.webp");
    expect(kept!.querySelector("img")).toHaveAttribute("src", "/hero-books/petit-pays.webp");
    expect(drawn!.querySelector("img")).toBeNull();
    // Several shops: « dès » before the lowest price.
    expect(cover).toHaveTextContent(/dès 2\s000 F/);
    expect(drawn).toHaveTextContent(/3\s000 F/);
    expect(drawn).not.toHaveTextContent("dès");
  });

  it("each rayon is a tab: its books, and « Tout voir » to its search; a book or « Tout voir » closes the panel", async () => {
    await renderPanel();
    await shelf("Les plus demandés");
    const tabs = screen.getByRole("tablist", { name: "Les étagères" });
    expect(within(tabs).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Les plus demandés", "Romans"]);
    expect(tabs).toHaveAttribute("aria-orientation", width > 700 ? "vertical" : "horizontal");
    // Nothing behind « Les plus demandés » to see all of.
    expect(screen.queryByRole("link", { name: /Tout voir/ })).toBeNull();
    await userEvent.click(within(tabs).getByRole("tab", { name: "Romans" }));
    expect(hrefs(await shelf("Romans"))).toContain("/books/roman");
    const all = screen.getByRole("link", { name: "Tout voir : Romans" });
    expect(all).toHaveAttribute("href", "/search?rayon=ROMANS");
    await userEvent.click(all);
    expect(onPick).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("link", { name: /Livre roman/ }));
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it("says it is loading, with placeholders, while the shelves come", async () => {
    let come: (value: ReturnType<typeof answer>) => void = () => {};
    ask.mockReturnValue(new Promise((resolve) => (come = resolve)));
    await renderPanel();
    const loading = screen.getByRole("list", { name: "Chargement des rayons…" });
    expect(loading.closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("tab")).toBeNull();
    come(answer(DATA));
    await shelf("Les plus demandés");
    expect(document.querySelector("[aria-busy]")).toBeNull();
  });

  it("says when the shelf cannot be shown, and « Réessayer » asks again", async () => {
    ask.mockResolvedValueOnce(down());
    await renderPanel();
    expect(await screen.findByRole("status")).toHaveTextContent("L’étagère n’a pas pu s’afficher.");
    // The searches do not need the shelves: they stay.
    expect(screen.getByRole("link", { name: "Programme de 3e" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    await shelf("Les plus demandés");
    expect(screen.queryByRole("status")).toBeNull();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("says so too when the answer never comes, without `AbortSignal.any`, missing on older phones", async () => {
    const any = vi.spyOn(AbortSignal, "any").mockImplementation(() => {
      throw new TypeError("AbortSignal.any is not a function");
    });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      ask.mockImplementation(() => new Promise((_, reject) => asked!.addEventListener("abort", () => reject(asked!.reason))));
      await renderPanel();
      expect(screen.getByRole("list", { name: "Chargement des rayons…" })).toBeInTheDocument();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await screen.findByRole("status")).toHaveTextContent("L’étagère n’a pas pu s’afficher.");
      expect(any).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      any.mockRestore();
    }
  });

  it("with nothing in stock anywhere: no shelf, the searches to try stay", async () => {
    ask.mockResolvedValue(answer({ popular: [], rayons: [] }));
    await renderPanel();
    await waitFor(() => expect(screen.queryByRole("tablist")).toBeNull());
    expect(screen.queryByRole("list", { name: /^Livres :/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Programme de 3e" })).toHaveAttribute("href", "/search?q=Programme+de+3e");
  });

  it("offers three searches to try, or the last three of this browser; one picked is kept and closes the panel", async () => {
    const view = await renderPanel();
    // The searches' own place: a section beside the shelf on a computer, a row over it on a phone.
    const named = (name: string) => screen.queryByRole(width > 700 ? "region" : "list", { name });
    const words = (name: string) => within(named(name)!).getAllByRole("link").map((link) => link.textContent);
    expect(words("Essayez")).toEqual(["Littérature camerounaise", "Programme de 3e", "Prix Goncourt"]);
    await userEvent.click(screen.getByRole("link", { name: "Prix Goncourt" }));
    expect(onPick).toHaveBeenCalledOnce();
    await waitFor(() => expect(named("Essayez")).toBeNull());
    expect(words("Récentes")).toEqual(["Prix Goncourt"]);
    view.unmount();

    window.localStorage.clear();
    const { addRecentSearch } = await import("@/lib/recent-searches");
    for (const query of ["un", "deux", "trois", "quatre"]) addRecentSearch(query);
    view.again();
    expect(words("Récentes")).toEqual(["quatre", "trois", "deux"]);
    expect(named("Essayez")).toBeNull();
  });
});

describe("the tab's kept shelves", () => {
  it("are shown again without asking for a minute, then asked again", async () => {
    setViewport(1440);
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const view = await renderPanel();
    await shelf("Les plus demandés");
    view.unmount();
    clock.mockReturnValue(1_000_000 + 59_000);
    const second = view.again();
    expect(screen.getByRole("list", { name: "Livres : Les plus demandés" })).toBeInTheDocument();
    expect(ask).toHaveBeenCalledOnce();
    second.unmount();
    clock.mockReturnValue(1_000_000 + 61_000);
    view.again();
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    clock.mockRestore();
  });
});

describe("realCover", () => {
  it("is the book's own cover, else the one kept with the site whatever the case; a copy's photo is not one", () => {
    expect(realCover({ title: "Petit Pays", photoUrl: "/c.webp", photoIsCover: true })).toBe("/c.webp");
    expect(realCover({ title: "PETIT PAYS", photoUrl: "/p.webp", photoIsCover: false })).toBe("/hero-books/petit-pays.webp");
    expect(realCover({ title: "Small Country", photoUrl: null, photoIsCover: false })).toBe("/hero-books/small-country.webp");
    expect(realCover({ title: "Livre inconnu", photoUrl: "/p.webp", photoIsCover: false })).toBeNull();
  });
});
