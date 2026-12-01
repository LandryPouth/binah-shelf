import type { ShelfCopy } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const push = vi.fn();
let pathname = "/books/une-vie-de-boy";
let search = new URLSearchParams("listing=00000000-0000-4000-8000-000000000001");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => search,
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { KeepHeart } = await import("@/components/catalog/keep-heart");
const { ShelfView } = await import("@/components/shelf/shelf-view");
const { setKept, firstName } = await import("@/lib/shelf");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

/** As the browser gets it on /shelf: only the segment's message groups, so a missing one shows. */
function renderShelf(ui: ReactElement) {
  const onError = vi.fn();
  const result = render(
    <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.shelf)} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { ...result, onError };
}
const removeLabel = (n: number) => `Retirer « Livre ${n} » de mon étagère`;

const fetchMock = vi.fn<typeof fetch>();
const LISTING = "00000000-0000-4000-8000-000000000001";

const copy = (n: number, inStock = true): ShelfCopy => ({
  listingId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  book: { slug: `livre-${n}`, title: `Livre ${n}`, author: "Mongo Beti" },
  store: { slug: "page-237", name: `Boutique ${n}`, district: "Bastos" },
  condition: "GOOD",
  photoUrl: null,
  priceXaf: 1000 * n,
  inStock,
});

/** A promise the test settles by hand: the heart must turn before the API answers. */
function deferred() {
  let resolve!: (res: Response) => void;
  const promise = new Promise<Response>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  toast.error.mockReset();
  push.mockReset();
  pathname = "/books/une-vie-de-boy";
  search = new URLSearchParams(`listing=${LISTING}`);
});

