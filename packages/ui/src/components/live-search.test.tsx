import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { LiveSearch, type LiveSearchAnswer, type LiveSearchSource } from "./live-search.tsx";
import { SearchDrawer } from "./search-drawer.tsx";
import { TabBar } from "./tab-bar.tsx";
import { TopNav } from "./top-nav.tsx";

const books = ["Ville cruelle", "Le Pauvre Christ de Bomba", "Mission terminée", "Perpétue"].map((title, index) => ({
  id: `b${index}`,
  href: `/books/b${index}`,
  title,
  author: "Mongo Beti",
  byline: `Mongo Beti · ${index + 1} boutiques`,
  price: `${index + 2} 000 F`,
  from: index > 0 ? "dès" : undefined,
}));

const answerFor = (query: string, total = 37): LiveSearchAnswer => ({
  query,
  total,
  books: total === 0 ? [] : books,
  authors: total === 0 ? [] : [{ id: "a0", href: `/search?q=Mongo%20Beti`, name: "Mongo Beti", meta: "9 livres · 5 libraires" }],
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
      open: "Voir le livre →",
      empty: (q) => `Aucun livre pour « ${q} »`,
      clear: "Effacer la recherche",
      announce: (total, q) => `${total} résultats pour « ${q} »`,
    },
    ...overrides,
  };
}

