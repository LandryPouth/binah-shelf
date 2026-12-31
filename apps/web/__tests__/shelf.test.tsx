import type { ShelfCopy } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const refresh = vi.fn();
let pathname = "/books/une-vie-de-boy";
let search = new URLSearchParams("listing=00000000-0000-4000-8000-000000000001");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => pathname,
  useSearchParams: () => search,
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { KeepHeart } = await import("@/components/catalog/keep-heart");
const { ShelfView } = await import("@/components/shelf/shelf-view");
const { setKept, firstName } = await import("@/lib/shelf");
const { resetShelfSync } = await import("@/lib/shelf-sync");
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
/** The session user the server passes down with the page. */
const READER_A = "reader-a";
const READER_B = "reader-b";

const copy = (n: number, inStock = true): ShelfCopy => ({
  listingId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  book: { slug: `livre-${n}`, title: `Livre ${n}`, author: "Mongo Beti" },
  store: { slug: "page-237", name: `Boutique ${n}`, district: "Bastos" },
  condition: "GOOD",
  photoUrl: null,
  photoIsCover: false,
  priceXaf: 1000 * n,
  inStock,
  withdrawn: false, language: "fr",
  priceDropFromXaf: null,
});

/** The address a `fetch` was called with, whatever form it took. */
const urlOf = (input: Parameters<typeof fetch>[0]) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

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
  refresh.mockReset();
  // Each test is a new tab: no copy turned yet.
  resetShelfSync();
  pathname = "/books/une-vie-de-boy";
  search = new URLSearchParams(`listing=${LISTING}`);
});

