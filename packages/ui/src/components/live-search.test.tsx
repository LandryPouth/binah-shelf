import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { LiveSearch, type LiveSearchAnswer, type LiveSearchSource } from "./live-search.tsx";
import { SearchDrawer } from "./search-drawer.tsx";
import { TopNav } from "./top-nav.tsx";

const books = ["Ville cruelle", "Le Pauvre Christ de Bomba", "Mission terminée", "Perpétue"].map((title, index) => ({
  id: `l${index}`,
  href: `/books/b${index}?listing=l${index}`,
  title,
  author: "Mongo Beti",
  byline: `Mongo Beti · chez Boutique ${index}`,
  price: `${index + 2} 000 FCFA`,
  condition: "Occasion",
}));

const answerFor = (query: string, total = 37): LiveSearchAnswer => ({
  query,
  total,
  books: total === 0 ? [] : books,
  authors: total === 0 ? [] : [{ id: "a0", href: `/search?q=Mongo%20Beti`, name: "Mongo Beti", initials: "MB", meta: "9 livres · 5 libraires" }],
});

function source(overrides: Partial<LiveSearchSource> = {}): LiveSearchSource {
  return {
    read: (text) => {
      const q = text.trim().replace(/\s+/g, " ");
      return q.length >= 2 ? q : null;
    },
    fetch: vi.fn(async (query: string) => answerFor(query)),
    resultsHref: (query) => `/search?q=${encodeURIComponent(query)}`,
    navigate: vi.fn(),
    onSearch: vi.fn(),
    labels: {
      list: (q) => `Résultats pour « ${q} »`,
      books: "Livres",
      authors: (n) => (n > 1 ? "Auteurs" : "Auteur"),
      seeAll: (total, q) => `Voir les ${total} résultats pour « ${q} »`,
      seeAllShort: (total) => `Voir les ${total} résultats`,
      enterHint: "Entrée ↵",
      empty: (q) => `Aucun livre pour « ${q} »`,
      clear: "Effacer la recherche",
      announce: (total, q) => `${total} résultats pour « ${q} »`,
    },
    ...overrides,
  };
}

function Field({ live }: { live: LiveSearchSource }) {
  return (
    <LiveSearch source={live}>
      {(field) => (
        <form role="search" action="/search" onSubmit={field.onSubmit}>
          <input name="q" aria-label="Rechercher" {...field.input} />
        </form>
      )}
    </LiveSearch>
  );
}