describe("the keep heart (story 06-06)", () => {
  it("signed-out heart opens sign-in with next", () => {
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn={false} />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    expect(heart).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(heart);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);
    const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
    expect(target.pathname).toBe("/books/une-vie-de-boy");
    expect(target.searchParams.get("modal")).toBe("login");
    expect(target.searchParams.get("next")).toBe(`/books/une-vie-de-boy?listing=${LISTING}`);
    // Nothing kept: the heart stays off.
    expect(heart).toHaveAttribute("aria-pressed", "false");
  });

  it("starts from the server's state, with no flash", () => {
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept signedIn />);
    // A toggle: the same name on or off, `aria-pressed` alone says it is kept (WAI-ARIA APG).
    expect(screen.getByRole("button", { name: "Garder sur mon étagère" })).toHaveAttribute("aria-pressed", "true");
  });

  it("heart turns on, rolls back with a toast", async () => {
    const first = deferred();
    fetchMock.mockReturnValueOnce(first.promise);
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />);
    fireEvent.click(screen.getByRole("button", { name: "Garder sur mon étagère" }));
    // On at once, before the API answers; its name does not change.
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/shelf/${LISTING}`, expect.objectContaining({ method: "PUT" }));
    await act(async () => first.resolve(new Response(null, { status: 201 })));
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(toast.error).not.toHaveBeenCalled();

    // Taking it off refused (the API failed): back on, with the error toast.
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    fireEvent.click(heart);
    await waitFor(() => expect(heart).toHaveAttribute("aria-pressed", "true"));
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/v1/shelf/${LISTING}`, expect.objectContaining({ method: "DELETE" }));
    expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed);
  });

  it("a refused keep turns the heart back off, naming why", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "SHELF_FULL" } }), { status: 409 }));
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.full));
    expect(heart).toHaveAttribute("aria-pressed", "false");
  });

  it("follows the server when Next keeps the heart across a soft navigation or a refresh", async () => {
    const OTHER = "00000000-0000-4000-8000-000000000002";
    const withIntl = (ui: ReactElement) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    );
    // First paint signed in, copy A not kept.
    const { rerender } = render(withIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />));
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    // `?listing=B` through « autres exemplaires »: the same component, B is kept.
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept signedIn />));
    expect(heart).toHaveAttribute("aria-pressed", "true");

    // `router.refresh()` after the session renewed: the same copy, now known kept.
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept signedIn />));
    expect(heart).toHaveAttribute("aria-pressed", "true");

    // A tap still on its way wins over a refresh that predates it.
    const off = deferred();
    fetchMock.mockReturnValueOnce(off.promise);
    fireEvent.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "false");
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept signedIn={false} />));
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />));
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept signedIn />));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await act(async () => off.resolve(new Response(null, { status: 204 })));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    // A tap from the reset state sends what it shows: the copy kept again.
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept={false} signedIn />));
    fireEvent.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/v1/shelf/${OTHER}`, expect.objectContaining({ method: "PUT" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a session gone meanwhile turns the heart back and opens the sign-in", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 401 }));
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} signedIn />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    expect(new URL(push.mock.calls[0]![0] as string, "https://binah.test").searchParams.get("modal")).toBe("login");
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("setKept", () => {
  it.each([
    [401, "signedOut"],
    [404, "gone"],
    [409, "full"],
    [500, "failed"],
  ] as const)("a %i is « %s »", async (status, error) => {
    // A 401 tries one renewal first (204: nothing to renew), then gives up.
    fetchMock.mockImplementation(async (input) =>
      (typeof input === "string" ? input : input instanceof URL ? input.href : input.url).endsWith("/auth/renew") ? new Response(null, { status: 204 }) : new Response(null, { status }),
    );
    expect(await setKept(LISTING, true, fetchMock)).toEqual({ ok: false, error });
  });

  it("an unreachable API is « failed »", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await setKept(LISTING, false, fetchMock)).toEqual({ ok: false, error: "failed" });
  });

  it("the first name is the name's first word", () => {
    expect(firstName("  Aïcha Ngono ")).toBe("Aïcha");
  });
});

describe("/shelf (boards Favoris, Favoris-mobile)", () => {
  it("kept copies, sold-out dimmed, no alerts sentence", () => {
    const { container, onError } = renderShelf(<ShelfView firstName="Aïcha" items={[copy(1), copy(2, false), copy(3)]} />);
    expect(screen.getByText("Aïcha · 3 livres gardés")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Mon étagère" })).toBeInTheDocument();
    expect(screen.getByText("Les livres que vous gardez de côté.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/prix baisse|revient en stock/);
    expect(container.textContent).not.toMatch(/Mes demandes|Libraires suivis/);
    expect(screen.getByRole("heading", { level: 2, name: "Livres · 3" })).toBeInTheDocument();

    const list = within(screen.getByRole("list", { name: "Mon étagère" }));
    const links = list.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([1, 2, 3].map((n) => `/books/livre-${n}?listing=${copy(n).listingId}`));
    // Each names its shop and price.
    expect(links[0]).toHaveTextContent("Boutique 1");
    // The sold-out copy: dimmed, « Plus en stock », still opening its page.
    const soldOut = links[1]!;
    expect(soldOut).toHaveAttribute("data-sold-out", "true");
    expect(soldOut).toHaveTextContent("Plus en stock");
    expect(soldOut.querySelector("[data-slot=book-cover]")).toHaveClass("grayscale");
    expect(links[0]).not.toHaveTextContent("Plus en stock");
    // The spines: one per kept copy, decorative.
    const spines = container.querySelector("[data-slot=shelf-spines]")!;
    expect(spines).toHaveAttribute("aria-hidden", "true");
    expect(spines.querySelectorAll("a")).toHaveLength(3);
    // Each heart names its book; a plain action here, not a toggle.
    const hearts = list.getAllByRole("button", { name: /^Retirer « Livre \d » de mon étagère$/ });
    expect(hearts.map((b) => b.getAttribute("aria-label"))).toEqual([1, 2, 3].map(removeLabel));
    expect(hearts[0]).not.toHaveAttribute("aria-pressed");
    // Every card's condition read from the messages the browser has.
    expect(links[0]).toHaveTextContent("Bon état");
    expect(onError).not.toHaveBeenCalled();
  });

  it("a removed copy leaves at once, and comes back with a toast when refused", async () => {
    const answer = deferred();
    fetchMock.mockReturnValueOnce(answer.promise);
    renderShelf(<ShelfView firstName="Aïcha" items={[copy(1), copy(2), copy(3)]} />);
    fireEvent.click(screen.getByRole("button", { name: removeLabel(2) }));
    expect(screen.queryByText("Livre 2", { selector: "p" })).not.toBeInTheDocument();
    expect(screen.getByText("Aïcha · 2 livres gardés")).toBeInTheDocument();
    // Said aloud, and the keyboard moves to the next heart.
    expect(screen.getByRole("status")).toHaveTextContent("« Livre 2 » n’est plus sur votre étagère.");
    await waitFor(() => expect(screen.getByRole("button", { name: removeLabel(3) })).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledWith(`/api/v1/shelf/${copy(2).listingId}`, expect.objectContaining({ method: "DELETE" }));
    await act(async () => answer.resolve(new Response(null, { status: 500 })));
    expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed);
    const titles = within(screen.getByRole("list", { name: "Mon étagère" }))
      .getAllByRole("link")
      .map((a) => a.querySelector("p")?.textContent);
    expect(titles).toEqual(["Livre 1", "Livre 2", "Livre 3"]);
  });

  it("empty shelf fills the page", () => {
    const { container } = renderShelf(<ShelfView firstName="Aïcha" items={[]} />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre étagère est vide" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
    expect(container.querySelector("[data-page-state]")).not.toBeNull();
  });

  it("the last copy taken off leaves the empty state", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    renderShelf(<ShelfView firstName="Aïcha" items={[copy(1)]} />);
    fireEvent.click(screen.getByRole("button", { name: removeLabel(1) }));
    const title = await screen.findByRole("heading", { name: "Votre étagère est vide" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("the last removal is said aloud: the live region stays the same element, mounted before it", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    renderShelf(<ShelfView firstName="Aïcha" items={[copy(1)]} />);
    const live = screen.getByRole("status");
    expect(live).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: removeLabel(1) }));
    await screen.findByRole("heading", { name: "Votre étagère est vide" });
    expect(screen.getByRole("status")).toBe(live);
    expect(live).toBeInTheDocument();
    expect(live).toHaveTextContent("« Livre 1 » n’est plus sur votre étagère.");
  });
});

describe("/shelf page", () => {
  it("signed out between the guard and the data: the browser renews or signs in", async () => {
    vi.resetModules();
    const SessionRefresh = vi.fn(() => null);
    vi.doMock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
    vi.doMock("@/lib/session", () => ({ requireSession: async () => ({ user: { name: "Aïcha Ngono" } }) }));
    vi.doMock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
    const shelf = { read: { signedOut: true } as unknown };
    vi.doMock("@/lib/shelf", async (original) => ({ ...(await original<object>()), readShelf: async () => shelf.read }));
    const { default: ShelfPage } = await import("@/app/(reader)/shelf/page");
    const tree = (await ShelfPage()) as ReactElement<{ next: string }>;
    expect(tree.type).toBe(SessionRefresh);
    expect(tree.props.next).toBe("/shelf");

    shelf.read = { signedOut: false, items: [copy(1)] };
    const page = (await ShelfPage()) as ReactElement<{ segment: string; children: ReactElement<{ firstName: string; items: ShelfCopy[] }> }>;
    expect(page.props.segment).toBe("shelf");
    expect(page.props.children.props).toEqual({ firstName: "Aïcha", items: [copy(1)] });
  });
});
