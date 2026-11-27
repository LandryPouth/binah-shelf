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
    for (const name of ["Chercher", "Libraires", "Panier", "Moi"]) {
      expect(within(tabs).getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
  });

  it("the active tab follows the route", async () => {
    await renderReader("/books/les-impatientes");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "page");
    const main = screen.getByRole("navigation", { name: "Principale" });
    expect(within(main).getByRole("link", { name: "Livres" })).toHaveAttribute("aria-current", "page");
  });

  it("an empty cart shows no badge and says so", async () => {
    await renderReader("/");
    expect(screen.getByRole("link", { name: "Panier, aucun livre" })).toHaveAttribute("href", "/cart");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Panier" }).textContent).toBe("Panier");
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
