import type { Cart, CartLine } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const getSessionUser = vi.fn<() => Promise<unknown>>();
const requireRole = vi.fn<() => Promise<unknown>>();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser(), requireRole: () => requireRole() }));
const readCartCount = vi.fn<() => Promise<number | null>>();
vi.mock("@/lib/cart-count-server", () => ({ readCartCount: () => readCartCount() }));

const { AddToCart } = await import("@/components/cart/add-to-cart");
const { CartView } = await import("@/components/cart/cart-view");
const { ReaderTopNav } = await import("@/components/shell/reader-navigation");
const { resetCartCount } = await import("@/lib/cart-count");
const { resetShelfSync, keptState } = await import("@/lib/shelf-sync");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");
const { default: ReaderLayout } = await import("@/app/[locale]/(reader)/layout");
const { RoleSection } = await import("@/components/auth/role-section");

/** As the browser gets it: only the segment's message groups, so a missing one shows. */
function renderSegment(segment: keyof typeof CLIENT_NAMESPACES, ui: ReactElement, locale: "fr" | "en" = "fr") {
  const onError = vi.fn();
  const result = render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(locale === "en" ? english : messages, CLIENT_NAMESPACES[segment])} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}

const fetchMock = vi.fn<typeof fetch>();
const urlOf = (input: Parameters<typeof fetch>[0]) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** A fetch answer the test settles when it wants: the request stays « on its way » until then. */
function deferred() {
  let settle!: (res: Response) => void;
  const promise = new Promise<Response>((resolve) => (settle = resolve));
  return { promise, settle };
}

const STORE = { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" as const };
const SHOP = { href: "/stores/page-237", where: "Bastos, Yaoundé" };
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function line(n: number, title: string, quantity: number, available: number, state: CartLine["state"], priceXaf = 6500): CartLine {
  return {
    copy: {
      listingId: id(n),
      book: { slug: `livre-${n}`, title, author: "Djaïli Amadou Amal" },
      store: state === "WITHDRAWN" ? null : { slug: STORE.slug, name: STORE.name, district: STORE.district },
      condition: "NEW",
      photoUrl: null,
      photoIsCover: false,
      priceXaf,
      inStock: state === "OK" || state === "LOW",
      withdrawn: state === "WITHDRAWN",
      language: "fr",
    },
    quantity,
    available,
    state,
  };
}

function cartOf(items: CartLine[], extra: Partial<Cart> = {}): Cart {
  return {
    store: STORE,
    items,
    booksXaf: items.reduce((sum, item) => sum + item.copy.priceXaf * item.quantity, 0),
    // No service fee here (story 08-03 is tested in cart.test.tsx).
    serviceFeeXaf: 0,
    totalBeforeDeliveryXaf: items.reduce((sum, item) => sum + item.copy.priceXaf * item.quantity, 0),
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    suggestions: [],
    ...extra,
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  toast.error.mockReset();
  toast.success.mockReset();
  push.mockReset();
  refresh.mockReset();
  resetCartCount();
  resetShelfSync();
});

describe("/cart (story 07-02): the stepper", () => {
  it("stepper: + stops at available, one request at a time, the last quantity sent once", async () => {
    const first = deferred();
    fetchMock.mockReturnValueOnce(first.promise).mockResolvedValueOnce(json(200, cartOf([line(1, "Les Impatientes", 3, 3, "OK")])));
    renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 1, 3, "OK")])} shop={SHOP} />);
    const more = screen.getByRole("button", { name: "Un exemplaire de plus de « Les Impatientes »" });
    const less = screen.getByRole("button", { name: "Un exemplaire de moins de « Les Impatientes »" });
    expect(less).toBeDisabled();

    fireEvent.click(more);
    fireEvent.click(more);
    // 3 of 3: + stops there.
    expect(more).toBeDisabled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ quantity: 2 });

    await act(async () => first.settle(json(200, cartOf([line(1, "Les Impatientes", 2, 3, "OK")]))));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [input, init] = fetchMock.mock.calls[1]!;
    expect(urlOf(input)).toBe(`/api/v1/cart/items/${id(1)}`);
    expect(init).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 3 }) });
    // The summary is the API's last answer: 3 books, 19 500 F.
    await waitFor(() => expect(screen.getByRole("complementary")).toHaveTextContent("3 livres"));
    expect(screen.getByRole("complementary")).toHaveTextContent("19 500 F");
    expect(refresh).toHaveBeenCalled();
  });

  it("a quantity the shop no longer has: its code's sentence with what is left (story 12-02), and the stepper back to the last saved", async () => {
    const message = "La boutique n'en a que 1 pour l'instant.";
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "QUANTITY_UNAVAILABLE", message, details: { available: 1 }, requestId: "r" } }));
    const { container } = renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 1, 3, "OK")])} shop={SHOP} />);
    fireEvent.click(screen.getByRole("button", { name: "Un exemplaire de plus de « Les Impatientes »" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("La boutique n’en a que 1 pour l’instant."));
    expect(toast.error).not.toHaveBeenCalledWith(message);
    expect(container.querySelector("[data-slot=line-quantity]")).toHaveTextContent("1");
  });
});

