import { render, screen } from "@testing-library/react";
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
const field = () => screen.getByRole("searchbox", { name: "Rechercher un livre, un auteur, un ISBN" });

describe("the bar's search field after a search", () => {
  beforeEach(() => {
    location.pathname = "/";
    location.query = "";
  });

  it("on the results, keeps what was searched, editable, submitted as q to /search", () => {
    renderBar("/search", "q=oyono&page=2");
    expect(field()).toHaveValue("oyono");
    expect(field()).not.toHaveAttribute("readonly");
    expect(field()).toHaveAttribute("name", "q");
    expect(field().closest("form")).toHaveAttribute("action", "/search");
    // Holding text, the button shows the magnifier, as after typing.
    expect(screen.getByRole("button", { name: "Rechercher" })).toHaveAttribute("data-active");
  });

  it("is empty on any other page, even one with a q in its address", () => {
    renderBar("/books/une-vie-de-boy", "q=oyono");
    expect(field()).toHaveValue("");
    expect(screen.getByRole("button", { name: "Rechercher" })).not.toHaveAttribute("data-active");
  });

  it("follows a new search, and empties on leaving the results", () => {
    const view = renderBar("/search", "q=oyono");
    location.query = "q=beyala";
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <ReaderTopNav />
      </NextIntlClientProvider>,
    );
    expect(field()).toHaveValue("beyala");
    location.pathname = "/stores";
    location.query = "";
    view.rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <ReaderTopNav />
      </NextIntlClientProvider>,
    );
    expect(field()).toHaveValue("");
  });

  it("shows only a query the page searches: blank or over 100 characters, the page shows its placeholder, the bar stays empty", () => {
    const view = renderBar("/search", `q=${"a".repeat(101)}`);
    expect(field()).toHaveValue("");
    view.unmount();
    renderBar("/search", `q=${encodeURIComponent(`  ${"a".repeat(100)}  `)}`);
    expect(field()).toHaveValue("a".repeat(100));
  });
});
