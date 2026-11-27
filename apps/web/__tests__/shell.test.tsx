import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const pathname = vi.fn(() => "/");
vi.mock("next/navigation", () => ({
  usePathname: () => pathname(),
  useRouter: () => ({ refresh: vi.fn() }),
}));

const { ReaderShell } = await import("@/components/shell/reader-shell");
const { default: SellerLayout } = await import("@/app/(seller)/seller/layout");

async function renderReader(path: string) {
  pathname.mockReturnValue(path);
  return renderWithIntl(<ReaderShell><p>page</p></ReaderShell>);
}

describe("reader shell", () => {
  beforeEach(() => pathname.mockReset());

  // The viewport switch itself (701 px) is CSS: proven in Chrome at 390 and 1440 px (tasks.md Result).
  it("desktop shows top nav", async () => {
    await renderReader("/");
    const header = screen.getByRole("banner");
    expect(header).not.toHaveClass("hidden");
    expect(within(header).getByRole("navigation", { name: "Principale" })).toHaveClass("desktop:flex");
    expect(screen.getByRole("navigation", { name: "Navigation mobile" })).toHaveClass("desktop:hidden");
  });

  it("mobile shows tab bar with aria-current", async () => {
    await renderReader("/");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(tabs).toHaveClass("fixed", "bottom-[calc(14px+env(safe-area-inset-bottom))]");
    expect(within(tabs).getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Chercher", "Libraires", "Sac", "Moi"]) {
      expect(within(tabs).getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
  });

  it("the active tab follows the route", async () => {
    await renderReader("/books/les-impatientes");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "page");
    const main = screen.getByRole("navigation", { name: "Principale" });
    expect(within(main).getByRole("link", { name: "Livres" })).toHaveAttribute("aria-current", "page");
    // One signet per bar, on the current item only.
    expect(main.querySelectorAll("[data-signet]")).toHaveLength(1);
    expect(within(main).getByRole("link", { name: "Livres" }).querySelector("[data-signet]")).not.toBeNull();
    expect(tabs.querySelectorAll("[data-signet]")).toHaveLength(1);
  });

  it("an empty bag shows no count pill and says so", async () => {
    await renderReader("/");
    expect(screen.getByRole("link", { name: "Mon sac, aucun livre" })).toHaveAttribute("href", "/cart");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Sac" }).querySelector("[data-count]")).toBeNull();
  });

  it("the footer writes the name in full, with the slogan and its sub-line", async () => {
    await renderReader("/");
    const footer = screen.getByRole("contentinfo");
    // The heading of the brand block, not the "Binah Shelf" column title.
    expect(within(footer).getAllByText("Binah Shelf").some((el) => el.classList.contains("font-serif"))).toBe(true);
    expect(within(footer).getByText("Acquiers l’intelligence, un livre à la fois.")).toBeInTheDocument();
    expect(within(footer).getByText(/Binah : l’intelligence qui discerne/)).toBeInTheDocument();
  });

  it("visible text never says BiShlf outside the logo", async () => {
    const { container } = await renderReader("/");
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-wordmark]").forEach((node) => node.remove());
    expect(clone.textContent).not.toMatch(/BiShlf/);
  });

  it("the search field sends the query to the search page", async () => {
    await renderReader("/");
    const field = screen.getByRole("searchbox", { name: "Rechercher un livre, un auteur, un ISBN" });
    expect(field).toHaveAttribute("name", "q");
    expect(field).toHaveAttribute("placeholder", "Que voulez-vous lire ?");
    expect(screen.getByRole("search")).toHaveAttribute("action", "/search");
    const header = screen.getByRole("banner");
    for (const name of ["Vendre", "Mon étagère", "Mon compte"]) {
      expect(within(header).getByRole("link", { name })).toBeInTheDocument();
    }
  });
});

describe("seller shell", () => {
  it("seller routes use seller nav", async () => {
    pathname.mockReturnValue("/seller/stock");
    renderWithIntl(<SellerLayout>page</SellerLayout>);
    expect(screen.getByRole("navigation", { name: "Espace vendeur" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Principale" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Navigation mobile" })).not.toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Espace vendeur, navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Étagère" })).toHaveAttribute("aria-current", "page");
  });
});
