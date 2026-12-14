import type { Order } from "@binah/openapi-client";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import en from "../messages/en.json";
import { describe, expect, it } from "vitest";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { renderWithIntl } from "./intl";
import { timelineOf } from "./order-timeline-fixture";

const PAID = "2026-11-26T13:04:00.000Z";
const ACCEPTED = "2026-11-26T15:40:00.000Z";
const READY = "2026-11-27T08:15:00.000Z";
const ready = timelineOf({ status: "READY_FOR_HANDOVER", paidAt: PAID, acceptedAt: ACCEPTED, readyAt: READY });
const text = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ");

/** In English, with the English messages (`renderWithIntl` always reads the French ones). */
const inEnglish = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {ui}
    </NextIntlClientProvider>,
  );

function steps(name = "Où en est la commande") {
  return within(screen.getByRole("region", { name })).getAllByRole("listitem");
}

describe("« Où en est la commande » (story 09-02, boards Suivi and Suivi-mobile)", () => {
  it("an accepted then ready order: « Payée · Acceptée · Prête » with their day and time in Douala, the ready step current, « Remise » muted with no time", () => {
    renderWithIntl(<OrderTimeline timeline={ready} mode="CUSTOMER_PICKUP" />);
    const [paid, accepted, prepared, handedOver] = steps();
    expect(text(paid!)).toBe("Payée26 nov. · 14 h 04");
    expect(text(accepted!)).toBe("Acceptée26 nov. · 16 h 40");
    expect(text(prepared!)).toBe("Prête au retrait27 nov. · 9 h 15");
    expect(prepared).toHaveAttribute("aria-current", "step");
    expect(text(handedOver!)).toBe("Remise");
    expect(handedOver).toHaveAttribute("data-state", "upcoming");
    expect(handedOver!.querySelector(".text-muted")).not.toBeNull();
  });

  it("the ready step follows the mode, in French and in English", () => {
    const fr = renderWithIntl(<OrderTimeline timeline={ready} mode="SELLER_DELIVERY" />);
    expect(text(steps()[2]!)).toContain("Prête à être livrée");
    fr.unmount();
    const delivery = inEnglish(<OrderTimeline timeline={ready} mode="SELLER_DELIVERY" />);
    expect(text(steps("Where the order stands")[2]!)).toContain("Ready to be delivered");
    delivery.unmount();
    inEnglish(<OrderTimeline timeline={ready} mode="CUSTOMER_PICKUP" />);
    const [paid, , prepared] = steps("Where the order stands");
    expect(text(prepared!)).toBe("Ready for pickup27 Nov · 09:15");
    expect(text(paid!)).toBe("Paid26 Nov · 14:04");
  });

  it.each([
    ["CANCELLED", "Commande annulée"],
    ["PAYMENT_EXPIRED", "Paiement non reçu : livres remis en rayon"],
  ] as const)("a %s order shows its end and no step", (status, words) => {
    const history: Order["history"] = [
      { from: null, to: "PENDING_PAYMENT", at: "2026-11-26T13:00:00.000Z" },
      { from: "PENDING_PAYMENT", to: status, at: "2026-11-26T13:15:00.000Z" },
    ];
    renderWithIntl(<OrderTimeline timeline={timelineOf({ status, history })} mode="CUSTOMER_PICKUP" />);
    const region = screen.getByRole("region", { name: "Où en est la commande" });
    expect(text(region)).toBe(`Où en est la commande${words}26 nov. · 14 h 15`);
    expect(within(region).queryByRole("listitem")).toBeNull();
  });

  it("nothing while the order awaits payment", () => {
    const { container } = renderWithIntl(<OrderTimeline timeline={timelineOf({ status: "PENDING_PAYMENT" })} mode="CUSTOMER_PICKUP" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("handed over: every step done, nothing current", () => {
    renderWithIntl(<OrderTimeline timeline={timelineOf({ status: "HANDED_OVER", paidAt: PAID, acceptedAt: ACCEPTED, readyAt: READY, handedOverAt: "2026-11-27T09:12:00.000Z" })} mode="SELLER_DELIVERY" />);
    expect(steps().map((step) => step.getAttribute("data-state"))).toEqual(["done", "done", "done", "done"]);
    expect(screen.queryByRole("listitem", { current: "step" })).toBeNull();
  });
});
