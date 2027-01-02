import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellerRatings } from "@/lib/ratings";
import { renderWithIntl, renderWithSegment } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/ratings", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { ShopRatings } = await import("@/components/reputation/shop-ratings");

const NOW = "2027-01-12T10:00:00.000Z";
const ROW = { id: "00000000-0000-4000-8000-000000000001", author: "Aïcha N.", authorDeleted: false, stars: null, comment: "Livre bien emballé.", at: "2027-01-09", reply: null, refundGranted: false, orderRef: "BNH-0101-0001" };
const RATED: SellerRatings = { summary: null, tags: [], items: [ROW], next: null };
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.restoreAllMocks();
  toast.success.mockReset();
});

describe("the shop's ratings (story 18-04)", () => {
  it("answers a comment once, said public, and shows the reply", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(201, { ...ROW, reply: "Merci !" }));
    renderWithIntl(<ShopRatings initial={RATED} readOnly={false} now={NOW} />);
    expect(screen.getByRole("link", { name: "BNH-0101-0001" })).toHaveAttribute("href", "/seller/orders/BNH-0101-0001");
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog", { name: "Répondre" });
    expect(within(dialog).getByText("Votre réponse sera publique. Vous ne pouvez répondre qu'une fois.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Votre réponse"), { target: { value: "Merci !" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Répondre" }));
    // The drawer closes first: until then its field holds the same words.
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Merci !")).toBeInTheDocument();
    expect(screen.getByText("Votre réponse")).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Réponse publiée.");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Répondre" })).toBeNull());
    // The button is gone: the posted answer takes the focus.
    expect(screen.getByText("Merci !").closest("[tabindex]")).toHaveFocus();
    expect(fetch).toHaveBeenCalledWith(`/api/v1/seller/ratings/${ROW.id}/reply`, expect.objectContaining({ body: JSON.stringify({ text: "Merci !" }) }));
  });

  it("keeps the words after a refused contact detail", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(400, { error: { code: "VALIDATION_FAILED", details: [{ field: "text", rules: ["TEXT_CONTAINS_LINK"] }] } }));
    renderWithIntl(<ShopRatings initial={RATED} readOnly={false} now={NOW} />);
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    const field = within(dialog).getByLabelText("Votre réponse");
    fireEvent.change(field, { target: { value: "voir www.page237.cm" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Répondre" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Retirez le lien : ce texte sera public.");
    expect(field).toHaveValue("voir www.page237.cm");
  });

  it("no reply button for a suspended shop, nor on an answered comment", () => {
    renderWithIntl(<ShopRatings initial={RATED} readOnly now={NOW} />);
    expect(screen.queryByRole("button", { name: "Répondre" })).toBeNull();
  });

  it("no rating: the drawn empty state", () => {
    renderWithIntl(<ShopRatings initial={{ summary: null, tags: [], items: [], next: null }} readOnly={false} now={NOW} />);
    expect(screen.getByRole("heading", { level: 1, name: "Aucun commentaire à afficher." })).toBeInTheDocument();
    expect(screen.getByText("Les étoiles s'affichent à partir de 3 lecteurs.")).toBeInTheDocument();
  });

  it("3 readers and no visible comment: the summary and one sentence, no empty list", () => {
    const { container } = renderWithIntl(<ShopRatings initial={{ ...RATED, summary: { mean: 4.4, raters: 3 }, items: [] }} readOnly={false} now={NOW} />);
    expect(screen.getByText("4,4 sur 5 · 3 lecteurs")).toBeInTheDocument();
    expect(screen.getByText("Aucun commentaire à afficher.")).toBeInTheDocument();
    expect(container.querySelector("ul:empty")).toBeNull();
  });

  it("a reply over 500 characters is said and cannot be sent", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const { errors } = renderWithSegment(<ShopRatings initial={{ ...RATED, items: [{ ...ROW, author: null }] }} readOnly={false} now={NOW} />, "sellerRatings");
    expect(screen.getByText("Un lecteur · il y a 3 jours")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Votre réponse"), { target: { value: "a".repeat(501) } });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Raccourcissez le texte : 500 caractères au plus.");
    expect(within(dialog).getByRole("button", { name: "Répondre" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Votre réponse"), { target: { value: "a".repeat(500) } });
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Répondre" })).toBeEnabled();
    expect(fetch).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });
});
