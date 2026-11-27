import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SellerNav } from "./seller-nav.tsx";
import { TabBar } from "./tab-bar.tsx";
import { TopNav, type TopNavProps } from "./top-nav.tsx";

const icon = <svg aria-hidden="true" />;

describe("TabBar", () => {
  const items = [
    { key: "home", href: "/", label: "Accueil", icon },
    { key: "cart", href: "/cart", label: "Panier", icon, count: 2, countLabel: ", 2 livres" },
  ];

  it("marks only the current tab, with its signet and serif italic label", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const home = screen.getByRole("link", { name: "Accueil" });
    expect(home).toHaveAttribute("aria-current", "page");
    expect(home.querySelector("[data-signet]")).toHaveAttribute("aria-hidden", "true");
    expect(within(home).getByText("Accueil")).toHaveClass("font-serif", "italic");
    const bag = screen.getByRole("link", { name: "Panier, 2 livres" });
    expect(bag).not.toHaveAttribute("aria-current");
    expect(bag.querySelector("[data-signet]")).toBeNull();
    expect(within(bag).getByText("Panier")).not.toHaveClass("italic");
  });

  it("shows the count in an accent pill read with its label", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const pill = screen.getByRole("link", { name: "Panier, 2 livres" }).querySelector("[data-count]");
    expect(pill).toHaveTextContent("2");
    expect(pill).toHaveClass("bg-accent");
    expect(pill).toHaveAttribute("aria-hidden", "true");
  });

  it("hides the pill and its label at zero", () => {
    render(<TabBar label="Navigation mobile" items={[{ ...items[1]!, count: 0, countLabel: ", aucun livre" }]} />);
    const bag = screen.getByRole("link", { name: "Panier" });
    expect(bag.querySelector("[data-count]")).toBeNull();
  });
});

describe("SellerNav", () => {
  it("names the parcels to prepare on the current section", () => {
    render(
      <SellerNav
        home={{ href: "/seller", label: "Espace vendeur, accueil" }}
        spaceLabel="Espace vendeur"
        navLabel="Espace vendeur"
        addBook={{ href: "/seller/stock", label: "Ajouter un livre", shortLabel: "Ajouter" }}
        active="orders"
        items={[
          { key: "storefront", href: "/seller", label: "Ma vitrine" },
          { key: "orders", href: "/seller/orders", label: "Colis", count: 3, countLabel: "3 à préparer" },
        ]}
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Espace vendeur" });
    const orders = within(nav).getByRole("link", { name: "Colis 3 à préparer" });
    expect(orders).toHaveAttribute("aria-current", "page");
    expect(nav.querySelectorAll("[data-signet]")).toHaveLength(1);
    expect(within(nav).getByRole("link", { name: "Ma vitrine" })).not.toHaveAttribute("aria-current");
  });
});

describe("aria-current", () => {
  const items = [{ key: "search", href: "/search", label: "Chercher", icon }];

  it("says page on the item's own page and true on a page inside its section", () => {
    const { rerender } = render(<TabBar label="Navigation mobile" items={items} active="search" currentPath="/search" />);
    expect(screen.getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "page");
    rerender(<TabBar label="Navigation mobile" items={items} active="search" currentPath="/books/les-impatientes" />);
    expect(screen.getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "true");
  });
});

describe("SellerNav count pill", () => {
  it("shows no pill when no parcel waits", () => {
    render(
      <SellerNav
        home={{ href: "/seller", label: "Espace vendeur, accueil" }}
        spaceLabel="Espace vendeur"
        navLabel="Espace vendeur"
        addBook={{ href: "/seller/stock", label: "Ajouter un livre", shortLabel: "Ajouter" }}
        items={[{ key: "orders", href: "/seller/orders", label: "Colis", count: 0, countLabel: "aucun à préparer" }]}
      />,
    );
    const orders = within(screen.getByRole("navigation", { name: "Espace vendeur" })).getByRole("link", { name: "Colis" });
    expect(orders.querySelector('[role="img"]')).toBeNull();
    expect(orders).not.toHaveTextContent("0");
  });
});

describe("TopNav", () => {
  const props: TopNavProps = {
    home: { href: "/", label: "Binah Shelf, accueil" },
    links: [{ key: "books", href: "/search", label: "Livres" }],
    navLabel: "Principale",
    search: { action: "/search", label: "Rechercher un livre", placeholder: "Que voulez-vous lire ?", submitLabel: "Rechercher" },
    sell: { href: "/seller", label: "Vendre" },
    shelf: { href: "/shelf", label: "Mon étagère" },
    bag: { href: "/cart", label: "Mon panier, aucun livre", count: 0 },
  };

  afterEach(() => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("the search is the field alone, ended by a round accent submit button", () => {
    render(<TopNav {...props} />);
    const form = screen.getByRole("search");
    expect(form.firstElementChild).toBe(screen.getByRole("searchbox", { name: "Rechercher un livre" }));
    const submit = within(form).getByRole("button", { name: "Rechercher" });
    expect(submit).toHaveAttribute("type", "submit");
    expect(submit).toHaveClass("size-[38px]", "rounded-full", "bg-accent", "text-surface");
    expect(form.querySelectorAll("svg")).toHaveLength(1);
    // No border: a light fill, and the accent ring only on focus.
    expect(form.className).not.toMatch(/(^|\s)ring-1(\s|$)|(^|\s)border(\s|$)/);
    expect(form).toHaveClass("bg-ink/5", "focus-within:ring-accent");
  });

  it("is laid out in three columns on desktop, the search in the middle", () => {
    render(<TopNav {...props} />);
    const row = screen.getByRole("search").parentElement!;
    expect(row).toHaveClass("desktop:grid", "desktop:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)]");
    expect([...row.children].indexOf(screen.getByRole("search"))).toBe(1);
  });

  it("over the hero it has no surface until the page scrolls, then the glass comes back", () => {
    render(<TopNav {...props} overlay />);
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-over");
    expect(header).toHaveClass("bg-transparent", "border-transparent");
    expect(screen.getByRole("search")).toHaveClass("bg-surface/62");
    act(() => {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 40 });
      fireEvent.scroll(window);
    });
    expect(header).not.toHaveAttribute("data-over");
    expect(header).toHaveClass("bg-paper/75", "backdrop-blur-lg", "border-line");
    act(() => {
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      fireEvent.scroll(window);
    });
    expect(header).toHaveAttribute("data-over");
  });

  it("without overlay the bar keeps the glass at the top of the page", () => {
    render(<TopNav {...props} />);
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-over");
    expect(screen.getByRole("banner")).toHaveClass("bg-paper/75");
  });

  it("its colour change is a 300 ms transition, cut under reduced motion", () => {
    render(<TopNav {...props} overlay />);
    expect(screen.getByRole("banner")).toHaveClass("duration-300", "motion-reduce:transition-none");
  });
});
