import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SellerNav } from "./seller-nav.tsx";
import { TabBar } from "./tab-bar.tsx";

const icon = <svg aria-hidden="true" />;

describe("TabBar", () => {
  const items = [
    { key: "home", href: "/", label: "Accueil", icon },
    { key: "cart", href: "/cart", label: "Sac", icon, count: 2, countLabel: ", 2 livres" },
  ];

  it("marks only the current tab, with its signet and serif italic label", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const home = screen.getByRole("link", { name: "Accueil" });
    expect(home).toHaveAttribute("aria-current", "page");
    expect(home.querySelector("[data-signet]")).toHaveAttribute("aria-hidden", "true");
    expect(within(home).getByText("Accueil")).toHaveClass("font-serif", "italic");
    const bag = screen.getByRole("link", { name: "Sac, 2 livres" });
    expect(bag).not.toHaveAttribute("aria-current");
    expect(bag.querySelector("[data-signet]")).toBeNull();
    expect(within(bag).getByText("Sac")).not.toHaveClass("italic");
  });

  it("shows the count in an accent pill read with its label", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const pill = screen.getByRole("link", { name: "Sac, 2 livres" }).querySelector("[data-count]");
    expect(pill).toHaveTextContent("2");
    expect(pill).toHaveClass("bg-accent");
    expect(pill).toHaveAttribute("aria-hidden", "true");
  });

  it("hides the pill and its label at zero", () => {
    render(<TabBar label="Navigation mobile" items={[{ ...items[1]!, count: 0, countLabel: ", aucun livre" }]} />);
    const bag = screen.getByRole("link", { name: "Sac" });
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