describe("/cart (story 07-02): no order while a change is on its way (review 2)", () => {
  const orderButtons = () => [screen.getByRole("button", { name: "Passer la commande" }), screen.getByRole("button", { name: "Commander" })];

  it("a quantity on its way: both order buttons wait for its answer, « Retirer » too", async () => {
    const put = deferred();
    fetchMock.mockReturnValueOnce(put.promise);
    renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 2, 3, "OK")])} shop={SHOP} />);
    for (const button of orderButtons()) expect(button).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Un exemplaire de plus de « Les Impatientes »" }));
    for (const button of orderButtons()) expect(button).toBeDisabled();
    expect(screen.getByRole("button", { name: "Retirer « Les Impatientes » du panier" })).toBeDisabled();

    await act(async () => put.settle(json(200, cartOf([line(1, "Les Impatientes", 3, 3, "OK")]))));
    await waitFor(() => expectAllEnabled(orderButtons()));
    expect(screen.getByRole("button", { name: "Retirer « Les Impatientes » du panier" })).toBeEnabled();
    expect(screen.getByRole("complementary")).toHaveTextContent("3 livres");
  });

  it("a removal on its way: both order buttons wait for its answer", async () => {
    const removal = deferred();
    fetchMock.mockReturnValueOnce(removal.promise).mockResolvedValueOnce(json(200, cartOf([line(1, "Les Impatientes", 1, 3, "OK")])));
    const items = [line(1, "Les Impatientes", 1, 3, "OK"), line(2, "Petit Pays", 1, 2, "OK", 5500)];
    renderSegment("cart", <CartView cart={cartOf(items)} shop={SHOP} />);

    fireEvent.click(screen.getByRole("button", { name: "Retirer « Petit Pays » du panier" }));
    for (const button of orderButtons()) expect(button).toBeDisabled();

    await act(async () => removal.settle(new Response(null, { status: 204 })));
    await waitFor(() => expectAllEnabled(orderButtons()));
  });

  it("a removal on its way: the line's − and + wait too, so no late PUT brings it back (review 3)", async () => {
    const removal = deferred();
    fetchMock.mockReturnValueOnce(removal.promise).mockResolvedValueOnce(json(200, cartOf([line(1, "Les Impatientes", 1, 3, "OK")])));
    const items = [line(1, "Les Impatientes", 1, 3, "OK"), line(2, "Petit Pays", 2, 3, "OK", 5500)];
    renderSegment("cart", <CartView cart={cartOf(items)} shop={SHOP} />);
    const more = screen.getByRole("button", { name: "Un exemplaire de plus de « Petit Pays »" });
    const less = screen.getByRole("button", { name: "Un exemplaire de moins de « Petit Pays »" });
    expect(more).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Retirer « Petit Pays » du panier" }));
    expect(more).toBeDisabled();
    expect(less).toBeDisabled();
    fireEvent.click(more);
    // Only the DELETE went out: no PUT for « Petit Pays ».
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "DELETE" });

    await act(async () => removal.settle(new Response(null, { status: 204 })));
    await waitFor(() => expectAllEnabled(orderButtons()));
  });

  it("a suggestion on its way: both order buttons wait for its answer (review 3)", async () => {
    const put = deferred();
    fetchMock.mockReturnValueOnce(put.promise);
    const suggestion = line(5, "Munyal", 1, 1, "OK", 6000).copy;
    renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 1, 3, "OK")], { suggestions: [suggestion] })} shop={SHOP} />);
    for (const button of orderButtons()) expect(button).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /^Ajouter « Munyal » au panier/ }));
    for (const button of orderButtons()) expect(button).toBeDisabled();

    await act(async () => put.settle(json(200, cartOf([line(1, "Les Impatientes", 1, 3, "OK"), line(5, "Munyal", 1, 1, "OK", 6000)]))));
    await waitFor(() => expectAllEnabled(orderButtons()));
    expect(screen.getByRole("complementary")).toHaveTextContent("2 livres");
  });
});

