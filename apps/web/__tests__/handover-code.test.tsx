import type { Order } from "@binah/openapi-client";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";
import { timelineOf } from "./order-timeline-fixture";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => "/orders/BNH-1212-0001",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }));

const { OrderView } = await import("@/components/cart/order-view");
const { CLIENT_NAMESPACES, pickMessages } = await import("@/lib/client-messages");

/** Aïcha's order BNH-1212-0001 at Page 237, ready for pickup. */
function order(over: Partial<Order> = {}): Order {
  const merged: Omit<Order, "timeline"> & Partial<Pick<Order, "timeline">> = {
    ref: "BNH-1212-0001",
    status: "READY_FOR_HANDOVER",
    mode: "CUSTOMER_PICKUP",
    store: { slug: "page-237", name: "Page 237", district: "Bastos", address: "Rue 1.839, Bastos" },
    items: [
      { listingId: null, quantity: 1, unitPriceXaf: 6500, title: "Les Impatientes", author: "Djaïli Amadou Amal", editionLabel: null, isbn: null, language: "fr", condition: "GOOD", photoUrl: null },
      { listingId: null, quantity: 1, unitPriceXaf: 4000, title: "Kirikou", author: "Michel Ocelot", editionLabel: null, isbn: null, language: "fr", condition: "NEW", photoUrl: null },
    ],
    booksXaf: 10500,
    deliveryFeeXaf: 0,
    serviceFeeXaf: 0,
    totalXaf: 10500,
    holdExpiresAt: "2026-12-12T09:15:00.000Z",
    createdAt: "2026-12-12T09:00:00.000Z",
    handover: null,
    history: [{ from: null, to: "PENDING_PAYMENT", at: "2026-12-12T09:00:00.000Z" }],
    contact: null,
    handoverCode: "0427",
    handedOverAt: null,
    handoverCodeRenewalsLeft: 3,
    handoverBlocked: false,
    handedOverByAdmin: false,
    ...over,
  };
  return { timeline: timelineOf(merged), ...merged };
}

function renderOrder(value: Order, locale: "fr" | "en" = "fr") {
  const all = locale === "fr" ? messages : (english as unknown as typeof messages);
  const onError = vi.fn();
  render(
    <NextIntlClientProvider locale={locale} messages={pickMessages(all, CLIENT_NAMESPACES.orders)} onError={onError} timeZone="Africa/Douala">
      <OrderView order={value} readerName="Aïcha N." />
    </NextIntlClientProvider>,
  );
  return { onError };
}

const codeBlock = () => screen.getByRole("region", { name: "Votre code de remise" });
const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

describe("« Votre code de remise » (story 09-01, board Suivi-mobile): the reader's side", () => {
  it("ready: the 4 digits, hidden until « J’ai vérifié », spaced; the checks first; the leading zero kept", () => {
    const { onError } = renderOrder(order());
    const block = codeBlock();
    expect(text(block)).toContain("Donnez-le seulement après avoir vérifié vos livres.");
    expect(text(block)).toContain("Ce sont bien les 2 livres commandés");
    // Hidden at first: no digit on the screen until the reader asks.
    expect(block.querySelector("[data-digit]")).toBeNull();
    expect(screen.queryByText("0")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "J’ai vérifié, afficher le code" }));
    const digits = screen.getByRole("group", { name: "Code 0 4 2 7" });
    expect([...digits.querySelectorAll("[data-digit]")].map((digit) => digit.textContent)).toEqual(["0", "4", "2", "7"]);
    expect(text(block)).toContain("Dites ces 4 chiffres au libraire de Page 237 au retrait.");
    fireEvent.click(screen.getByRole("button", { name: "Masquer le code" }));
    expect(screen.queryByRole("group", { name: "Code 0 4 2 7" })).toBeNull();
    expect(onError).not.toHaveBeenCalled();
  });

  it("delivery: the words follow the mode (« livraison »)", () => {
    renderOrder(order({ mode: "SELLER_DELIVERY" }));
    fireEvent.click(screen.getByRole("button", { name: "J’ai vérifié, afficher le code" }));
    expect(text(codeBlock())).toContain("Dites ces 4 chiffres à la personne qui vous livre pour Page 237.");
  });

  it("no code from the API (not ready, or someone else’s order): no block", () => {
    renderOrder(order({ status: "ACCEPTED", handoverCode: null }));
    expect(screen.queryByRole("region", { name: "Votre code de remise" })).toBeNull();
    expect(screen.queryByRole("button", { name: /afficher le code/ })).toBeNull();
  });

  it("handed over: « Remise le 16 déc. à 15 h 04 » with the mode, no code; English too", () => {
    renderOrder(order({ status: "HANDED_OVER", handoverCode: null, handedOverAt: "2026-12-16T14:04:00.000Z" }));
    expect(screen.queryByRole("region", { name: "Votre code de remise" })).toBeNull();
    expect(text(screen.getByRole("status"))).toContain("Remise le 16 déc. à 15 h 04 · retrait à la boutique");
  });

  it("English: the block and the handover line", () => {
    const { onError } = renderOrder(order({ mode: "SELLER_DELIVERY" }), "en");
    expect(screen.getByRole("region", { name: "Your handover code" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "I’ve checked, show the code" }));
    expect(screen.getByRole("group", { name: "Code 0 4 2 7" })).toBeTruthy();
    expect(onError).not.toHaveBeenCalled();
  });

  it("English: handed over by delivery", () => {
    renderOrder(order({ mode: "SELLER_DELIVERY", status: "HANDED_OVER", handoverCode: null, handedOverAt: "2026-12-16T14:04:00.000Z" }), "en");
    expect(text(screen.getByRole("status"))).toContain("Handed over on 16 Dec at 15:04 · delivery");
  });
});

