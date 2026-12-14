import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

  it("the search is a white island: the field, then one round submit button", () => {
    render(<TopNav {...props} />);
    const form = screen.getByRole("search");
    expect(form.firstElementChild).toBe(screen.getByRole("searchbox", { name: "Rechercher un livre" }));
    // Focused: a fine accent line and a soft halo, not a thick ring.
    expect(form).toHaveClass("glass-soft", "h-[52px]", "focus-within:ring-1", "focus-within:ring-accent/50", "focus-within:outline-accent-soft");
    expect(form.className).not.toMatch(/(^|\s)(border|ring-1)(\s|$)|bg-surface\//);
    expect(form.querySelector("kbd")).toBeNull();
    expect(within(form).getAllByRole("button")).toHaveLength(1);
    const submit = within(form).getByRole("button", { name: "Rechercher" });
    expect(submit).toHaveAttribute("type", "submit");
    expect(submit).toHaveAttribute("aria-keyshortcuts", "/");
    expect(submit).toHaveClass("size-[42px]", "rounded-full", "motion-reduce:transition-none");
  });

  it("once something is typed, a quiet cross empties the field and keeps the focus in it", () => {
    render(<TopNav {...props} />);
    const form = screen.getByRole("search");
    const field = screen.getByRole("searchbox", { name: "Rechercher un livre" });
    // Chrome's own clear button is switched off: ours replaces it.
    expect(field).toHaveClass("[&::-webkit-search-cancel-button]:appearance-none");
    expect(within(form).queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
    fireEvent.input(field, { target: { value: "Ville cruelle" } });
    const clear = within(form).getByRole("button", { name: "Effacer la recherche" });
    expect(clear).toHaveAttribute("type", "button");
    fireEvent.click(clear);
    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    expect(within(form).queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
  });

  it("at rest the button shows « / » on mist; active, the magnifier on an accent disc", () => {
    render(<TopNav {...props} />);
    const submit = screen.getByRole("button", { name: "Rechercher" });
    const slash = submit.querySelector('[data-slot="search-slash"]')!;
    const glass = submit.querySelector('[data-slot="search-glass"]')!;
    const field = screen.getByRole("searchbox", { name: "Rechercher un livre" });
    // Rest
    expect(submit).not.toHaveAttribute("data-active");
    expect(submit).toHaveClass("bg-mist", "text-muted");
    expect(submit).not.toHaveClass("bg-accent");
    expect(slash).toHaveTextContent("/");
    expect(slash).not.toHaveClass("opacity-0");
    expect(glass).toHaveClass("opacity-0", "-rotate-90", "scale-60");
    // Focused (here by the « / » shortcut)
    fireEvent.keyDown(document.body, { key: "/" });
    expect(field).toHaveFocus();
    expect(submit).toHaveAttribute("data-active");
    expect(submit).toHaveClass("bg-accent", "text-surface");
    expect(submit).not.toHaveClass("bg-mist");
    expect(slash).toHaveClass("opacity-0", "rotate-90", "scale-60");
    expect(glass).toHaveClass("opacity-100");
    expect(glass).not.toHaveClass("opacity-0");
    // Focus moving to the button keeps it active; leaving the form with no text rests it.
    act(() => submit.focus());
    expect(submit).toHaveAttribute("data-active");
    act(() => submit.blur());
    expect(submit).not.toHaveAttribute("data-active");
    // Holding text keeps it active without focus.
    fireEvent.input(field, { target: { value: "Mongo Beti" } });
    expect(submit).toHaveAttribute("data-active");
    expect(glass).toHaveClass("opacity-100");
  });

  it("is laid out in three columns on desktop, the search in the middle", () => {
    render(<TopNav {...props} />);
    const row = screen.getByRole("search").parentElement!;
    expect(row).toHaveClass("desktop:grid", "desktop:grid-cols-[minmax(0,1fr)_minmax(0,560px)_minmax(0,1fr)]");
    expect([...row.children].indexOf(screen.getByRole("search"))).toBe(1);
  });

  it("the capsule holds shelf, cart and account; the cart pill is hidden when empty", () => {
    const { rerender } = render(<TopNav {...props} />);
    const capsule = document.querySelector('[data-slot="top-nav-capsule"]')!;
    // A computer's only (decided for the human, 30/11/2026): a phone has these in the tab bar.
    expect(capsule).toHaveClass("hidden", "desktop:flex", "glass-soft");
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

  it("signed in, the account shows the reader's initials on a round avatar", () => {
    const { rerender } = render(<TopNav {...props} />);
    expect(document.querySelector('[data-slot="avatar"]')).toBeNull();
    rerender(<TopNav {...props} account={{ href: "/account", label: "Mon compte, Aïcha Ngono", initials: "AN" }} />);
    const link = screen.getByRole("link", { name: "Mon compte, Aïcha Ngono" });
    const avatar = link.querySelector('[data-slot="avatar"]');
    expect(avatar).toHaveTextContent("AN");
    expect(avatar).toHaveClass("rounded-full", "bg-sky");
    expect(link.querySelector("svg")).toBeNull();
  });

  it("« / » puts the focus in the search, unless the person is typing in a field", () => {
    render(
      <>
        <input aria-label="ailleurs" />
        <TopNav {...props} />
      </>,
    );
    const field = screen.getByRole("searchbox", { name: "Rechercher un livre" });
    fireEvent.keyDown(document.body, { key: "/" });
    expect(field).toHaveFocus();
    const other = screen.getByRole("textbox", { name: "ailleurs" });
    other.focus();
    fireEvent.keyDown(other, { key: "/" });
    expect(other).toHaveFocus();
    other.blur();
    fireEvent.keyDown(document.body, { key: "/", ctrlKey: true });
    expect(field).not.toHaveFocus();
  });

  it("Escape leaves the search and keeps what was typed", () => {
    render(<TopNav {...props} />);
    const field = screen.getByRole<HTMLInputElement>("searchbox", { name: "Rechercher un livre" });
    fireEvent.keyDown(document.body, { key: "/" });
    fireEvent.input(field, { target: { value: "Mongo Beti" } });
    expect(field).toHaveFocus();
    fireEvent.keyDown(field, { key: "Escape" });
    expect(field).not.toHaveFocus();
    expect(field.value).toBe("Mongo Beti");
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

  it("the island looks the same over the hero and elsewhere", () => {
    render(<TopNav {...props} overlay />);
    expect(screen.getByRole("search")).toHaveClass("glass-soft");
  });

  it("on the home page the bar's search waits until the hero search has gone under the bar", () => {
    const hero = document.createElement("div");
    hero.setAttribute("data-hero-search", "");
    const heroField = document.createElement("input");
    heroField.setAttribute("aria-label", "recherche du hero");
    hero.append(heroField);
    document.body.append(hero);
    render(<TopNav {...props} overlay />);
    const form = screen.getByRole("search", { hidden: true });
    expect(observed?.target).toBe(hero);
    expect(form).toHaveAttribute("aria-hidden", "true");
    expect(form).toHaveAttribute("inert");
    expect(form).toHaveClass("opacity-0", "pointer-events-none", "motion-reduce:transition-none");
    // « / » goes to the hero's search meanwhile.
    fireEvent.keyDown(document.body, { key: "/" });
    expect(heroField).toHaveFocus();
    heroField.blur();
    heroGoes(40, false);
    expect(form).not.toHaveAttribute("aria-hidden");
    expect(form).not.toHaveAttribute("inert");
    expect(form).not.toHaveClass("opacity-0");
    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("searchbox", { name: "Rechercher un livre" })).toHaveFocus();
    heroGoes(400, true);
    expect(form).toHaveAttribute("aria-hidden", "true");
  });

  it("a home page without a hero search shows the bar's search at once", () => {
    render(<TopNav {...props} overlay />);
    expect(screen.getByRole("search")).not.toHaveAttribute("aria-hidden");
  });

  it("other pages always show the bar's search, even with a hero search on the page", () => {
    const hero = document.createElement("div");
    hero.setAttribute("data-hero-search", "");
    document.body.append(hero);
    render(<TopNav {...props} />);
    expect(screen.getByRole("search")).not.toHaveAttribute("aria-hidden");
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