function expectAllEnabled(buttons: HTMLElement[]) {
  for (const button of buttons) expect(button).toBeEnabled();
}

describe("/cart (story 07-02): lines that cannot be ordered", () => {
  it("sold-out line dimmed, order disabled", async () => {
    const items = [line(1, "Les Impatientes", 1, 3, "OK"), line(2, "Petit Pays", 1, 0, "SOLD_OUT", 5500)];
    renderSegment("cart", <CartView cart={cartOf(items)} shop={SHOP} />);
    const rows = within(screen.getByRole("list", { name: "Les livres de votre panier" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("3 en stock");
    expect(rows[1]).toHaveAttribute("data-state", "SOLD_OUT");
    expect(rows[1]).toHaveTextContent("Plus en stock");
    // Only « Retirer » on the sold-out line: no stepper.
    expect(within(rows[1]!).queryByRole("button", { name: /Un exemplaire de plus/ })).toBeNull();
    expect(within(rows[1]!).getByRole("button", { name: "Retirer « Petit Pays » du panier" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Passer la commande" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Commander" })).toBeDisabled();
    expect(screen.getByText("Retirez d’abord les livres qui ne sont plus en stock.")).toBeInTheDocument();

    // Removed: the order is possible again.
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(json(200, cartOf([items[0]!])));
    fireEvent.click(within(rows[1]!).getByRole("button", { name: "Retirer « Petit Pays » du panier" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Passer la commande" })).toBeEnabled());
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe(`/api/v1/cart/items/${id(2)}`);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "DELETE" });
  });

  it("a withdrawn line (shop no longer approved, copy taken back): dimmed, « Plus disponible », only « Retirer » (review 3)", () => {
    const items = [line(1, "Les Impatientes", 1, 3, "OK"), line(2, "Petit Pays", 1, 0, "WITHDRAWN", 5500)];
    renderSegment("cart", <CartView cart={cartOf(items)} shop={SHOP} />);
    const rows = within(screen.getByRole("list", { name: "Les livres de votre panier" })).getAllByRole("listitem");
    expect(rows[1]).toHaveAttribute("data-state", "WITHDRAWN");
    expect(rows[1]).toHaveTextContent("Plus disponible");
    expect(rows[1]!.querySelector(".opacity-50")).not.toBeNull();
    expect(within(rows[1]!).queryByRole("button", { name: /Un exemplaire de (plus|moins)/ })).toBeNull();
    expect(within(rows[1]!).getByRole("button", { name: "Retirer « Petit Pays » du panier" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Passer la commande" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Commander" })).toBeDisabled();
  });

  it("a line asking more than available says « Plus que 1 en stock » and blocks the order until lowered", () => {
    renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 2, 1, "LOW")])} shop={SHOP} />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Plus que 1 en stock");
    expect(screen.getByRole("button", { name: "Un exemplaire de plus de « Les Impatientes »" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Un exemplaire de moins de « Les Impatientes »" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Passer la commande" })).toBeDisabled();
    expect(screen.getByText("Baissez d’abord la quantité : la boutique n’en a plus autant.")).toBeInTheDocument();
  });

  it("a line of 3 with 1 left: one − asks for 1, never 2, and the order is possible again (review 1)", async () => {
    fetchMock.mockResolvedValueOnce(json(200, cartOf([line(1, "Les Impatientes", 1, 1, "OK")])));
    renderSegment("cart", <CartView cart={cartOf([line(1, "Les Impatientes", 3, 1, "LOW")])} shop={SHOP} />);
    expect(screen.getByRole("button", { name: "Passer la commande" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Un exemplaire de moins de « Les Impatientes »" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Passer la commande" })).toBeEnabled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe(`/api/v1/cart/items/${id(1)}`);
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 1 }) });
    expect(screen.queryByText("Baissez d’abord la quantité : la boutique n’en a plus autant.")).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("/cart (story 07-02): « Aussi chez », the empty cart", () => {
  it("« Aussi chez Page 237 »: the API's suggestions, « + Ajouter » puts one and the summary follows", async () => {
    const suggestion = line(5, "Munyal", 1, 1, "OK", 6000).copy;
    const cart = cartOf([line(1, "Les Impatientes", 1, 3, "OK")], { suggestions: [suggestion] });
    fetchMock.mockResolvedValueOnce(json(200, cartOf([line(1, "Les Impatientes", 1, 3, "OK"), line(5, "Munyal", 1, 1, "OK", 6000)])));
    renderSegment("cart", <CartView cart={cart} shop={SHOP} />);
    expect(screen.getByRole("heading", { name: "Aussi chez Page 237" })).toBeInTheDocument();
    expect(screen.getByText("Même colis, même livraison.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Ajouter « Munyal » au panier, 6\s000\sF$/ }));
    await waitFor(() => expect(screen.getByRole("complementary")).toHaveTextContent("2 livres"));
    expect(screen.getByRole("complementary")).toHaveTextContent("12 500 F");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 1 }) });
    // The API's answer has no suggestion left: no empty row.
    expect(screen.queryByRole("heading", { name: "Aussi chez Page 237" })).toBeNull();
  });

  it("empty cart fills the page", () => {
    const { container } = renderSegment("cart", <CartView cart={cartOf([])} shop={null} />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre panier attend son premier livre." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
    expect(container.querySelector("[data-page-state]")).not.toBeNull();
  });
});

