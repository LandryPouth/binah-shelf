import { setViewport } from "@binah/ui/test/viewport";
import { act, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const pathname = vi.fn(() => "/");
let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  usePathname: () => pathname(),
  useSearchParams: () => search,
  useRouter: () => ({ refresh: vi.fn() }),
}));

// The server-only message filter (`getMessages`) is proven in client-messages.test.ts; here it passes through.
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: React.ReactNode }) => children }));

const { ReaderShell } = await import("@/components/shell/reader-shell");
// The seller layout gates by role first (role-gate.test.tsx); its frame is SellerShell.
const { SellerShell } = await import("@/components/shell/seller-shell");

const READER = { name: "Aïcha Ngono" };
const ACCOUNT = "Mon compte, Aïcha Ngono";

async function renderReader(path: string, user: { name: string } | null = READER, query = "") {
  pathname.mockReturnValue(path);
  search = new URLSearchParams(query);
  return renderWithIntl(<ReaderShell user={user}><p>page</p></ReaderShell>);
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
    expect(tabs).toHaveClass("fixed", "bottom-0", "inset-x-0");
    // The places to go; the shelf and the cart are in the top bar (owner, 01/01/2027).
    expect(within(tabs).getAllByRole("link").map((link) => link.textContent)).toEqual(["Accueil", "Chercher", "Libraires", "Moi"]);
    expect(within(tabs).getByRole("link", { name: "Accueil" })).toHaveAttribute("aria-current", "page");
    for (const name of ["Chercher", "Libraires", "Moi"]) {
      expect(within(tabs).getByRole("link", { name })).not.toHaveAttribute("aria-current");
    }
  });

  it("the active tab follows the route", async () => {
    await renderReader("/books/les-impatientes");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    // A book is inside the "Livres" section, not the search page itself: "true", not "page".
    expect(within(tabs).getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "true");
    const main = screen.getByRole("navigation", { name: "Principale" });
    expect(within(main).getByRole("link", { name: "Livres" })).toHaveAttribute("aria-current", "true");
    // The bar underlines the current item only; the tab bar stands its own book up.
    expect(within(main).getByText("Livres")).toHaveClass("bg-[length:100%_1px]");
    expect(within(main).getByText("Libraires")).toHaveClass("bg-[length:0_1px]");
    expect(main.querySelectorAll("[data-signet]")).toHaveLength(0);
    expect(tabs.querySelectorAll("[data-on]")).toHaveLength(1);
  });

  it("on the search page itself the item says page", async () => {
    await renderReader("/search");
    const main = screen.getByRole("navigation", { name: "Principale" });
    expect(within(main).getByRole("link", { name: "Livres" })).toHaveAttribute("aria-current", "page");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Chercher" })).toHaveAttribute("aria-current", "page");
  });

  it("the help page sits under « Moi », which is not its own page; the shelf under no tab: the top bar marks it", async () => {
    const view = await renderReader("/help");
    expect(within(screen.getByRole("navigation", { name: "Navigation mobile" })).getByRole("link", { name: "Moi" })).toHaveAttribute("aria-current", "true");
    view.unmount();
    await renderReader("/shelf");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(tabs.querySelectorAll("[aria-current]")).toHaveLength(0);
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Mon étagère" })).toHaveAttribute("aria-current", "page");
  });

  it.each([
    ["/cart", "Mon panier, vide"],
    ["/shelf", "Mon étagère"],
    ["/account", ACCOUNT],
  ])("desktop marks the bag, shelf and account icons on their page (%s)", async (path, name) => {
    await renderReader(path);
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    const others = ["Mon panier, vide", "Mon étagère", ACCOUNT].filter((n) => n !== name);
    for (const other of others) expect(within(header).getByRole("link", { name: other })).not.toHaveAttribute("aria-current");
  });

  it("one cart link, in the top bar, on a phone as on a computer", async () => {
    await renderReader("/");
    const carts = [...document.querySelectorAll<HTMLAnchorElement>('a[href="/cart"]')];
    expect(carts).toHaveLength(1);
    expect(screen.getByRole("banner").contains(carts[0]!)).toBe(true);
    // jsdom applies no CSS: nothing around it hides it at either width.
    expect(carts[0]!.closest(".hidden, .desktop\\:hidden, .max-desktop\\:hidden")).toBeNull();
  });

  describe("far down a page, the current tab is the way back up", () => {
    const far = () => document.documentElement.setAttribute("data-away", "");
    const tabs = (name = "Navigation mobile") => screen.getByRole("navigation", { name });

    // `BarsState` takes the attribute back when the shell unmounts.
    it("« Haut », named « Haut de page », on a reader page", async () => {
      await renderReader("/stores");
      await act(async () => far());
      expect(within(tabs()).getByRole("button", { name: "Haut de page" })).toHaveTextContent("Haut");
      expect(within(tabs()).queryByRole("link", { name: "Libraires" })).toBeNull();
    });

    it("not on the search's results, which have their own way up beside their filters", async () => {
      await renderReader("/search", READER, "q=oyono");
      await act(async () => far());
      expect(within(tabs()).queryByRole("button")).toBeNull();
      expect(within(tabs()).getByRole("link", { name: "Chercher" })).toBeInTheDocument();
    });

    it("in the seller space too", async () => {
      pathname.mockReturnValue("/seller/orders");
      renderWithIntl(<SellerShell>page</SellerShell>);
      await act(async () => far());
      expect(within(tabs("Espace vendeur, navigation mobile")).getByRole("button", { name: "Haut de page" })).toHaveTextContent("Haut");
    });
  });

  it("a skip link jumps over the navigation to the page", async () => {
    await renderReader("/");
    const skip = screen.getByRole("link", { name: "Aller au contenu" });
    expect(skip).toHaveAttribute("href", "#contenu");
    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    // First in the document, before the bar.
    expect(skip.compareDocumentPosition(screen.getByRole("banner")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each(["/", "/search"])("at the top of %s the bar is one block with the page", async (path) => {
    await renderReader(path);
    expect(screen.getByRole("banner")).toHaveAttribute("data-over");
    expect(screen.getByRole("banner")).toHaveClass("bg-transparent", "shadow-none");
  });

  it("an empty bag shows no count pill and says so", async () => {
    await renderReader("/");
    const bag = screen.getByRole("link", { name: "Mon panier, vide" });
    expect(bag).toHaveAttribute("href", "/cart");
    expect(bag.querySelector("[data-count]")).toBeNull();
  });

  it("the footer writes the name in full, with the slogan and its sub-line", async () => {
    await renderReader("/");
    const footer = screen.getByRole("contentinfo");
    // The heading of the brand block, not the "Binah Shelf" column title.
    expect(within(footer).getAllByText("Binah Shelf").some((el) => el.classList.contains("font-serif"))).toBe(true);
    expect(within(footer).getByText("Acquiers l’intelligence, un livre à la fois.")).toBeInTheDocument();
    expect(within(footer).getByText(/Binah : l’intelligence qui discerne/)).toBeInTheDocument();
  });

  it("the footer sits in the hold a page sets while it still loads content (scripting on only)", async () => {
    await renderReader("/search", READER, "q=oyono");
    const hold = screen.getByRole("contentinfo").closest('[data-slot="footer-hold"]');
    expect(hold).not.toBeNull();
    // jsdom computes neither `:has()` nor `@media (scripting)`: the rule itself is pinned
    // here, its effect in Chrome (tasks.md Result, 1440 and 390 px).
    expect(hold!.className.split(" ")).toContain("[@media(scripting:enabled)]:[body:has([data-footer-held])_&]:hidden");
  });

  it("visible text never says BiShlf outside the logo", async () => {
    const { container } = await renderReader("/");
    const clone = container.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("[data-wordmark]").forEach((node) => node.remove());
    expect(clone.textContent).not.toMatch(/BiShlf/);
  });

  it("the search field opens the panel, which sends the query to the search page", async () => {
    setViewport(1440);
    await renderReader("/");
    const header = screen.getByRole("banner");
    // A link drawn as a field (without JavaScript, the search page), with the « / » shortcut.
    const trigger = within(header).getByRole("link", { name: "Rechercher un livre, un auteur, un ISBN" });
    expect(trigger).toHaveAttribute("href", "/search");
    expect(trigger).toHaveAttribute("aria-keyshortcuts", "/");
    expect(trigger).toHaveTextContent("Que voulez-vous lire ?");
    for (const name of ["Vendre", "Mon étagère", ACCOUNT]) {
      expect(within(header).getByRole("link", { name })).toBeInTheDocument();
    }
    await userEvent.click(trigger);
    const panel = await screen.findByRole("dialog", { name: "Rechercher" });
    const field = within(panel).getByRole("combobox", { name: "Rechercher un livre, un auteur, un ISBN" });
    expect(field).toHaveAttribute("name", "q");
    expect(field).toHaveAttribute("placeholder", "Que voulez-vous lire ?");
    const form = field.closest("form")!;
    expect(form).toHaveAttribute("action", "/search");
    expect(within(form).getByRole("button", { name: "Rechercher" })).toHaveAttribute("type", "submit");
  });

  it("signed in, the account icon is the reader's initials and leads to the account", async () => {
    await renderReader("/");
    const account = within(screen.getByRole("banner")).getByRole("link", { name: ACCOUNT });
    expect(account).toHaveAttribute("href", "/account");
    expect(account).toHaveTextContent("AN");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Moi" })).toHaveAttribute("href", "/account");
  });

  it("signed out, the account icon and « Moi » open the sign-in modal over the page", async () => {
    await renderReader("/", null);
    const signIn = within(screen.getByRole("banner")).getByRole("link", { name: "Se connecter" });
    expect(signIn).toHaveAttribute("href", "/?modal=login");
    expect(signIn.querySelector('[data-slot="avatar"]')).toBeNull();
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Moi" })).toHaveAttribute("href", "/?modal=login");
  });

  it("signing in from a search keeps the query under the modal and after it", async () => {
    await renderReader("/search", null, "q=amal");
    const signIn = within(screen.getByRole("banner")).getByRole("link", { name: "Se connecter" });
    expect(signIn).toHaveAttribute("href", "/search?q=amal&modal=login");
    const tabs = screen.getByRole("navigation", { name: "Navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Moi" })).toHaveAttribute("href", "/search?q=amal&modal=login");
  });
});

describe("seller shell", () => {
  it("seller routes use seller nav", async () => {
    pathname.mockReturnValue("/seller/books");
    renderWithIntl(<SellerShell>page</SellerShell>);
    expect(screen.getByRole("navigation", { name: "Espace vendeur" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Principale" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Navigation mobile" })).not.toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Espace vendeur, navigation mobile" });
    expect(within(tabs).getByRole("link", { name: "Livres" })).toHaveAttribute("aria-current", "page");
    // « Mes livres » lives at /seller/books (story 04-06).
    expect(within(tabs).getByRole("link", { name: "Livres" })).toHaveAttribute("href", "/seller/books");
    expect(screen.getByRole("link", { name: "Aller au contenu" })).toHaveAttribute("href", "#contenu");
  });
});
