import type { Checkout, SellerParcel } from "@binah/openapi-client";
import { setViewport } from "@binah/ui/test/viewport";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import fr from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

/**
 * Story 13-03, review round 1: a call refused with 403 `TERMS_NOT_ACCEPTED` reopens the acceptance
 * step over the page as it is, and is sent again once accepted. A page read before the version rose
 * (`needsTerms` false) and a reader who had chosen « Continuer à lire » are the two ways in.
 */
const push = vi.fn();
const refresh = vi.fn();
const replace = vi.fn();
let pathname = "/";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace, refresh, prefetch: vi.fn() }),
  usePathname: () => pathname,
  useSearchParams: () => new URLSearchParams(),
}));
const toast = { error: vi.fn(), info: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { TermsGate } = await import("@/components/legal/terms-gate");
const { AddToCart } = await import("@/components/cart/add-to-cart");
const { CheckoutView } = await import("@/components/checkout/checkout-view");
const { ParcelView } = await import("@/components/seller/parcel/parcel-view");
const { saveLocale } = await import("@/lib/locale-client");
const { fetchWithSession } = await import("@/lib/session-client");
const { RequestCover } = await import("@/components/requests/request-cover");
const { TastesButton, TastesProvider } = await import("@/components/connected-home/tastes-dialog");

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown = null) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refused = () => json(403, { error: { code: "TERMS_NOT_ACCEPTED" } });
const urls = () => fetchMock.mock.calls.map(([url]) => url);

function page(needsTerms: boolean, ui: ReactNode) {
  return (
    <NextIntlClientProvider locale="fr" messages={fr}>
      <TermsGate needsTerms={needsTerms}>{ui}</TermsGate>
    </NextIntlClientProvider>
  );
}