describe("the bag's count (story 07-02)", () => {
  it("any page: the reader layout reads the real count, the top bar's bag shows it at both widths", async () => {
    getSessionUser.mockResolvedValueOnce({ id: "u1", name: "Aïcha Bello", email: "a@example.com", role: "READER", emailVerified: true });
    readCartCount.mockResolvedValueOnce(2);
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {await ReaderLayout({ children: <p>page</p> })}
      </NextIntlClientProvider>,
    );
    // One bag, in the top bar, on a phone as on a computer (owner, 01/01/2027): the tab bar has none.
    const bag = screen.getByRole("link", { name: "Mon panier, 2 livres" });
    expect(bag.querySelector("[data-count]")).toHaveTextContent("2");
    expect(bag.closest(".hidden")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Navigation mobile" })).queryByRole("link", { name: /panier/i })).toBeNull();

    // Signed out: no request, no count.
    getSessionUser.mockResolvedValueOnce(null);
    readCartCount.mockClear();
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {await ReaderLayout({ children: <p>page</p> })}
      </NextIntlClientProvider>,
    );
    expect(readCartCount).not.toHaveBeenCalled();
  });

  it("a reader on a seller page (« réservé »): the reader's frame shows the real count too (review 1)", async () => {
    requireRole.mockResolvedValueOnce({ kind: "forbidden", user: { id: "u1", name: "Aïcha Bello", email: "a@example.com", role: "READER", emailVerified: true } });
    readCartCount.mockResolvedValueOnce(2);
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        {await RoleSection({ section: "/seller", roles: ["SELLER"], space: "seller", children: () => <p>stock</p> })}
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Mon panier, 2 livres" }).querySelector("[data-count]")).toHaveTextContent("2");
    expect(screen.queryByText("stock")).toBeNull();
  });

  it("bag count follows a removal", async () => {
    const items = [line(1, "Les Impatientes", 1, 3, "OK"), line(2, "Petit Pays", 1, 2, "OK", 5500)];
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(json(200, cartOf([items[0]!])));
    render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <ReaderTopNav user={{ name: "Aïcha Bello" }} cartCount={2} />
        <CartView cart={cartOf(items)} shop={SHOP} />
      </NextIntlClientProvider>,
    );
    const bag = () => screen.getByRole("link", { name: /^Mon panier/ });
    expect(bag()).toHaveTextContent("2");
    fireEvent.click(screen.getByRole("button", { name: "Retirer « Petit Pays » du panier" }));
    await waitFor(() => expect(bag()).toHaveTextContent("1"));
    expect(bag()).not.toHaveTextContent("2");
  });

  it("signed out, the bag has no count; the server's next word wins over an answer", () => {
    const { rerender } = render(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <ReaderTopNav user={null} cartCount={null} />
      </NextIntlClientProvider>,
    );
    const bag = () => screen.getByRole("link", { name: /^Mon panier/ });
    expect(bag()).not.toHaveTextContent(/\d/);
    rerender(
      <NextIntlClientProvider locale="fr" messages={messages}>
        <ReaderTopNav user={{ name: "Aïcha Bello" }} cartCount={3} />
      </NextIntlClientProvider>,
    );
    expect(bag()).toHaveTextContent("3");
  });
});