describe("the keep heart (story 06-06)", () => {
  it("signed-out heart opens sign-in with next", () => {
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={null} />);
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
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />);
    // A toggle: the same name on or off, `aria-pressed` alone says it is kept (WAI-ARIA APG).
    expect(screen.getByRole("button", { name: "Garder sur mon étagère" })).toHaveAttribute("aria-pressed", "true");
  });

  it("heart turns on, rolls back with a toast", async () => {
    const first = deferred();
    fetchMock.mockReturnValueOnce(first.promise);
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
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
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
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
    const { rerender } = render(withIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />));
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    expect(heart).toHaveAttribute("aria-pressed", "false");

    // `?listing=B` through « autres exemplaires »: the same component, B is kept.
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "true");

    // `router.refresh()` after the session renewed: the same copy, now known kept.
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "true");

    // A tap still on its way wins over a refresh that predates it.
    const off = deferred();
    fetchMock.mockReturnValueOnce(off.promise);
    fireEvent.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "false");
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept userId={null} />));
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />));
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    await act(async () => off.resolve(new Response(null, { status: 204 })));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    // A tap from the reset state sends what it shows: the copy kept again.
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept={false} userId={READER_A} />));
    fireEvent.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/v1/shelf/${OTHER}`, expect.objectContaining({ method: "PUT" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a refusal that lands after a move to another copy leaves that copy's heart alone", async () => {
    const OTHER = "00000000-0000-4000-8000-000000000002";
    const withIntl = (ui: ReactElement) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    );
    // A kept: the reader takes it off, the DELETE still on its way…
    const off = deferred();
    fetchMock.mockReturnValueOnce(off.promise);
    const { rerender } = render(withIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />));
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    expect(heart).toHaveAttribute("aria-pressed", "false");
    // …then opens B (not kept) through « autres exemplaires »: Next keeps the same heart.
    search = new URLSearchParams(`listing=${OTHER}`);
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept={false} userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    // A's DELETE refused: the toast says so, B's heart does not move.
    await act(async () => off.resolve(new Response(null, { status: 500 })));
    expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed);
    expect(heart).toHaveAttribute("aria-pressed", "false");
    // Back on A (still kept on the server): its heart is on again.
    search = new URLSearchParams(`listing=${LISTING}`);
    rerender(withIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "true");
  });

  it("a refused keep of A does not turn off a kept B opened meanwhile", async () => {
    const OTHER = "00000000-0000-4000-8000-000000000002";
    const withIntl = (ui: ReactElement) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    );
    const on = deferred();
    fetchMock.mockReturnValueOnce(on.promise);
    const { rerender } = render(withIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />));
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    search = new URLSearchParams(`listing=${OTHER}`);
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept userId={READER_A} />));
    expect(heart).toHaveAttribute("aria-pressed", "true");
    await act(async () => on.resolve(new Response(null, { status: 409 })));
    expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.full);
    expect(heart).toHaveAttribute("aria-pressed", "true");
  });

  it("a session gone after a move to another copy signs in back to the copy on screen", async () => {
    const OTHER = "00000000-0000-4000-8000-000000000002";
    const withIntl = (ui: ReactElement) => (
      <NextIntlClientProvider locale="fr" messages={messages}>
        {ui}
      </NextIntlClientProvider>
    );
    // The DELETE answers 401 once let go; the renewal finds nothing to renew.
    const gate = deferred();
    fetchMock.mockImplementation(async (input) => {
      if (urlOf(input).endsWith("/auth/renew")) return new Response(null, { status: 204 });
      await gate.promise;
      return new Response(null, { status: 401 });
    });
    const { rerender } = render(withIntl(<KeepHeart listingId={LISTING} initialKept userId={READER_A} />));
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    search = new URLSearchParams(`listing=${OTHER}`);
    rerender(withIntl(<KeepHeart listingId={OTHER} initialKept={false} userId={READER_A} />));
    await act(async () => gate.resolve(new Response(null)));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
    expect(target.searchParams.get("modal")).toBe("login");
    expect(target.searchParams.get("next")).toBe(`/books/une-vie-de-boy?listing=${OTHER}`);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("once the API holds a new state, the router's cache is refreshed (Back/Forward); a refusal changes nothing", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(heart).toHaveAttribute("aria-pressed", "true");

    // Refused: the API holds what it held, nothing to refresh.
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    fireEvent.click(heart);
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed));
    expect(heart).toHaveAttribute("aria-pressed", "true");
    expect(refresh).toHaveBeenCalledTimes(1);

    // Two taps landing back where it started: the API ends unchanged, nothing to refresh.
    const off = deferred();
    fetchMock.mockReturnValueOnce(off.promise);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 201 }));
    fireEvent.click(heart);
    fireEvent.click(heart);
    await act(async () => off.resolve(new Response(null, { status: 204 })));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a session gone meanwhile turns the heart back and opens the sign-in", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 401 }));
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    fireEvent.click(heart);
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(heart).toHaveAttribute("aria-pressed", "false");
    expect(new URL(push.mock.calls[0]![0] as string, "https://binah.test").searchParams.get("modal")).toBe("login");
    expect(toast.error).not.toHaveBeenCalled();
  });
  it("another account in the same tab starts from its own server state, never the last reader's", async () => {
    // Reader A keeps the copy and leaves the page before the PUT settles (sign-out next).
    const keep = deferred();
    fetchMock.mockReturnValueOnce(keep.promise);
    const first = renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
    fireEvent.click(screen.getByRole("button", { name: "Garder sur mon étagère" }));
    first.unmount();
    await act(async () => keep.resolve(new Response(null, { status: 201 })));

    // Reader B signs in on the same phone and opens that copy, which B never kept.
    renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_B} />);
    expect(screen.getByRole("button", { name: "Garder sur mon étagère" })).toHaveAttribute("aria-pressed", "false");
  });

  it("a fresh store drops the runs still on their way: a late answer sends nothing more", async () => {
    const keep = deferred();
    fetchMock.mockReturnValueOnce(keep.promise);
    const view = renderWithIntl(<KeepHeart listingId={LISTING} initialKept={false} userId={READER_A} />);
    const heart = screen.getByRole("button", { name: "Garder sur mon étagère" });
    // On, then off again while the PUT is on its way: a DELETE would follow it.
    fireEvent.click(heart);
    fireEvent.click(heart);
    view.unmount();
    resetShelfSync();
    await act(async () => keep.resolve(new Response(null, { status: 201 })));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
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
  it("kept copies, sold-out dimmed, the alerts sentence (story 11-06)", () => {
    const { container, onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), copy(2, false), copy(3)]} />);
    expect(screen.getByText("Aïcha · 3 livres gardés")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Mon étagère" })).toBeInTheDocument();
    // The board's sentence, now that the shelf sends its alerts (story 11-06; 06-06 left it out).
    expect(screen.getByText("Les livres que vous gardez de côté. On vous prévient quand un prix baisse ou qu’un livre revient en stock.")).toBeInTheDocument();
    // No drop: no badge, and nothing to mark seen.
    expect(container.querySelector("[data-slot=dropped-from]")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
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

  it("dropped price", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const dropped = { ...copy(8), priceXaf: 7500, priceDropFromXaf: 9000 };
    // A drop on a copy since sold out is not shown (the API sends it only in stock; the card checks too).
    const soldOut = { ...copy(2, false), priceDropFromXaf: 9000 };
    const { onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[dropped, soldOut, copy(3)]} />);
    const [card, out, plain] = within(screen.getByRole("list", { name: "Mon étagère" })).getAllByRole("link");
    // The old price struck through, said « au lieu de 9 000 F », and « Prix en baisse »: over the
    // picture on a tile (« · −1 500 F »), a badge on a phone's row.
    const struck = card!.querySelectorAll("[data-slot=dropped-from]");
    expect(struck).toHaveLength(2);
    for (const s of struck) {
      expect(s.tagName).toBe("S");
      expect(s.textContent?.replace(/\s/gu, " ")).toBe("au lieu de 9 000 F");
    }
    expect(card!.querySelector("[data-slot=price-drop-tag]")?.textContent?.replace(/\s/gu, " ")).toBe("Prix en baisse · −1 500 F");
    expect(card!.querySelector("[data-slot=price-drop-chip]")).toHaveTextContent("Prix en baisse");
    expect(out!.querySelector("[data-slot=dropped-from]")).toBeNull();
    expect(out).toHaveTextContent("Plus en stock");
    expect(plain!.querySelector("[data-slot=price-drop-tag]")).toBeNull();
    // Shown once: the page tells the API they were seen, so they are gone at the next visit.
    // Only the drops it showed: not the sold-out copy's (review 11-06 round 1).
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/v1/shelf/price-drops/seen",
        expect.objectContaining({ method: "POST", body: JSON.stringify({ listingIds: [dropped.listingId] }) }),
      ),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("a refresh in the same visit keeps the drop shown (review 11-06 round 2)", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    const dropped = { ...copy(8), priceXaf: 7500, priceDropFromXaf: 9000 };
    const { rerender, onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[dropped, copy(3)]} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    // A heart taken off refreshes the page: the server now reads the drop as seen.
    rerender(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.shelf)} onError={onError}>
        <ShelfView userId={READER_A} firstName="Aïcha" items={[{ ...dropped, priceDropFromXaf: null }, copy(3)]} />
      </NextIntlClientProvider>,
    );
    const [card] = within(screen.getByRole("list", { name: "Mon étagère" })).getAllByRole("link");
    expect(card!.querySelector("[data-slot=price-drop-chip]")).toHaveTextContent("Prix en baisse");
    // Told once only.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it("a withdrawn copy shows « Plus disponible », dimmed, with no link to buy (story 04-06)", () => {
    const withdrawn = { ...copy(2, false), withdrawn: true };
    const { container, onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), withdrawn]} />);
    const list = within(screen.getByRole("list", { name: "Mon étagère" }));
    // Only the copy still sold opens a page.
    expect(list.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([`/books/livre-1?listing=${copy(1).listingId}`]);
    const card = container.querySelector("[data-withdrawn]")!;
    expect(card).toHaveTextContent("Plus disponible");
    expect(card).not.toHaveTextContent("Plus en stock");
    expect(card.querySelector("[data-slot=book-cover]")).toHaveClass("grayscale");
    // Its spine opens nothing either; its heart still takes it off.
    expect(container.querySelector("[data-slot=shelf-spines]")!.querySelectorAll("a")).toHaveLength(1);
    expect(list.getByRole("button", { name: removeLabel(2) })).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });

  it("a copy whose shop is no longer approved (03-01): dimmed « Plus en stock », no shop named, still opening its page", () => {
    const hidden: ShelfCopy = { ...copy(2, false), store: null };
    const { onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), hidden]} />);
    const links = within(screen.getByRole("list", { name: "Mon étagère" })).getAllByRole("link");
    const row = links[1]!;
    expect(row).toHaveAttribute("href", `/books/livre-2?listing=${hidden.listingId}`);
    expect(row).toHaveAttribute("data-sold-out", "true");
    expect(row).toHaveTextContent("Plus en stock");
    expect(row.querySelector("[data-slot=listing-place]")).toBeNull();
    expect(row).not.toHaveTextContent(/Boutique|Bastos|·/);
    expect(links[0]!.querySelector("[data-slot=listing-place]")).toHaveTextContent("Boutique 1 · Bastos");
    expect(onError).not.toHaveBeenCalled();
  });

  it("a removed copy leaves at once, and comes back with a toast when refused", async () => {
    const answer = deferred();
    fetchMock.mockReturnValueOnce(answer.promise);
    renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), copy(2), copy(3)]} />);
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

  it("a session gone on a removal opens the sign-in, back to /shelf, and the copy comes back", async () => {
    pathname = "/shelf";
    search = new URLSearchParams();
    fetchMock.mockImplementation(async (input) =>
      urlOf(input).endsWith("/auth/renew") ? new Response(null, { status: 204 }) : new Response(null, { status: 401 }),
    );
    renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), copy(2)]} />);
    fireEvent.click(screen.getByRole("button", { name: removeLabel(2) }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    const target = new URL(push.mock.calls[0]![0] as string, "https://binah.test");
    expect(target.pathname).toBe("/shelf");
    expect(target.searchParams.get("modal")).toBe("login");
    expect(target.searchParams.get("next")).toBe("/shelf");
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: removeLabel(2) })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a removal the API holds refreshes the router's cache, so Back does not bring the copy back", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const { rerender } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), copy(2)]} />);
    fireEvent.click(screen.getByRole("button", { name: removeLabel(1) }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // Until the refresh is back, the page's list still has it: it stays off.
    expect(screen.queryByRole("button", { name: removeLabel(1) })).not.toBeInTheDocument();
    // The refreshed list no longer has it.
    rerender(
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.shelf)}>
        <ShelfView userId={READER_A} firstName="Aïcha" items={[copy(2)]} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Aïcha · 1 livre gardé")).toBeInTheDocument();
  });

  it("follows a new list from the server (router.refresh), a refused removal back in the server's order", async () => {
    const answer = deferred();
    fetchMock.mockReturnValueOnce(answer.promise);
    const withIntl = (ui: ReactElement) => (
      <NextIntlClientProvider locale="fr" messages={pickMessages(messages, CLIENT_NAMESPACES.shelf)}>
        {ui}
      </NextIntlClientProvider>
    );
    const titles = () =>
      within(screen.getByRole("list", { name: "Mon étagère" }))
        .getAllByRole("link")
        .map((a) => a.querySelector("p")?.textContent);
    const { rerender } = render(withIntl(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1), copy(2), copy(3)]} />));
    fireEvent.click(screen.getByRole("button", { name: removeLabel(2) }));
    expect(titles()).toEqual(["Livre 1", "Livre 3"]);
    // A refresh meanwhile: copy 4 kept elsewhere, newest first; 2 still on its way out.
    rerender(withIntl(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(4), copy(1), copy(2), copy(3)]} />));
    expect(titles()).toEqual(["Livre 4", "Livre 1", "Livre 3"]);
    expect(screen.getByText("Aïcha · 3 livres gardés")).toBeInTheDocument();
    // Refused: back in the server's place for it.
    await act(async () => answer.resolve(new Response(null, { status: 500 })));
    expect(toast.error).toHaveBeenCalledWith(messages.shelf.errors.failed);
    expect(titles()).toEqual(["Livre 4", "Livre 1", "Livre 2", "Livre 3"]);
    // Another refresh: copy 1 taken off in another tab.
    rerender(withIntl(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(4), copy(2), copy(3)]} />));
    expect(titles()).toEqual(["Livre 4", "Livre 2", "Livre 3"]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("empty shelf fills the page", () => {
    const { container } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[]} />);
    expect(screen.getByRole("heading", { level: 1, name: "Votre étagère est vide" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chercher un livre" })).toHaveAttribute("href", "/search");
    expect(container.querySelector("[data-page-state]")).not.toBeNull();
  });

  it("the last copy taken off leaves the empty state", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1)]} />);
    fireEvent.click(screen.getByRole("button", { name: removeLabel(1) }));
    const title = await screen.findByRole("heading", { name: "Votre étagère est vide" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("the last removal is said aloud: the live region stays the same element, mounted before it", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[copy(1)]} />);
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
    const { default: ShelfPage } = await import("@/app/[locale]/(reader)/shelf/page");
    const tree = (await ShelfPage()) as ReactElement<{ next: string }>;
    expect(tree.type).toBe(SessionRefresh);
    expect(tree.props.next).toBe("/shelf");

    shelf.read = { signedOut: false, items: [copy(1)] };
    const page = (await ShelfPage()) as ReactElement<{ segment: string; children: ReactElement<{ firstName: string; items: ShelfCopy[] }> }>;
    expect(page.props.segment).toBe("shelf");
    expect(page.props.children.props).toEqual({ firstName: "Aïcha", items: [copy(1)] });
  });
});

describe("/shelf: a kept copy's language (story 15-15)", () => {
  const kept = (n: number, language: string | null): ShelfCopy => ({ ...copy(n), book: { ...copy(n).book, title: "Deep Work" }, language });
  const said = () => Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent);

  it("a card says its language only when it differs from the page's, and its heart names it (criterion 9)", () => {
    const { onError } = renderShelf(<ShelfView userId={READER_A} firstName="Aïcha" items={[kept(1, "en"), kept(2, "fr"), kept(3, null)]} />);
    expect(said()).toEqual(["Langue : Anglais"]);
    expect(screen.getByRole("button", { name: "Retirer « Deep Work (anglais) » de mon étagère" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Retirer « Deep Work » de mon étagère" })).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe("/en/shelf: a kept copy's language (story 15-15)", () => {
  it("an English copy says nothing on the English page; a French one says “French” (criterion 9)", () => {
    const kept = (n: number, language: string): ShelfCopy => ({ ...copy(n), book: { ...copy(n).book, title: "Deep Work" }, language });
    const onError = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={pickMessages(english, CLIENT_NAMESPACES.shelf)} onError={onError}>
        <ShelfView userId={READER_A} firstName="Aïcha" items={[kept(1, "en"), kept(2, "fr")]} />
      </NextIntlClientProvider>,
    );
    expect(Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent)).toEqual(["Language: French"]);
    expect(screen.getByRole("button", { name: "Remove “Deep Work” from my shelf" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove “Deep Work (French)” from my shelf" })).toBeInTheDocument();
    expect(onError).not.toHaveBeenCalled();
  });
});