const step = () => screen.findByRole("dialog", { name: "Avant de continuer" });
const noStep = () => waitFor(() => expect(screen.queryByRole("dialog", { name: "Avant de continuer" })).toBeNull());
async function accept() {
  await step();
  fireEvent.click(screen.getByRole("checkbox", { name: /J’accepte/ }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Accepter et continuer" })));
}

beforeEach(() => {
  for (const fn of [push, refresh, replace, fetchMock, toast.error, toast.info, toast.success]) fn.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  setViewport(1440);
});

const cart = { store: null, items: [], booksXaf: 7500, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 7500, count: 1, suggestions: [] };
const addButton = <AddToCart listingId="copy-1" userId="u1" label="Ajouter Les Impatientes au panier" copy={{ title: "Les Impatientes", seller: { name: "Page 237", city: "Yaoundé" } }} />;

async function readOnThenAdd() {
  pathname = "/books/les-impatientes";
  render(page(true, addButton));
  await step();
  fireEvent.click(screen.getByRole("button", { name: "Continuer à lire sans accepter" }));
  await noStep();
  fetchMock.mockResolvedValueOnce(refused());
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Ajouter Les Impatientes au panier" })));
}

describe("after « Continuer à lire sans accepter »", () => {
  it("« Ajouter au panier » asks again, with no error; accepted, the book goes in", async () => {
    await readOnThenAdd();
    await step();
    expect(toast.error).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(json(204)).mockResolvedValueOnce(json(200, cart));
    await accept();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Livre ajouté à votre panier.", expect.anything()));
    expect(urls()).toEqual(["/api/v1/cart/items/copy-1", "/api/v1/me/terms", "/api/v1/cart/items/copy-1"]);
    expect(toast.error).not.toHaveBeenCalled();
    await noStep();
  });

  it("declined again: the step goes and the toast says the terms, never the network", async () => {
    await readOnThenAdd();
    await step();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Continuer à lire sans accepter" })));
    await noStep();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(fr.errors.TERMS_NOT_ACCEPTED));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });

  it("a call the reader did not make (the language saved in the background) never reopens it", async () => {
    pathname = "/books/les-impatientes";
    render(page(true, <p>La fiche</p>));
    await step();
    fireEvent.click(screen.getByRole("button", { name: "Continuer à lire sans accepter" }));
    await noStep();
    fetchMock.mockResolvedValueOnce(refused());
    await act(async () => expect(await saveLocale("en")).toBe(false));
    expect(screen.queryByRole("dialog", { name: "Avant de continuer" })).toBeNull();
  });
});

describe("an account that refuses the terms", () => {
  const me = (over: object) => json(200, { hasPassword: false, providers: ["google"], ...over });

  it("deletes itself from the step: confirmation asked, then the home page", async () => {
    pathname = "/account";
    render(page(true, <p>Mon compte</p>));
    await step();
    fetchMock.mockResolvedValueOnce(me({}));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer mon compte" }));
    const confirmation = await screen.findByRole("dialog", { name: "Supprimer mon compte ?" });
    expect(screen.queryByRole("dialog", { name: "Avant de continuer" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Tapez SUPPRIMER pour confirmer"), { target: { value: "SUPPRIMER" } });
    fetchMock.mockResolvedValueOnce(json(204));
    await act(async () => fireEvent.click(within(confirmation).getByRole("button", { name: "Supprimer mon compte" })));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(urls()).toEqual(["/api/v1/me", "/api/v1/me"]);
    expect(fetchMock.mock.calls[1]![1]?.method).toBe("DELETE");
    expect(toast.info).toHaveBeenCalledWith("Votre compte est supprimé.");
  });

  it("« Garder mon compte » goes back to the step, nothing deleted", async () => {
    pathname = "/account";
    render(page(true, <p>Mon compte</p>));
    await step();
    fetchMock.mockResolvedValueOnce(me({ hasPassword: true, providers: [] }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer mon compte" }));
    const confirmation = await screen.findByRole("dialog", { name: "Supprimer mon compte ?" });
    expect(screen.getByLabelText("Mot de passe actuel")).toBeInTheDocument();
    fireEvent.click(within(confirmation).getByRole("button", { name: "Garder mon compte" }));
    await step();
    expect(urls()).toEqual(["/api/v1/me"]);
  });

  it("an account that cannot be read says so and stays on the step", async () => {
    pathname = "/account";
    render(page(true, <p>Mon compte</p>));
    const dialog = await step();
    fetchMock.mockResolvedValueOnce(json(500));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer mon compte" }));
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent(fr.terms.deleteFailed));
  });

  it("the terms changed since this page was loaded: it says to reload, nothing accepted", async () => {
    pathname = "/account";
    render(page(true, <p>Mon compte</p>));
    await step();
    fetchMock.mockResolvedValueOnce(json(409, { error: { code: "TERMS_VERSION_CHANGED" } }));
    await accept();
    expect(await screen.findByRole("alert")).toHaveTextContent("Les conditions ont changé. Rechargez la page pour lire la nouvelle version.");
    expect(screen.getByRole("button", { name: "Recharger la page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accepter et continuer" })).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("an acceptance the page read again does not show still closes the step, ready for the next time", async () => {
    pathname = "/books/les-impatientes";
    render(page(true, <p>La fiche</p>));
    fetchMock.mockResolvedValueOnce(json(204));
    await accept();
    await noStep();
  });
});

describe("review round 2: the step declined or left while a call waits", () => {
  const declined = () => act(async () => fireEvent.click(screen.getByRole("button", { name: "Continuer à lire sans accepter" })));

  /** Signed in and accepted when the page was read, then a call is refused: the step reopens. */
  async function waitingCall() {
    pathname = "/books/les-impatientes";
    render(page(false, <p>La fiche</p>));
    fetchMock.mockResolvedValueOnce(refused());
    const answered = vi.fn<(status: number) => void>();
    void fetchWithSession("/api/v1/me/tastes", { method: "PUT" }, fetchMock).then((res) => answered(res.status));
    await step();
    return answered;
  }

  it("signing out answers the waiting call with its refusal, never sending it again", async () => {
    const answered = await waitingCall();
    fetchMock.mockResolvedValueOnce(json(204));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Se déconnecter" })));
    await waitFor(() => expect(answered).toHaveBeenCalledWith(403));
    expect(urls()).toEqual(["/api/v1/me/tastes", "/api/v1/auth/logout"]);
  });

  it("deleting the account too", async () => {
    const answered = await waitingCall();
    fetchMock.mockResolvedValueOnce(json(200, { hasPassword: false, providers: ["google"] }));
    fireEvent.click(screen.getByRole("button", { name: "Supprimer mon compte" }));
    const confirmation = await screen.findByRole("dialog", { name: "Supprimer mon compte ?" });
    fireEvent.change(screen.getByLabelText("Tapez SUPPRIMER pour confirmer"), { target: { value: "SUPPRIMER" } });
    fetchMock.mockResolvedValueOnce(json(204));
    await act(async () => fireEvent.click(within(confirmation).getByRole("button", { name: "Supprimer mon compte" })));
    await waitFor(() => expect(answered).toHaveBeenCalledWith(403));
    expect(urls()).toEqual(["/api/v1/me/tastes", "/api/v1/me", "/api/v1/me"]);
  });

  it("a request's cover, the step declined: it says to accept the terms, not that a shop is not approved", async () => {
    pathname = "/requests";
    URL.createObjectURL = () => "blob:couverture";
    URL.revokeObjectURL = () => {};
    vi.stubGlobal("fetch", fetchMock);
    render(page(false, <RequestCover onChange={() => {}} />));
    fetchMock.mockResolvedValueOnce(refused());
    const file = new File(["x"], "couverture.jpg", { type: "image/jpeg" });
    await act(async () => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } }));
    await step();
    await declined();
    expect(await screen.findByRole("alert")).toHaveTextContent(fr.shelf.errors.terms);
  });

  it("the tastes, the step declined: it says to accept the terms", async () => {
    pathname = "/";
    render(
      page(
        false,
        <TastesProvider tastes={[]}>
          <TastesButton>Affiner mes goûts</TastesButton>
        </TastesProvider>,
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Affiner mes goûts" }));
    fetchMock.mockResolvedValueOnce(refused());
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mettre à jour" })));
    await step();
    await declined();
    expect(await screen.findByText(fr.shelf.errors.terms)).toBeInTheDocument();
  });
});

const BASTOS = "00000000-0000-4000-8000-0000000000b1";
const copyLine = {
  copy: {
    listingId: "00000000-0000-4000-8000-000000000001",
    book: { slug: "les-impatientes", title: "Les Impatientes", author: "Djaïli Amadou Amal" },
    store: { slug: "page-237", name: "Page 237", district: "Bastos" },
    condition: "NEW" as const,
    photoUrl: null,
    photoIsCover: false,
    priceXaf: 7500,
    inStock: true,
    withdrawn: false, language: "fr",
  },
  quantity: 1,
  available: 1,
  state: "OK" as const,
};
const checkout: Checkout = {
  cart: { store: { slug: "page-237", name: "Page 237", district: "Bastos", city: "YAOUNDE" }, items: [copyLine], booksXaf: 7500, serviceFeeXaf: 0, totalBeforeDeliveryXaf: 7500, count: 1, suggestions: [] },
  options: {
    zones: [{ id: BASTOS, label: "Bastos", districts: ["Bastos"], restOfCity: false, city: "YAOUNDE", delay: "NEXT_DAY", feeXaf: 1000 }],
    grid: { districts: [{ district: "Bastos", city: "YAOUNDE", zoneId: BASTOS, delay: "NEXT_DAY", feeXaf: 1000 }], rests: [] },
    pickup: { address: "Rue 1.839, Bastos", district: "Bastos", note: null, slots: [{ key: "2026-12-12-am", label: "Samedi 12 déc. · 9 h – 12 h", date: "2026-12-12", weekday: 6, today: false, from: 540, to: 720 }] },
    paused: null,
  },
  addresses: [],
};

describe("a page read before the version rose (needsTerms false)", () => {
  it("checkout: « Payer » asks over the form, what was typed stays, and the order is made once accepted", async () => {
    pathname = "/checkout";
    render(page(false, <CheckoutView checkout={checkout} />));
    fireEvent.click(screen.getAllByRole("radio", { name: /Retrait à la boutique/ })[0]!);
    const field = (label: string) => screen.getAllByLabelText(label)[0] as HTMLInputElement;
    fireEvent.change(field("Nom"), { target: { value: "Aïcha N." } });
    fireEvent.change(field("Téléphone"), { target: { value: "690123456" } });
    fetchMock.mockResolvedValueOnce(refused());
    const pay = screen.getAllByRole("button", { name: /^Payer/ })[0]!;
    await act(async () => fireEvent.click(pay));

    await step();
    // The page under the step is the same one: no error, nothing lost, nothing paid yet.
    expect(toast.error).not.toHaveBeenCalled();
    expect(document.querySelector<HTMLInputElement>('input[value="Aïcha N."]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Continuer à lire sans accepter" })).toBeNull();

    fetchMock.mockResolvedValueOnce(json(204)).mockResolvedValueOnce(json(201, { ref: "BNH-1212-0001" }));
    await accept();
    await waitFor(() => expect(push).toHaveBeenCalledWith("/orders/BNH-1212-0001"));
    expect(urls()).toEqual(["/api/v1/orders", "/api/v1/me/terms", "/api/v1/orders"]);
    expect(fetchMock.mock.calls[2]![1]?.body).toBe(fetchMock.mock.calls[0]![1]?.body);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("seller: the handover code typed asks first, then hands the parcel over", async () => {
    pathname = "/seller/orders/BNH-2611-0469";
    const base: Omit<SellerParcel, "timeline"> = {
      ref: "BNH-2611-0469",
      status: "READY_FOR_HANDOVER",
      mode: "CUSTOMER_PICKUP",
      shopName: "Librairie des Peuples",
      itemCount: 1,
      handoverLabel: "Samedi · 9 h – 12 h",
      delay: null,
      pickupWindow: null,
      pickupAddress: null,
      paidAt: "2026-11-26T15:02:00Z",
      acceptBy: "2026-11-26T17:02:00Z",
      acceptedAt: "2026-11-26T15:40:00Z",
      readyAt: "2026-11-27T09:20:00Z",
      handedOverAt: null,
      handedOverByAdmin: false,
      handoverBlocked: false,
      items: [],
      buyer: { name: "Aïcha Ndongo", district: null, addressLine: null, landmark: null, phone: "+237690123434", nthOrder: 1 },
      money: { booksXaf: 7500, deliveryFeeXaf: 0, shopFeeXaf: 0, payoutXaf: 7500 },
    };
    const parcel: SellerParcel = { ...base, timeline: timelineOf(base) };
    render(page(false, <ParcelView parcel={parcel} />));
    fireEvent.click(screen.getByRole("button", { name: "Remettre le colis" }));
    fetchMock.mockResolvedValueOnce(refused());
    await act(async () => fireEvent.change(screen.getByLabelText("Code de remise à 4 chiffres"), { target: { value: "0427" } }));

    await step();
    expect(screen.queryByText(/n’est plus validée|n’est plus disponible/)).toBeNull();

    fetchMock.mockResolvedValueOnce(json(204)).mockResolvedValueOnce(json(200, { ...parcel, status: "HANDED_OVER", handedOverAt: "2026-12-16T14:04:00Z" }));
    await accept();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Colis BNH-2611-0469 remis."));
    expect(urls()).toEqual(["/api/v1/seller/orders/BNH-2611-0469/handover", "/api/v1/me/terms", "/api/v1/seller/orders/BNH-2611-0469/handover"]);
  });
});