describe("« Obtenir un nouveau code » (story 09-03, board Suivi-mobile): the code lost or blocked", () => {
  const calls: { url: string; method: string }[] = [];
  let reply: () => Response = () => Response.json(order({ handoverCode: "8812", handoverCodeRenewalsLeft: 2 }));
  beforeEach(() => {
    refresh.mockReset();
    calls.length = 0;
    reply = () => Response.json(order({ handoverCode: "8812", handoverCodeRenewalsLeft: 2 }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, method: init?.method ?? "GET" });
        return reply();
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("under the code: the link and the renewals left; a click asks the API, toasts, and reads the page again", async () => {
    const { toast } = await import("sonner");
    const { onError } = renderOrder(order());
    expect(text(codeBlock())).toContain("Encore 3 nouveaux codes possibles.");
    fireEvent.click(screen.getByRole("button", { name: "Obtenir un nouveau code" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Nouveau code prêt. L’ancien ne marche plus."));
    expect(calls).toEqual([{ url: "/api/v1/orders/BNH-1212-0001/handover-code/renew", method: "POST" }]);
    expect(onError).not.toHaveBeenCalled();
    // The page is read again, so the new code shows (review 2, P3).
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("the 4th refused (409 HANDOVER_CODE_RENEW_LIMIT): the API's refusal in the page's words", async () => {
    const { toast } = await import("sonner");
    reply = () => Response.json({ error: { code: "HANDOVER_CODE_RENEW_LIMIT", message: "…" } }, { status: 409 });
    renderOrder(order({ handoverCodeRenewalsLeft: 1 }));
    expect(text(codeBlock())).toContain("Encore 1 nouveau code possible.");
    fireEvent.click(screen.getByRole("button", { name: "Obtenir un nouveau code" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Vous avez déjà demandé 3 nouveaux codes pour cette commande."));
  });

  it("no renewal left: no link, Binah Shelf can confirm instead", () => {
    renderOrder(order({ handoverCodeRenewalsLeft: 0 }));
    expect(screen.queryByRole("button", { name: "Obtenir un nouveau code" })).toBeNull();
    expect(text(codeBlock())).toContain("Vous avez déjà demandé 3 nouveaux codes.");
    // The way to reach Binah Shelf (review 1, P3): the help page's contact block.
    expect(screen.getByRole("link", { name: "l’aide" })).toHaveAttribute("href", expect.stringMatching(/\/help#contact$/));
  });

  it("blocked: the code hides, the notice says why, the new code is the main action; English too", () => {
    renderOrder(order({ handoverBlocked: true, handoverCodeRenewalsLeft: 2 }));
    expect(text(codeBlock())).toContain("Trop de codes faux ont été tapés : ce code est bloqué.");
    expect(screen.queryByRole("button", { name: "J’ai vérifié, afficher le code" })).toBeNull();
    expect(screen.getByRole("button", { name: "Obtenir un nouveau code" })).toBeTruthy();
  });

  it("blocked with no new code left: never says to ask one, points to Binah Shelf; English too (browser check, review 2)", () => {
    renderOrder(order({ handoverBlocked: true, handoverCodeRenewalsLeft: 0 }));
    expect(text(codeBlock())).toContain("Trop de codes faux ont été tapés : ce code est bloqué.");
    expect(text(codeBlock())).not.toContain("Demandez-en un nouveau");
    expect(text(codeBlock())).toContain("Vous avez déjà demandé 3 nouveaux codes.");
    expect(screen.queryByRole("button", { name: "Obtenir un nouveau code" })).toBeNull();
    cleanup();
    const { onError } = renderOrder(order({ handoverBlocked: true, handoverCodeRenewalsLeft: 0 }), "en");
    const block = text(screen.getByRole("region", { name: "Your handover code" }));
    expect(block).toContain("this code is blocked");
    expect(block).not.toContain("Ask for a new one");
    expect(onError).not.toHaveBeenCalled();
  });

  it("blocked, in English", () => {
    const { onError } = renderOrder(order({ handoverBlocked: true, handoverCodeRenewalsLeft: 2 }), "en");
    expect(text(screen.getByRole("region", { name: "Your handover code" }))).toContain("this code is blocked");
    expect(screen.getByRole("button", { name: "Get a new code" })).toBeTruthy();
    expect(onError).not.toHaveBeenCalled();
  });

  it("handed over by the owner: « Remise confirmée par Binah Shelf » under the line; English too", () => {
    renderOrder(order({ status: "HANDED_OVER", handoverCode: null, handedOverAt: "2026-12-16T14:04:00.000Z", handedOverByAdmin: true }));
    expect(text(screen.getByRole("status"))).toContain("Remise confirmée par Binah Shelf");
  });

  it("handed over by the owner, in English", () => {
    renderOrder(order({ status: "HANDED_OVER", handoverCode: null, handedOverAt: "2026-12-16T14:04:00.000Z", handedOverByAdmin: true }), "en");
    expect(text(screen.getByRole("status"))).toContain("Handover confirmed by Binah Shelf");
  });

  const HANDED_AT = "2026-12-16T14:04:00.000Z";

  it("the timeline names Binah Shelf, not the plain « Remise », when the owner confirmed (review 1, P3; review 2, P2 on 09-02's timeline)", () => {
    renderOrder(order({ status: "HANDED_OVER", handoverCode: null, handedOverAt: HANDED_AT, handedOverByAdmin: true, timeline: timelineOf({ status: "HANDED_OVER", paidAt: "2026-12-12T09:05:00.000Z", acceptedAt: "2026-12-12T10:00:00.000Z", readyAt: "2026-12-13T09:00:00.000Z", handedOverAt: HANDED_AT }) }));
    const timeline = document.querySelector("[data-slot=order-timeline]") as HTMLElement;
    const last = [...timeline.querySelectorAll("li")].at(-1) as HTMLElement;
    expect(text(last)).toContain("Remise confirmée par Binah Shelf");
    expect(last.getAttribute("data-state")).toBe("done");
  });

  it("a handover by the shop's code keeps 09-02's plain « Remise » on the timeline", () => {
    renderOrder(order({ status: "HANDED_OVER", handoverCode: null, handedOverAt: HANDED_AT, handedOverByAdmin: false, timeline: timelineOf({ status: "HANDED_OVER", paidAt: "2026-12-12T09:05:00.000Z", acceptedAt: "2026-12-12T10:00:00.000Z", readyAt: "2026-12-13T09:00:00.000Z", handedOverAt: HANDED_AT }) }));
    const timeline = document.querySelector("[data-slot=order-timeline]") as HTMLElement;
    expect(text(timeline)).not.toContain("Binah Shelf");
    expect(text([...timeline.querySelectorAll("li")].at(-1) as HTMLElement)).toContain("Remise");
  });
});
