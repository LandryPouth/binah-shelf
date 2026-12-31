import type { Cart, Checkout, Order } from "@binah/openapi-client";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import fr from "../messages/fr.json";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh }),
  usePathname: () => "/cart",
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { AddToCart } = await import("@/components/cart/add-to-cart");
const { CartView } = await import("@/components/cart/cart-view");
const { CheckoutView } = await import("@/components/checkout/checkout-view");
const { putCartItem, removeCartItem } = await import("@/lib/cart");
const { placeOrder } = await import("@/lib/checkout");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

const MESSAGE = { fr: "Trop d’essais, réessayez un peu plus tard.", en: "Too many tries, try again a little later." } as const;
/** The page's own words, French or English (story 12-03 translated cart and checkout). */
const WORDS = {
  fr: { more: "Un exemplaire de plus de « Les Impatientes »", books: "2 livres", pickup: /Retrait à la boutique/, name: "Nom", phone: "Téléphone", pay: /^Payer 6\s500\sF$/ },
  en: { more: "One more copy of “Les Impatientes”", books: "2 books", pickup: /Pickup at the shop/, name: "Name", phone: "Phone", pay: /^Pay 6,500\sFCFA$/ },
} as const;

/** As the browser of a `/fr` or `/en` page gets it: only the segment's groups. */
function renderSegment(locale: "fr" | "en", segment: keyof typeof CLIENT_NAMESPACES, ui: ReactElement) {
  const onError = vi.fn();
  const messages = locale === "en" ? en : fr;
  render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(messages, CLIENT_NAMESPACES[segment])} onError={onError}>
      {ui}
    </NextIntlClientProvider>,
  );
  return { onError };
}

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** The API's 429 (story 14-03): its envelope, `Retry-After`, a French message the page does not show. */
const tooMany = () =>
  new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "Trop de requêtes : réessayez dans un instant.", requestId: "r" } }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": "42" },
  });

const LISTING = "00000000-0000-4000-8000-000000000001";
const line = {
  copy: {
    listingId: LISTING,
    book: { slug: "les-impatientes", title: "Les Impatientes", author: "Djaïli Amadou Amal" },
    store: { slug: "page-237", name: "Page 237", district: "Bastos" },
    condition: "VERY_GOOD" as const,
    photoUrl: null,
    photoIsCover: false,
    priceXaf: 6500,
    inStock: true,
    withdrawn: false, language: null,
  },
  quantity: 1,
  available: 3,
  state: "OK" as const,
};
const cart: Cart = { store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" }, items: [line], booksXaf: 6500, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 6500, count: 1, suggestions: [] };
const checkout: Checkout = {
  cart,
  options: {
    zones: [],
    grid: { districts: [], rests: [] },
    pickup: {
      address: "Rue 1.839, Bastos",
      district: "Bastos",
      note: null,
      slots: [{ key: "2026-12-12-am", label: "Samedi 12 déc. · 9 h – 12 h", date: "2026-12-12", weekday: 6, today: false, from: 540, to: 720 }],
    },
    paused: null,
  },
  addresses: [],
};
const order = { ref: "BNH-1212-0001" } as Order;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  toast.error.mockReset();
  push.mockReset();
  refresh.mockReset();
});

describe("429 RATE_LIMITED (story 14-03): « Trop d’essais » in the page's language, the page still usable", () => {
  it("the clients read a 429 as rateLimited, never as the API's French words nor a plain failure", async () => {
    fetchMock.mockResolvedValue(tooMany());
    expect(await putCartItem(LISTING, 1)).toEqual({ ok: false, error: "rateLimited" });
    expect(await removeCartItem(LISTING)).toEqual({ ok: false, error: "rateLimited" });
    expect(await placeOrder({} as Parameters<typeof placeOrder>[0])).toEqual({ ok: false, error: "rateLimited" });
  });

  it.each(["fr", "en"] as const)("/%s/cart: a refused quantity says so in that language; the stepper goes back and works again", async (locale) => {
    fetchMock.mockResolvedValueOnce(tooMany()).mockResolvedValueOnce(json(200, { ...cart, items: [{ ...line, quantity: 2 }], booksXaf: 13000, totalBeforeDeliveryXaf: 13000, count: 2 }));
    const { onError } = renderSegment(locale, "cart", <CartView cart={cart} shop={{ href: "/stores/page-237", where: "Bastos, Yaoundé" }} />);
    const more = screen.getByRole("button", { name: WORDS[locale].more });
    await act(async () => fireEvent.click(more));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE[locale]));
    await waitFor(() => expect(more).toBeEnabled());
    await act(async () => fireEvent.click(more));
    await waitFor(() => expect(screen.getByRole("complementary")).toHaveTextContent(WORDS[locale].books));
    expect(onError).not.toHaveBeenCalled();
  });

  it.each(["fr", "en"] as const)("/%s, a copy's page: « Ajouter au panier » refused says so in that language", async (locale) => {
    fetchMock.mockResolvedValue(tooMany());
    const label = "Ajouter au panier l’exemplaire de Page 237, Très bon état, 6 500 F";
    const copy = { title: "Les Impatientes", seller: { name: "Page 237", city: "Yaoundé" } };
    const { onError } = renderSegment(locale, "addToCart", <AddToCart listingId={LISTING} userId="reader-a" label={label} copy={copy} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: label })));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE[locale]));
    expect(onError).not.toHaveBeenCalled();
  });

  it.each(["fr", "en"] as const)("/%s/checkout: « Payer » refused says so in that language; « Payer » again sends the same key and places the order", async (locale) => {
    fetchMock.mockResolvedValueOnce(tooMany()).mockResolvedValueOnce(json(201, order));
    const { onError } = renderSegment(locale, "checkout", <CheckoutView checkout={checkout} />);
    fireEvent.click(screen.getAllByRole("radio", { name: WORDS[locale].pickup })[0]!);
    fireEvent.change(screen.getAllByLabelText(WORDS[locale].name)[0]!, { target: { value: "Aïcha N." } });
    fireEvent.change(screen.getAllByLabelText(WORDS[locale].phone)[0]!, { target: { value: "690123456" } });
    const pay = () => screen.getAllByRole("button", { name: WORDS[locale].pay })[0]!;
    await act(async () => fireEvent.click(pay()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MESSAGE[locale]));
    expect(push).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(pay()));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/BNH-1212-0001"));
    const keys = fetchMock.mock.calls.map(([, init]) => (JSON.parse(init?.body as string) as { idempotencyKey: string }).idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(onError).not.toHaveBeenCalled();
  });
});
