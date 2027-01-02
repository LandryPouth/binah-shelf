import { fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderRating } from "@/lib/ratings";
import { renderWithIntl, renderWithSegment } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/orders/BNH-0101-0001", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { RateReader } = await import("@/components/reputation/rate-reader");

const OPEN: OrderRating = { open: true, until: "2027-01-08T09:00:00.000Z", signature: null, mine: null };
const SENT: OrderRating = {
  ...OPEN,
  open: false,
  mine: { stars: null, tags: ["ON_TIME"], comment: null, sentAt: "2027-01-01T09:00:00.000Z", published: false, publishAt: "2027-01-08T09:05:00.000Z", hidden: false, reply: null },
};
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("the shop rating the reader (story 18-04)", () => {
  it("two tags only, no star, and says the shop's name is not shown", () => {
    renderWithIntl(<RateReader orderRef="BNH-0101-0001" buyerName="Aïcha Ngono" view={OPEN} />);
    expect(screen.getByRole("heading", { level: 2, name: "Votre avis sur Aïcha Ngono" })).toBeInTheDocument();
    expect(screen.getByText("Seul le lecteur verra ces mentions, mélangées à celles d'autres boutiques. Le nom de votre boutique n'apparaît pas.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("button", { name: "À l'heure" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Courtois" })).toBeInTheDocument();
  });

  it("asks for one tag at least, then sends the tags only", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(201, SENT));
    renderWithIntl(<RateReader orderRef="BNH-0101-0001" buyerName="Aïcha Ngono" view={OPEN} />);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choisissez au moins une mention.");
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "À l'heure" }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText("Avis envoyé.")).toBeInTheDocument();
    expect(screen.getByText("À l'heure")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/v1/seller/orders/BNH-0101-0001/rating", expect.objectContaining({ method: "POST", body: JSON.stringify({ tags: ["ON_TIME"] }) }));
  });

  it("rated from another tab: says so, reads again and shows the first rating", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(answer(409, { error: { code: "RATING_ALREADY_SENT" } })).mockResolvedValueOnce(answer(200, SENT));
    const { errors } = renderWithSegment(<RateReader orderRef="BNH-0101-0001" buyerName="Aïcha Ngono" view={OPEN} />, "sellerParcel");
    fireEvent.click(screen.getByRole("button", { name: "Courtois" }));
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText("Avis envoyé.")).toBeInTheDocument();
    expect(screen.getByText("À l'heure")).toBeInTheDocument();
    expect(screen.queryByText("Courtois")).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Votre avis est déjà envoyé.");
    expect(errors).toEqual([]);
    expect(fetch).toHaveBeenLastCalledWith("/api/v1/seller/orders/BNH-0101-0001/rating", expect.objectContaining({ cache: "no-store" }));
  });

  it("shows nothing once the window is over and nothing was sent", () => {
    const { container } = renderWithIntl(<RateReader orderRef="BNH-0101-0001" buyerName="Aïcha Ngono" view={{ ...OPEN, open: false }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
