import { setViewport } from "@binah/ui/test/viewport";
import { render, screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";

const location = { pathname: "/", query: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.query),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const { ReaderTopNav } = await import("@/components/shell/reader-navigation");

function renderBar(pathname: string, query = "") {
  location.pathname = pathname;
  location.query = query;
  return render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <ReaderTopNav />
    </NextIntlClientProvider>,
  );
}
const NAME = "Rechercher un livre, un auteur, un ISBN";
/** The bar's field is a link drawn as one: it says what the page searched, and opens the panel. */
const bar = () => document.querySelector<HTMLAnchorElement>('[data-slot="top-nav-search"]')!;
/** The panel opened from the bar, and its field. */
async function openField() {
  await userEvent.click(bar());
  const panel = await screen.findByRole("dialog", { name: "Rechercher" });
  return within(panel).getByRole("combobox", { name: NAME });
}
const closePanel = async () => {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
};

describe("the bar's search field after a search", () => {
  beforeEach(() => {
    location.pathname = "/";
    location.query = "";
    // The bar's field is a computer's: a phone has the search icon (live-search.test.tsx).
    setViewport(1440);
  });

  it("on the results, keeps what was searched, editable, submitted as q to /search", async () => {
    renderBar("/search", "q=oyono&page=2");
    expect(bar()).toHaveTextContent("oyono");
    expect(bar()).toHaveAccessibleName(`${NAME} : oyono`);
    const field = await openField();
    expect(field).toHaveValue("oyono");
    expect(field).not.toHaveAttribute("readonly");
    expect(field).toHaveAttribute("name", "q");
    expect(field.closest("form")).toHaveAttribute("action", "/search");
    // Holding text, the cross that empties it shows.
    expect(within(field.closest("form")!).getByRole("button", { name: "Effacer la recherche" })).toBeInTheDocument();
  });

  it("is empty on any other page, even one with a q in its address", async () => {
    renderBar("/books/une-vie-de-boy", "q=oyono");
    expect(bar()).toHaveAccessibleName(NAME);
    expect(bar()).toHaveTextContent("Que voulez-vous lire ?");
    const field = await openField();
    expect(field).toHaveValue("");
    expect(within(field.closest("form")!).queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
  });

  it("follows a new search, and empties on leaving the results", async () => {
    const view = renderBar("/search", "q=oyono");
    const again = () =>
      view.rerender(
        <NextIntlClientProvider locale="fr" messages={messages}>
          <ReaderTopNav />
        </NextIntlClientProvider>,
      );
    location.query = "q=beyala";
    again();
    expect(bar()).toHaveTextContent("beyala");
    expect(await openField()).toHaveValue("beyala");
    await closePanel();
    location.pathname = "/stores";
    location.query = "";
    again();
    expect(bar()).toHaveTextContent("Que voulez-vous lire ?");
    expect(await openField()).toHaveValue("");
  });

  it("shows only a query the page searches: blank or over 100 characters, the page shows its placeholder, the bar stays empty", async () => {
    const view = renderBar("/search", `q=${"a".repeat(101)}`);
    expect(bar()).toHaveAccessibleName(NAME);
    expect(await openField()).toHaveValue("");
    await closePanel();
    view.unmount();
    renderBar("/search", `q=${encodeURIComponent(`  ${"a".repeat(100)}  `)}`);
    expect(bar()).toHaveAccessibleName(`${NAME} : ${"a".repeat(100)}`);
    expect(await openField()).toHaveValue("a".repeat(100));
  });
});