describe("LiveSearch on a computer", () => {
  beforeEach(() => setViewport(1440));

  async function typeMongo(live = source()) {
    const user = userEvent.setup();
    render(<Field live={live} />);
    const input = screen.getByRole("combobox", { name: "Rechercher" });
    await user.type(input, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    return { user, input, list, live };
  }

  it("the dropdown shows the copies, the author row and « Voir les N résultats »", async () => {
    const { input, list } = await typeMongo();
    expect(input).toHaveAttribute("aria-expanded", "true");
    expect(input).toHaveAttribute("aria-controls", list.id);
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining("Ville cruelle"),
      expect.stringContaining("Le Pauvre Christ de Bomba"),
      expect.stringContaining("Mission terminée"),
      expect.stringContaining("Perpétue"),
      expect.stringContaining("Mongo Beti9 livres · 5 libraires"),
    ]);
    expect(screen.getByRole("group", { name: "Livres" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Auteur" })).toBeInTheDocument();
    const all = screen.getByRole("link", { name: /Voir les 37 résultats pour « mongo »/ });
    expect(all).toHaveAttribute("href", "/search?q=mongo");
    expect(all).toHaveTextContent("Entrée ↵");
    expect(screen.getByRole("status")).toHaveTextContent("37 résultats pour « mongo »");
    // « Recherches proches » is never drawn: there is no search history.
    expect(screen.queryByText(/Recherches proches/)).toBeNull();
  });

  it("arrows, Enter and Escape", async () => {
    const { user, input, live } = await typeMongo();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const second = screen.getAllByRole("option")[1]!;
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(live.navigate).toHaveBeenCalledWith("/books/b1?listing=l1");
    expect(screen.queryByRole("listbox")).toBeNull();

    // Typing again reopens; Escape closes and keeps the text and the focus.
    await user.type(input, " ");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(input).toHaveValue("mongo ");
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute("aria-expanded", "false");
    // ↓ brings the list back; ↑ from the field goes to the last row (the author).
    await user.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowUp}");
    const options = screen.getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", options[4]!.id);
    await user.keyboard("{Enter}");
    expect(live.navigate).toHaveBeenLastCalledWith("/search?q=Mongo%20Beti");
    expect(live.onSearch).toHaveBeenCalledWith("Mongo Beti");
  });

  it("Enter with no active row submits the form: the full results", async () => {
    const { user, input, live } = await typeMongo();
    const submitted = vi.fn((event: SubmitEvent) => event.preventDefault());
    (input as HTMLInputElement).form!.addEventListener("submit", submitted);
    await user.keyboard("{Enter}");
    expect(submitted).toHaveBeenCalledOnce();
    expect(live.navigate).not.toHaveBeenCalled();
    expect(live.onSearch).toHaveBeenCalledWith("mongo");
  });

  it("a click outside closes; the text stays", async () => {
    const { user, input } = await typeMongo();
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(input).toHaveValue("mongo");
  });

  it("no result: says so, and offers to clear the field instead of « Voir »", async () => {
    const live = source({ fetch: vi.fn(async (query: string) => answerFor(query, 0)) });
    const user = userEvent.setup();
    render(<Field live={live} />);
    const input = screen.getByRole("combobox");
    await user.type(input, "zzz");
    expect(await screen.findByText("Aucun livre pour « zzz »")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Voir les/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Effacer la recherche" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("a failed request shows nothing", async () => {
    const live = source({ fetch: vi.fn(async () => Promise.reject(new Error("503"))) });
    const user = userEvent.setup();
    render(<Field live={live} />);
    await user.type(screen.getByRole("combobox"), "mongo");
    await waitFor(() => expect(live.fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-expanded", "false");
  });
});

describe("LiveSearch requests", () => {
  beforeEach(() => {
    setViewport(1440);
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("debounce, abort, last answer wins", async () => {
    const calls: Array<{ query: string; signal: AbortSignal; resolve: (a: LiveSearchAnswer) => void }> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const fetch = vi.fn(
      (query: string, signal: AbortSignal) =>
        new Promise<LiveSearchAnswer>((resolve) => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          const done = () => (inFlight -= 1);
          signal.addEventListener("abort", done);
          calls.push({ query, signal, resolve: (a) => (done(), resolve(a)) });
        }),
    );
    render(<Field live={source({ fetch })} />);
    const input = screen.getByRole("combobox") as HTMLInputElement;
    input.focus();
    const type = (value: string, wait: number) => {
      fireEvent.input(input, { target: { value } });
      void act(() => vi.advanceTimersByTime(wait));
    };

    // Fast typing of « mongo beti », 50 ms a key: nothing goes out, and never for « m ».
    let text = "";
    for (const char of "mongo beti") {
      text += char;
      type(text, 50);
    }
    expect(fetch).not.toHaveBeenCalled();
    void act(() => vi.advanceTimersByTime(200));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(calls[0]!.query).toBe("mongo beti");

    // A slow answer, then a new key: the request in flight is aborted at once.
    type("mongo bet", 250);
    expect(calls[0]!.signal.aborted).toBe(true);
    expect(calls).toHaveLength(2);
    // The aborted request answering late is never drawn; only the last one is.
    await act(async () => calls[0]!.resolve(answerFor("mongo beti", 99)));
    expect(screen.queryByRole("listbox")).toBeNull();
    await act(async () => calls[1]!.resolve(answerFor("mongo bet", 12)));
    expect(screen.getByRole("listbox", { name: "Résultats pour « mongo bet »" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir les 12 résultats/ })).toBeInTheDocument();

    // While the next answer is on its way, the previous one stays, dimmed.
    type("mongo be", 250);
    expect(screen.getByRole("listbox")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("listbox")).toHaveAttribute("data-stale");

    // Back under two characters: nothing is sent, the list closes.
    const before = fetch.mock.calls.length;
    type("m", 400);
    expect(fetch).toHaveBeenCalledTimes(before);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(maxInFlight).toBe(1);
    expect(fetch.mock.calls.map(([q]) => q)).not.toContain("m");
  });
});

describe("SearchDrawer on a phone", () => {
  beforeEach(() => setViewport(390));

  const labels = {
    title: "Rechercher",
    label: "Rechercher un livre",
    placeholder: "Que voulez-vous lire ?",
    submitLabel: "Rechercher",
    clearLabel: "Effacer la recherche",
    closeLabel: "Fermer la recherche",
    hint: "Un titre, un auteur, une matière… ou une simple envie.",
  };

  function Harness({ live }: { live: LiveSearchSource }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Ouvrir
        </button>
        <SearchDrawer open={open} onOpenChange={setOpen} source={live} action="/search" labels={labels} />
      </>
    );
  }

  it("the trigger opens the drawer: field focused at its top, the results right under it, books only", async () => {
    const user = userEvent.setup();
    render(<Harness live={source()} />);
    await user.click(screen.getByRole("button", { name: "Ouvrir" }));
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    const input = within(drawer).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(input).toHaveFocus());
    // Before an answer, never an empty box: the hint.
    expect(within(drawer).getByText(labels.hint)).toBeInTheDocument();
    await user.type(input, "mongo");
    const list = await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" });
    // Under the field, in the drawer's flow (not a dropdown, not a portal of its own).
    expect(input.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.closest("[data-slot=live-search-results]")).not.toBeNull();
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(drawer).getByRole("link", { name: "Voir les 37 résultats" })).toHaveAttribute("href", "/search?q=mongo");
    expect(input.closest("form")).toHaveAttribute("action", "/search");
    expect(input).toHaveFocus();
  });

  it("Escape closes the drawer and gives the focus back to the trigger", async () => {
    const user = userEvent.setup();
    render(<Harness live={source()} />);
    const trigger = screen.getByRole("button", { name: "Ouvrir" });
    await user.click(trigger);
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    await waitFor(() => expect(within(drawer).getByRole("combobox")).toHaveFocus());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe("TopNav with the live search", () => {
  const props = {
    home: { href: "/", label: "Accueil" },
    links: [{ key: "books", href: "/search", label: "Livres" }],
    navLabel: "Navigation",
    sell: { href: "/sell", label: "Vendre" },
    shelf: { href: "/shelf", label: "Mon étagère" },
    cart: { href: "/cart", label: "Mon panier, vide", count: 0 },
  };
  const search = {
    action: "/search",
    label: "Rechercher un livre",
    placeholder: "Que voulez-vous lire ?",
    submitLabel: "Rechercher",
    clearLabel: "Effacer la recherche",
    closeLabel: "Fermer la recherche",
  };

  it("at 1440 px, typing in the bar opens the dropdown; Escape closes it and keeps the text", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    render(<TopNav {...props} search={{ ...search, live: source() }} />);
    const input = screen.getByRole("combobox", { name: "Rechercher un livre" });
    await user.type(input, "mongo");
    expect(await screen.findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(input).toHaveFocus();
    expect(input).toHaveValue("mongo");
    // A second Escape leaves the field, as before the live search.
    await user.keyboard("{Escape}");
    expect(input).not.toHaveFocus();
  });

  it("at 390 px, the search icon is only a trigger: it opens the search drawer with the field inside", async () => {
    setViewport(390);
    const user = userEvent.setup();
    render(<TopNav {...props} search={{ ...search, live: source() }} />);
    const icon = screen.getByRole("link", { name: "Rechercher" });
    // Without JavaScript it is still the search page.
    expect(icon).toHaveAttribute("href", "/search");
    expect(icon).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(icon);
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    const input = within(drawer).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(input).toHaveFocus());
    await user.type(input, "mongo");
    expect(await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    // Closed: vaul keeps it mounted in its closed state for the exit animation.
    await waitFor(() => expect(screen.queryByRole("dialog")?.getAttribute("data-state") ?? "closed").toBe("closed"));
    await waitFor(() => expect(icon).toHaveFocus());
  });
});
