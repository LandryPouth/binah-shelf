import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "../test/viewport.ts";
import { BarsState } from "../hooks/use-bars.ts";
import { BackToTop } from "./back-to-top.tsx";
import { SellerNav } from "./seller-nav.tsx";
import { TabBar } from "./tab-bar.tsx";
import { TopNav, type TopNavProps } from "./top-nav.tsx";

const icon = <svg aria-hidden="true" />;

/** A scroll to `y`, once `BarsState` has read it (its listener waits for the next frame). */
async function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  await act(async () => {
    fireEvent.scroll(window);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
}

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

  it("a tab with `onOpen` opens its dialog instead of its page; a modified click still opens the page", () => {
    const onOpen = vi.fn();
    render(<TabBar label="Navigation mobile" items={[...items, { key: "search", href: "/search", label: "Chercher", icon, onOpen }]} active="home" />);
    const tab = screen.getByRole("link", { name: "Chercher" });
    expect(tab).toHaveAttribute("href", "/search");
    expect(tab).toHaveAttribute("aria-haspopup", "dialog");
    // The page's document listeners (the app's top loading bar) never see a click that does not
    // navigate (story 16-02): nothing would finish what they start.
    const seen = vi.fn();
    document.addEventListener("click", seen);
    expect(fireEvent.click(tab)).toBe(false); // default prevented: no navigation
    document.removeEventListener("click", seen);
    expect(seen).not.toHaveBeenCalled();
    expect(onOpen).toHaveBeenCalledOnce();
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    fireEvent.click(tab, { ctrlKey: true });
    document.removeEventListener("click", stay);
    expect(onOpen).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Accueil" })).not.toHaveAttribute("aria-haspopup");
  });

  it("is a floating glass pill on a phone, phone-wide at most, that steps aside under the footer", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const dock = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(dock).toHaveClass(
      "fixed",
      "inset-x-4",
      "bottom-[calc(1rem+env(safe-area-inset-bottom))]",
      "mx-auto",
      "max-w-[420px]",
      "h-[68px]",
      "px-3",
      "py-1.5",
      "overflow-hidden",
      "rounded-full",
      "glass",
      "desktop:hidden",
      "[html[data-footer-on]_&]:translate-y-[calc(100%+2rem+env(safe-area-inset-bottom))]",
      "[html[data-footer-on]_&]:focus-within:translate-y-0",
    );
    expect(dock).not.toHaveClass("rounded-dialog");
    for (const link of within(dock).getAllByRole("link")) expect(link).toHaveClass("rounded-full");
    // The signet hangs from the dock's top edge (6 px above its item), short enough to stop above the icon.
    expect(screen.getByRole("link", { name: "Accueil" }).querySelector("[data-signet]")).toHaveClass("-top-1.5", "h-[13px]", "w-2", "animate-bs-signet");
  });

  it("steps aside while the reader goes down a page, springs back, and fades instead with less motion (story 06-02)", () => {
    render(<TabBar label="Navigation mobile" items={items} active="home" />);
    const dock = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(dock).toHaveClass(
      "[html[data-bars-hidden]_&]:translate-y-[calc(100%+2rem+env(safe-area-inset-bottom))]",
      // A focus inside brings it back, chained to the state so it outranks it.
      "[html[data-bars-hidden]_&]:focus-within:translate-y-0",
      "duration-[260ms]",
      "ease-in",
      "[html:not([data-bars-hidden]):not([data-footer-on])_&]:ease-(--ease-spring)",
      "motion-reduce:[html[data-bars-hidden]_&]:translate-y-0",
      "motion-reduce:[html[data-bars-hidden]_&]:opacity-0",
      // Faded in place, it takes no tap meant for the page under it; a focus inside gives it back
      // (review 06-02 round 2; checked for real at 390 px with reduced motion, see the story's Result).
      "motion-reduce:[html[data-bars-hidden]_&]:pointer-events-none",
      "motion-reduce:[html[data-bars-hidden]_&]:focus-within:pointer-events-auto",
    );
    // Not `invisible`: a hidden tab must still take the focus that brings the bar back (the
    // focus return itself is CSS, checked in cdt: see the story's Result).
    expect(dock.className).not.toMatch(/data-bars-hidden\]_&\]:invisible/);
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
    search: { action: "/search", label: "Rechercher un livre", placeholder: "Que voulez-vous lire ?", submitLabel: "Rechercher", clearLabel: "Effacer la recherche" },
    sell: { href: "/seller", label: "Vendre" },
    shelf: { href: "/shelf", label: "Mon étagère" },
    cart: { href: "/cart", label: "Mon panier, vide", count: 0 },
    account: { href: "/account", label: "Mon compte" },
  };

  // jsdom has no IntersectionObserver: a controllable one stands in for it.
  let observed: { callback: IntersectionObserverCallback; target?: Element } | undefined;
  class FakeObserver {
    constructor(callback: IntersectionObserverCallback) {
      observed = { callback };
    }
    observe(target: Element) {
      observed!.target = target;
    }
    disconnect() {}
  }
  const heroGoes = (bottom: number, isIntersecting: boolean) =>
    act(() => {
      observed!.callback(
        [{ isIntersecting, boundingClientRect: { bottom } } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

  beforeEach(() => {
    observed = undefined;
    vi.stubGlobal("IntersectionObserver", FakeObserver);
  });

  afterEach(() => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    vi.unstubAllGlobals();
    document.querySelectorAll("[data-hero-search]").forEach((n) => n.remove());
  });

  /** The bar's search: a link drawn as a field, which opens the search panel. */
  const trigger = () => document.querySelector<HTMLElement>('[data-slot="top-nav-search"]')!;

  it("the search is a quiet field that says what to type and the « / » shortcut, never a second real field", () => {
    render(<TopNav {...props} />);
    const field = screen.getByRole("link", { name: "Rechercher un livre" });
    expect(field).toBe(trigger());
    // Without JavaScript it is still the search page.
    expect(field).toHaveAttribute("href", "/search");
    expect(field).toHaveAttribute("aria-keyshortcuts", "/");
    expect(field).toHaveTextContent("Que voulez-vous lire ?");
    expect(field).toHaveClass("h-11", "rounded-full", "bg-mist/70", "motion-reduce:transition-none");
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("on a page of results the field says what was searched, to the eye and to a screen reader", () => {
    render(<TopNav {...props} search={{ ...props.search, value: "Ville cruelle" }} />);
    const field = screen.getByRole("link", { name: "Rechercher un livre : Ville cruelle" });
    expect(field).toHaveTextContent("Ville cruelle");
    expect(field).not.toHaveTextContent("Que voulez-vous lire ?");
  });

  it("the page's own link is in ink on a fine line, the others in grey", () => {
    render(<TopNav {...props} links={[...props.links, { key: "shops", href: "/stores", label: "Libraires" }]} active="books" />);
    const here = screen.getByRole("link", { name: "Livres" });
    const other = screen.getByRole("link", { name: "Libraires" });
    expect(here).toHaveAttribute("aria-current", "page");
    expect(here).toHaveClass("text-muted", "aria-[current]:text-ink");
    expect(within(here).getByText("Livres")).toHaveClass("bg-[length:100%_1px]");
    expect(other).not.toHaveAttribute("aria-current");
    expect(within(other).getByText("Libraires")).toHaveClass("bg-[length:0_1px]");
    // « Vendre » stands with them, so everything one can go to is read in one place.
    const nav = screen.getByRole("navigation", { name: "Principale" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Livres", "Libraires", "Vendre"]);
  });

  it("is laid out in three columns on desktop, the search in the middle", () => {
    render(<TopNav {...props} />);
    const row = trigger().parentElement!;
    expect(row).toHaveClass("desktop:grid", "desktop:grid-cols-[minmax(max-content,1fr)_minmax(0,460px)_minmax(max-content,1fr)]");
    expect([...row.children].indexOf(trigger())).toBe(1);
  });

  it("the capsule holds shelf, cart and account; the cart pill is hidden when empty", () => {
    const { rerender } = render(<TopNav {...props} />);
    const capsule = document.querySelector('[data-slot="top-nav-capsule"]')!;
    // A computer's only (decided for the human, 30/11/2026): a phone has these in the tab bar.
    expect(capsule).toHaveClass("hidden", "desktop:flex");
    expect(within(capsule as HTMLElement).getAllByRole("link").map((a) => a.getAttribute("aria-label"))).toEqual([
      "Mon étagère",
      "Mon panier, vide",
      "Mon compte",
    ]);
    expect(screen.getByRole("link", { name: "Mon panier, vide" }).querySelector("[data-count]")).toBeNull();
    rerender(<TopNav {...props} cart={{ href: "/cart", label: "Mon panier, 2 livres", count: 2 }} />);
    const pill = screen.getByRole("link", { name: "Mon panier, 2 livres" }).querySelector("[data-count]");
    expect(pill).toHaveTextContent("2");
    expect(pill).toHaveClass("bg-accent", "font-serif");
    expect(pill).toHaveAttribute("aria-hidden", "true");
  });

  it("one cart per width: on a phone the bar keeps the logo and the search icon only, the cart is the tab bar's", () => {
    render(<TopNav {...props} />);
    const bar = document.querySelector('[data-slot="top-nav"]') as HTMLElement;
    const links = within(bar).getAllByRole("link", { hidden: true });
    // jsdom applies no CSS: read the classes, `hidden` up to `desktop:` on a phone, `desktop:hidden` on a computer.
    const onPhone = links.filter((link) => !link.closest(".hidden")).map((link) => link.getAttribute("aria-label") ?? link.textContent);
    const onComputer = links.filter((link) => !link.closest(".desktop\\:hidden")).map((link) => link.getAttribute("aria-label") ?? link.textContent);
    expect(onPhone).toEqual(["Binah Shelf, accueil", "Rechercher"]);
    expect(onComputer.filter((name) => name?.startsWith("Mon panier"))).toEqual(["Mon panier, vide"]);
    expect(onComputer).not.toContain("Rechercher");
    expect(onPhone).not.toContain("Rechercher un livre");
  });

  it("steps aside while the reader goes down, comes back on focus, and leaves its shadow to the search's band (story 06-02)", () => {
    render(<TopNav {...props} />);
    const bar = document.querySelector('[data-slot="top-nav"]') as HTMLElement;
    expect(bar).toHaveClass(
      "[html[data-bars-hidden]_&]:-translate-y-full",
      "[html[data-bars-hidden]_&]:focus-within:translate-y-0",
      "duration-300",
      "ease-out",
      "[html:has([data-slot=search-band])_&]:shadow-none",
    );
  });

  it("signed in, the account shows the reader's initials on a round avatar; signed out, its name on a dark button", () => {
    const { rerender } = render(<TopNav {...props} account={{ href: "/login", label: "Se connecter" }} />);
    expect(document.querySelector('[data-slot="avatar"]')).toBeNull();
    const signIn = screen.getByRole("link", { name: "Se connecter" });
    expect(signIn).toHaveClass("wide:bg-ink", "wide:text-paper");
    expect(signIn).toHaveTextContent("Se connecter");
    rerender(<TopNav {...props} account={{ href: "/account", label: "Mon compte, Aïcha Ngono", initials: "AN" }} />);
    const link = screen.getByRole("link", { name: "Mon compte, Aïcha Ngono" });
    const avatar = link.querySelector('[data-slot="avatar"]');
    expect(avatar).toHaveTextContent("AN");
    expect(avatar).toHaveClass("rounded-full", "bg-sky");
    expect(link.querySelector("svg")).toBeNull();
    expect(link).not.toHaveClass("wide:bg-ink");
  });

  const live = {
    read: () => null,
    fetch: vi.fn(),
    resultsHref: () => "/search",
    navigate: vi.fn(),
    labels: {} as never,
  };

  it("« / » opens the search panel with its field focused, unless the person is typing in a field; Escape closes it", async () => {
    setViewport(1440);
    render(
      <>
        <input aria-label="ailleurs" />
        <TopNav {...props} search={{ ...props.search, live }} />
      </>,
    );
    const other = screen.getByRole("textbox", { name: "ailleurs" });
    other.focus();
    fireEvent.keyDown(other, { key: "/" });
    other.blur();
    fireEvent.keyDown(document.body, { key: "/", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(document.body, { key: "/" });
    const panel = await screen.findByRole("dialog", { name: "Rechercher" });
    const field = within(panel).getByRole("combobox", { name: "Rechercher un livre" });
    await waitFor(() => expect(field).toHaveFocus());
    fireEvent.keyDown(field, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")?.getAttribute("data-state") ?? "closed").toBe("closed"));
  });


  it("over the hero it has no surface until the page scrolls, then the glass comes back", async () => {
    render(
      <>
        <BarsState />
        <TopNav {...props} overlay />
      </>,
    );
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-over");
    expect(header).toHaveClass("bg-transparent", "shadow-none");
    await scrollTo(40);
    expect(header).not.toHaveAttribute("data-over");
    expect(header).toHaveClass("glass-bar");
    await scrollTo(0);
    expect(header).toHaveAttribute("data-over");
  });

  it("the bar is the same over the hero and elsewhere: the same words, on no island", () => {
    const shelfAndCart = { shelf: { ...props.shelf, text: "Mon étagère" }, cart: { ...props.cart, text: "Panier" } };
    const look = () =>
      [...document.querySelectorAll('[data-slot="top-nav"] nav a, [data-slot="top-nav-capsule"], [data-slot="top-nav-capsule"] a')].map((n) => n.className);
    const { unmount } = render(<TopNav {...props} {...shelfAndCart} overlay />);
    const over = look();
    expect(over.join(" ")).not.toContain("glass");
    expect(screen.getByRole("link", { name: "Mon panier, vide" })).toHaveTextContent("Panier");
    unmount();
    render(<TopNav {...props} {...shelfAndCart} />);
    expect(look()).toEqual(over);
  });

  it("on the home page the bar's search waits until the hero search has gone under the bar", () => {
    const hero = document.createElement("div");
    hero.setAttribute("data-hero-search", "");
    document.body.append(hero);
    render(<TopNav {...props} overlay />);
    const form = trigger();
    expect(observed?.target).toBe(hero);
    expect(form).toHaveAttribute("aria-hidden", "true");
    expect(form).toHaveAttribute("inert");
    expect(form).toHaveClass("opacity-0", "pointer-events-none", "motion-reduce:transition-none");
    heroGoes(40, false);
    expect(form).not.toHaveAttribute("aria-hidden");
    expect(form).not.toHaveAttribute("inert");
    expect(form).not.toHaveClass("opacity-0");
    heroGoes(400, true);
    expect(form).toHaveAttribute("aria-hidden", "true");
  });

  it("a hero search that arrives after the bar, or replaces another, hides the bar's search too (owner's report of 01/01/2027)", async () => {
    const heroSearch = () => {
      const hero = document.createElement("div");
      hero.setAttribute("data-hero-search", "");
      return hero;
    };
    render(<TopNav {...props} overlay />);
    const form = trigger();
    expect(form).not.toHaveAttribute("aria-hidden");
    const first = heroSearch();
    document.body.append(first);
    await waitFor(() => expect(form).toHaveAttribute("aria-hidden", "true"));
    expect(observed?.target).toBe(first);
    const second = heroSearch();
    first.replaceWith(second);
    await waitFor(() => expect(observed?.target).toBe(second));
    expect(form).toHaveAttribute("aria-hidden", "true");
    second.remove();
    await waitFor(() => expect(form).not.toHaveAttribute("aria-hidden"));
  });

  it("a home page without a hero search shows the bar's search at once", () => {
    render(<TopNav {...props} overlay />);
    expect(trigger()).not.toHaveAttribute("aria-hidden");
  });

  it("other pages always show the bar's search, even with a hero search on the page", () => {
    const hero = document.createElement("div");
    hero.setAttribute("data-hero-search", "");
    document.body.append(hero);
    render(<TopNav {...props} />);
    expect(trigger()).not.toHaveAttribute("aria-hidden");
    expect(observed).toBeUndefined();
  });

  it("without overlay too, the bar is one block with the page at its top, glass once it scrolls", async () => {
    render(
      <>
        <BarsState />
        <TopNav {...props} />
      </>,
    );
    const header = screen.getByRole("banner");
    expect(header).toHaveAttribute("data-over");
    expect(header).toHaveClass("bg-transparent", "shadow-none");
    await scrollTo(40);
    expect(header).not.toHaveAttribute("data-over");
    expect(header).toHaveClass("glass-bar");
    await scrollTo(0);
  });

  it("the seller bar follows the same rule", () => {
    render(
      <SellerNav
        home={{ href: "/seller", label: "Espace vendeur, accueil" }}
        spaceLabel="Espace vendeur"
        navLabel="Espace vendeur"
        addBook={{ href: "/seller/stock", label: "Ajouter un livre", shortLabel: "Ajouter" }}
        items={[{ key: "storefront", href: "/seller", label: "Ma vitrine" }]}
      />,
    );
    expect(screen.getByRole("banner")).toHaveAttribute("data-over");
  });

  it("its colour change is a 300 ms transition; with less motion it only fades, out of reach while faded", () => {
    render(<TopNav {...props} overlay />);
    const header = screen.getByRole("banner");
    expect(header).toHaveClass(
      "duration-300",
      // Like the tab bar: no slide, a 150 ms fade in place, no tap while faded, back on focus
      // (review 06-02 round 2).
      "motion-reduce:transition-opacity",
      "motion-reduce:duration-150",
      "motion-reduce:[html[data-bars-hidden]_&]:translate-y-0",
      "motion-reduce:[html[data-bars-hidden]_&]:opacity-0",
      "motion-reduce:[html[data-bars-hidden]_&]:pointer-events-none",
      "motion-reduce:[html[data-bars-hidden]_&]:focus-within:opacity-100",
      "motion-reduce:[html[data-bars-hidden]_&]:focus-within:pointer-events-auto",
    );
  });

  it("listens to the page's scroll once, however many bars read it (review 06-02 round 2)", async () => {
    const listen = vi.spyOn(window, "addEventListener");
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    render(
      <>
        <BarsState />
        <TopNav {...props} />
        <BackToTop label="Haut de page" />
      </>,
    );
    expect(listen.mock.calls.filter(([type]) => type === "scroll")).toHaveLength(1);
    listen.mockRestore();
    // The nav's glass and the pill follow the attributes `BarsState` writes, in the same frame.
    await scrollTo(1300);
    expect(screen.getByRole("banner")).not.toHaveAttribute("data-over");
    expect(screen.getByRole("button", { name: "Haut de page" })).toHaveAttribute("data-away");
    await scrollTo(0);
    expect(screen.getByRole("banner")).toHaveAttribute("data-over");
    expect(screen.getByRole("button", { name: "Haut de page", hidden: true })).not.toHaveAttribute("data-away");
  });
});