function Field({ live, onLeave }: { live: LiveSearchSource; onLeave?: () => void }) {
  return (
    <LiveSearch source={live} onLeave={onLeave}>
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
    const onLeave = vi.fn();
    render(<Field live={live} onLeave={onLeave} />);
    const input = screen.getByRole("combobox", { name: "Rechercher" });
    await user.type(input, "mongo");
    const list = await screen.findByRole("listbox", { name: "Résultats pour « mongo »" });
    return { user, input, list, live, onLeave };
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

  it("arrows and Enter: the row's page opens and the panel is told to close", async () => {
    const { user, input, live, onLeave } = await typeMongo();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const second = screen.getAllByRole("option")[1]!;
    expect(input).toHaveAttribute("aria-activedescendant", second.id);
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(input).toHaveFocus();
    expect(onLeave).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(live.navigate).toHaveBeenCalledWith("/books/b1");
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("↑ from the field goes to the last row, the author, whose Enter keeps the search", async () => {
    const { user, input, live } = await typeMongo();
    await user.keyboard("{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[4]!.id);
    await user.keyboard("{Enter}");
    expect(live.navigate).toHaveBeenLastCalledWith("/search?q=Mongo%20Beti");
    expect(live.onSearch).toHaveBeenCalledWith("Mongo Beti");
  });

  it("the book shown beside the list is the row the reader is on", async () => {
    const { user } = await typeMongo();
    const shown = () => document.querySelector<HTMLElement>('[data-slot="live-search-shown"]')!;
    expect(shown()).toHaveAttribute("href", "/books/b0");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(shown()).toHaveAttribute("href", "/books/b1");
    expect(shown()).toHaveTextContent("Le Pauvre Christ de Bomba");
    // The same link as its row: for the mouse only.
    expect(shown()).toHaveAttribute("aria-hidden", "true");
    expect(shown()).toHaveAttribute("tabindex", "-1");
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

  it("inside the panel, a click outside closes it", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const labels = { title: "Rechercher", label: "Livre", placeholder: "", submitLabel: "Rechercher", clearLabel: "Effacer", closeLabel: "Fermer" };
    render(<SearchDrawer open onOpenChange={onOpenChange} source={source()} action="/search" labels={labels} />);
    await screen.findByRole("dialog", { name: "Rechercher" });
    await user.click(document.querySelector<HTMLElement>("[data-slot=dialog-overlay]")!);
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("no result: says so, and offers to clear the field instead of « Voir »", async () => {
    const live = source({ fetch: vi.fn(async (query: string) => answerFor(query, 0)) });
    const user = userEvent.setup();
    render(<Field live={live} />);
    const input = screen.getByRole("combobox");
    await user.type(input, "zzz");
    expect(await screen.findByText("Aucun livre pour « zzz »")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Voir les/ })).toBeNull();
    // No listbox is drawn for « Aucun livre »: the field controls nothing then (review 06-05).
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(input).not.toHaveAttribute("aria-controls");
    await user.click(screen.getByRole("button", { name: "Effacer la recherche" }));
    expect(input).toHaveValue("");
    expect(input).toHaveFocus();
  });

  it("the field takes no more than the search accepts", () => {
    render(<Field live={source({ maxLength: 100 })} />);
    expect(screen.getByRole("combobox")).toHaveAttribute("maxlength", "100");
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

  function Harness({ live, defaultValue, idle }: { live: LiveSearchSource; defaultValue?: string; idle?: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Ouvrir
        </button>
        <SearchDrawer open={open} onOpenChange={setOpen} source={live} action="/search" labels={labels} defaultValue={defaultValue} idle={idle} />
      </>
    );
  }

  async function openDrawer(ui: React.ReactElement) {
    const user = userEvent.setup();
    render(ui);
    const trigger = screen.getByRole("button", { name: "Ouvrir" });
    await user.click(trigger);
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    const input = within(drawer).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(input).toHaveFocus());
    return { user, trigger, drawer, input };
  }

  const closed = () => (screen.queryByRole("dialog")?.getAttribute("data-state") ?? "closed") === "closed";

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
    // The results take the hint's place (rendered instead of it, not hidden by CSS).
    expect(within(drawer).queryByText(labels.hint)).toBeNull();
    // Under the field, in the drawer's flow (not a dropdown, not a portal of its own).
    expect(input.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.closest("[data-slot=live-search-results]")).not.toBeNull();
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(drawer).getByRole("link", { name: "Voir les 37 résultats" })).toHaveAttribute("href", "/search?q=mongo");
    expect(input.closest("form")).toHaveAttribute("action", "/search");
    expect(input).toHaveFocus();
  });

  it("before typing it shows the app's idle content under the hint; results replace both", async () => {
    const { user, drawer, input } = await openDrawer(<Harness live={source()} idle={<p>Suggestions et récentes</p>} />);
    expect(within(drawer).getByText("Suggestions et récentes")).toBeInTheDocument();
    await user.type(input, "mongo");
    await within(drawer).findByRole("listbox");
    expect(within(drawer).queryByText("Suggestions et récentes")).toBeNull();
  });

  it("opened on a page's query: the field holds it, its cross shows, its results are under it", async () => {
    const live = source();
    const { drawer, input } = await openDrawer(<Harness live={live} defaultValue="mongo" />);
    expect(input).toHaveValue("mongo");
    expect(within(drawer).getByRole("button", { name: "Effacer la recherche" })).toBeVisible();
    expect(await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
    expect(live.fetch).toHaveBeenCalledWith("mongo", expect.any(AbortSignal));
  });

  it("no result, inside the drawer: says so and offers to clear the field", async () => {
    const empty = await openDrawer(<Harness live={source({ fetch: vi.fn(async (query: string) => answerFor(query, 0)) })} />);
    await empty.user.type(empty.input, "zzz");
    expect(await within(empty.drawer).findByText("Aucun livre pour « zzz »")).toBeInTheDocument();
    expect(empty.input).not.toHaveAttribute("aria-controls");
    const results = empty.drawer.querySelector<HTMLElement>("[data-slot=live-search-results]")!;
    await empty.user.click(within(results).getByRole("button", { name: "Effacer la recherche" }));
    expect(empty.input).toHaveValue("");
    expect(empty.input).toHaveFocus();
  });

  it("a failed request inside the drawer: the hint stays, no list", async () => {
    const live = source({ fetch: vi.fn(async () => Promise.reject(new Error("503"))) });
    const { user, drawer, input } = await openDrawer(<Harness live={live} />);
    await user.type(input, "mongo");
    await waitFor(() => expect(live.fetch).toHaveBeenCalled());
    await act(async () => {});
    expect(within(drawer).queryByRole("listbox")).toBeNull();
    expect(within(drawer).getByText(labels.hint)).toBeInTheDocument();
  });

  it("a click on the backdrop closes it and gives the focus back to the trigger", async () => {
    const { user, trigger } = await openDrawer(<Harness live={source()} />);
    await user.click(document.querySelector<HTMLElement>("[data-slot=drawer-overlay]")!);
    await waitFor(() => expect(closed()).toBe(true));
    await waitFor(() => expect(trigger).toHaveFocus());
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

  it("at 1440 px, the bar's field opens the search panel, with the results inside; Escape closes it", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    render(<TopNav {...props} search={{ ...search, closeKey: "Échap", live: source() }} />);
    const trigger = screen.getByRole("link", { name: "Rechercher un livre" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(trigger);
    const panel = await screen.findByRole("dialog", { name: "Rechercher" });
    const input = within(panel).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(input).toHaveFocus());
    // How to leave is said in the field, until something is typed: the cross takes its place.
    expect(within(panel).getByText("Échap")).toBeInTheDocument();
    await user.type(input, "mongo");
    expect(await within(panel).findByRole("listbox", { name: "Résultats pour « mongo »" })).toBeInTheDocument();
    expect(within(panel).queryByText("Échap")).toBeNull();
    expect(within(panel).getByRole("button", { name: "Effacer la recherche" })).toBeVisible();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  /** A phone's page: the top bar holds the drawer, the tab bar's « Chercher » opens it (owner, 01/01/2027). */
  function Phone(extra: { currentPath?: string; value?: string }) {
    const [open, setOpen] = useState(false);
    const live = useState(source)[0];
    return (
      <>
        <TopNav {...props} currentPath={extra.currentPath} search={{ ...search, value: extra.value, live, drawer: { open, onOpenChange: setOpen } }} />
        <TabBar label="Navigation mobile" items={[{ key: "search", href: "/search", label: "Chercher", icon: <svg />, onOpen: () => setOpen(true) }]} />
      </>
    );
  }

  it("at 390 px, « Chercher » is only a trigger: it opens the search drawer with the field inside", async () => {
    setViewport(390);
    const user = userEvent.setup();
    render(<Phone />);
    const icon = screen.getByRole("link", { name: "Chercher" });
    // Without JavaScript it is still the search page.
    expect(icon).toHaveAttribute("href", "/search");
    expect(icon).toHaveAttribute("aria-haspopup", "dialog");
    // Its click stops before the document, where the app's top loading bar listens (story 16-02).
    const seen = vi.fn();
    document.addEventListener("click", seen);
    await user.click(icon);
    document.removeEventListener("click", seen);
    expect(seen).not.toHaveBeenCalled();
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

  it("at 390 px, leaving for a row, « Voir les N résultats » or a submit closes the drawer, even on the same path", async () => {
    setViewport(390);
    // jsdom does not navigate; the address the app would open keeps its path either way.
    const stay = (event: Event) => {
      if (event.type === "submit" || (event.target as Element).closest("a")) event.preventDefault();
    };
    document.addEventListener("click", stay);
    document.addEventListener("submit", stay);
    try {
      const user = userEvent.setup();
      render(<Phone currentPath="/search" value="mongo" />);
      const icon = screen.getByRole("link", { name: "Chercher" });
      const isClosed = () => (screen.queryByRole("dialog")?.getAttribute("data-state") ?? "closed") === "closed";
      const reopen = async () => {
        await waitFor(() => expect(isClosed()).toBe(true));
        await user.click(icon);
        const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
        // Opened on the page's query: its results are already under the field.
        await within(drawer).findByRole("listbox", { name: "Résultats pour « mongo »" });
        return drawer;
      };
      let drawer = await reopen();
      await user.click(within(drawer).getAllByRole("option")[0]!);
      drawer = await reopen();
      await user.click(within(drawer).getByRole("link", { name: "Voir les 37 résultats" }));
      drawer = await reopen();
      await user.click(within(drawer).getByRole("button", { name: "Rechercher" }));
      await waitFor(() => expect(isClosed()).toBe(true));
    } finally {
      document.removeEventListener("click", stay);
      document.removeEventListener("submit", stay);
    }
  });

  it("the app may own the drawer's state, so other entries open the same drawer", async () => {
    setViewport(390);
    function App() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <TopNav {...props} search={{ ...search, live: source(), drawer: { open, onOpenChange: setOpen, idle: <p>Suggestions</p> } }} />
          <button type="button" onClick={() => setOpen(true)}>
            Ailleurs
          </button>
        </>
      );
    }
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Ailleurs" }));
    const drawer = await screen.findByRole("dialog", { name: "Rechercher" });
    await waitFor(() => expect(within(drawer).getByRole("combobox")).toHaveFocus());
    expect(within(drawer).getByText("Suggestions")).toBeInTheDocument();
  });
});