describe("the conflict drawer (story 07-02, board Panier-conflit-mobile)", () => {
  const LISTING = id(9);
  const LABEL = "Ajouter au panier l’exemplaire de Feuillets, Neuf, 4 000 F";
  const COPY = { title: "Ville cruelle", seller: { name: "Feuillets", city: "Douala" } };
  const conflict = () =>
    json(409, {
      error: {
        code: "CART_OTHER_SHOP",
        message: "Votre panier contient déjà les livres d'une autre boutique. Une commande se passe auprès d'une seule boutique.",
        details: { store: { slug: "page-237", name: "Page 237" } },
        requestId: "r",
      },
    });

  async function openDrawer() {
    const rendered = renderSegment("addToCart", <AddToCart listingId={LISTING} userId="reader-a" label={LABEL} copy={COPY} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    const drawer = await screen.findByRole("dialog", { name: "Votre panier est chez Page 237" });
    return { ...rendered, drawer };
  }

  it("conflict: finish, replace, keep on shelf", async () => {
    // « Terminer ma commande chez Page 237 »: /cart, nothing added.
    fetchMock.mockResolvedValueOnce(conflict());
    const first = await openDrawer();
    expect(first.drawer).toHaveTextContent("« Ville cruelle » est vendu par Feuillets, à Douala.");
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(within(first.drawer).getByRole("button", { name: "Terminer ma commande chez Page 237" }));
    expect(push).toHaveBeenCalledWith("/cart");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(first.onError).not.toHaveBeenCalled();
    first.unmount();

    // « Vider le panier et ajouter ce livre »: one put with replace, then the add toast.
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(conflict()).mockResolvedValueOnce(json(200, cartOf([line(9, "Ville cruelle", 1, 2, "OK", 4000)])));
    const second = await openDrawer();
    fireEvent.click(within(second.drawer).getByRole("button", { name: "Vider le panier et ajouter ce livre" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Livre ajouté à votre panier.", expect.anything()));
    expect(urlOf(fetchMock.mock.calls[1]![0])).toBe(`/api/v1/cart/items/${LISTING}?replace=true`);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "PUT", body: JSON.stringify({ quantity: 1 }) });
    second.unmount();

    // « Garder ce livre dans mon étagère »: the shelf's put, nothing in the cart.
    fetchMock.mockReset();
    toast.success.mockReset();
    fetchMock.mockResolvedValueOnce(conflict()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    const third = await openDrawer();
    fireEvent.click(within(third.drawer).getByRole("button", { name: "Garder ce livre dans mon étagère" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Livre ajouté à votre étagère."));
    expect(urlOf(fetchMock.mock.calls[1]![0])).toBe(`/api/v1/shelf/${LISTING}`);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({ method: "PUT" });
    expect(fetchMock.mock.calls.filter(([input]) => urlOf(input).includes("/cart/"))).toHaveLength(1);
    // The page's hearts read the same sync: the copy now shows kept.
    expect(keptState("reader-a", LISTING, false)).toBe(true);
  });

  it("a cart whose shop is no longer approved: the drawer names no shop", async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, { error: { code: "CART_OTHER_SHOP", message: "…", details: { store: null }, requestId: "r" } }),
    );
    renderSegment("addToCart", <AddToCart listingId={LISTING} userId="reader-a" label={LABEL} copy={COPY} />);
    fireEvent.click(screen.getByRole("button", { name: LABEL }));
    const drawer = await screen.findByRole("dialog", { name: "Votre panier est chez une autre boutique" });
    expect(within(drawer).getByRole("button", { name: "Voir mon panier" })).toBeInTheDocument();
  });
});

describe("the cart's new browser code stays out of server-only modules (story 07-02)", () => {
  it("no client file imports next/headers or a module built on it", async () => {
    const { readFile } = await import("node:fs/promises");
    const { resolve } = await import("node:path");
    const serverOnly = /from\s+["'](next\/headers|@\/lib\/(api|stores|session|orders|cart-count-server))["']/;
    for (const file of ["components/cart/cart-line.tsx", "components/cart/cart-conflict.tsx", "lib/cart-sync.ts", "lib/cart-count.ts", "components/shell/reader-navigation.tsx"]) {
      const source = await readFile(resolve(process.cwd(), file), "utf8");
      expect(serverOnly.test(source), file).toBe(false);
    }
  });
});

describe("the copy's language in the cart (story 15-15)", () => {
  /** « Deep Work » as it stands in one language (`undefined`: an API of before, no field at all). */
  function deepWork(n: number, language: string | null | undefined, quantity = 1): CartLine {
    const made = line(n, "Deep Work", quantity, 3, "OK");
    const { language: _language, ...bare } = made.copy;
    return { ...made, copy: (language === undefined ? bare : { ...bare, language }) as CartLine["copy"] };
  }
  const lines = (name = "Les livres de votre panier") => within(screen.getByRole("list", { name })).getAllByRole("listitem");
  const said = (element: HTMLElement) => element.querySelector("[data-slot=copy-language]")?.textContent ?? null;

  it("each row says its copy's language, even the page's own, with « Langue : » for screen readers; unknown is said too (criterion 1)", () => {
    const { onError } = renderSegment("cart", <CartView cart={cartOf([deepWork(1, "fr"), deepWork(2, "en"), deepWork(3, null), deepWork(4, "de")])} shop={SHOP} />);
    expect(lines().map(said)).toEqual(["Langue : Français", "Langue : Anglais", "Langue non précisée", "Langue : Allemand"]);
    expect(lines()[1]!.querySelector("[data-slot=copy-language] .sr-only")).toHaveTextContent("Langue :");
    expect(onError).not.toHaveBeenCalled();
  });

  it("in English: “French”, “English”, “Language not given” (criterion 1)", () => {
    const { onError } = renderSegment("cart", <CartView cart={cartOf([deepWork(1, "fr"), deepWork(2, "en"), deepWork(3, null)])} shop={SHOP} />, "en");
    expect(lines(english.cart.lines).map(said)).toEqual(["Language: French", "Language: English", "Language not given"]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("an API of before (no language field): nothing is said, « non précisée » included", () => {
    const { container, onError } = renderSegment("cart", <CartView cart={cartOf([deepWork(1, undefined)])} shop={SHOP} />);
    expect(container.querySelector("[data-slot=copy-language]")).toBeNull();
    expect(container).not.toHaveTextContent("non précisée");
    expect(onError).not.toHaveBeenCalled();
  });

  it("two copies of one title are told apart by ear: −, +, « Retirer » and the toast name the other language (criterion 2)", async () => {
    fetchMock.mockImplementation(async () => json(200, cartOf([deepWork(1, "fr", 2)])));
    renderSegment("cart", <CartView cart={cartOf([deepWork(1, "fr", 2), deepWork(2, "en", 2)])} shop={SHOP} />);
    for (const name of ["Un exemplaire de moins de « Deep Work »", "Un exemplaire de moins de « Deep Work (anglais) »", "Un exemplaire de plus de « Deep Work »", "Un exemplaire de plus de « Deep Work (anglais) »", "Retirer « Deep Work » du panier"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole("button", { name: "Retirer « Deep Work (anglais) » du panier" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Deep Work (anglais) » retiré du panier."));
  });

  it("on /en, the French copy is the one named: “Deep Work (French)” and “Deep Work” (criterion 2)", () => {
    renderSegment("cart", <CartView cart={cartOf([deepWork(1, "fr"), deepWork(2, "en")])} shop={SHOP} />, "en");
    expect(screen.getByRole("button", { name: "Remove “Deep Work (French)” from the cart" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove “Deep Work” from the cart" })).toBeInTheDocument();
  });

  it("« Aussi chez » says each book's language, in full and on its button when it differs; a sold-out line keeps its own", () => {
    const suggestions = [deepWork(7, "en").copy, deepWork(8, "fr").copy];
    const gone = { ...line(5, "Ville cruelle", 1, 0, "SOLD_OUT") };
    renderSegment("cart", <CartView cart={cartOf([gone], { suggestions })} shop={SHOP} />);
    expect(said(lines()[0]!)).toBe("Langue : Français");
    const also = within(screen.getByRole("list", { name: `D’autres livres de ${STORE.name}` }));
    expect(also.getAllByRole("listitem").map(said)).toEqual(["Langue : Anglais", "Langue : Français"]);
    expect(also.getByRole("button", { name: /Deep Work \(anglais\)/ })).toBeInTheDocument();
  });

  it("another shop's cart: the window names the English copy (criterion 10)", async () => {
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "CART_OTHER_SHOP", message: "…", details: { store: { slug: "page-237", name: "Page 237" } }, requestId: "r" } }));
    const copy = { title: "Deep Work", language: "en", seller: { name: "Feuillets", city: "Douala" } };
    renderSegment("addToCart", <AddToCart listingId={id(9)} userId="reader-a" label="Ajouter au panier" copy={copy} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajouter au panier" }));
    const drawer = await screen.findByRole("dialog", { name: "Votre panier est chez Page 237" });
    expect(drawer).toHaveTextContent("« Deep Work (anglais) » est vendu par Feuillets, à Douala.");
  });
});
