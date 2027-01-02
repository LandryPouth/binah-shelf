import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicRating, StoreRatings } from "@/lib/ratings";
import { renderWithIntl, renderWithSegment } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/stores/page-237", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { StoreRatingsSection } = await import("@/components/reputation/store-ratings");

const NOW = "2027-01-12T10:00:00.000Z";
const row = (over: Partial<PublicRating> = {}): PublicRating => ({
  id: "00000000-0000-4000-8000-000000000001",
  author: "Aïcha N.",
  authorDeleted: false,
  stars: 4,
  comment: "Livre bien emballé.",
  at: "2027-01-09",
  reply: null,
  refundGranted: false,
  ...over,
});
const RATED: StoreRatings = {
  summary: { mean: 4.4, raters: 3 },
  tags: [{ tag: "WELL_PACKED", count: 2 }],
  items: [row({ reply: "Merci !", refundGranted: true }), row({ id: "00000000-0000-4000-8000-000000000002", author: null, authorDeleted: true, comment: "Ponctuel." })],
  next: null,
};
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const show = (initial: StoreRatings, admin = false, locale: "fr" | "en" = "fr") =>
  renderWithIntl(<StoreRatingsSection slug="page-237" storeName="Page 237" initial={initial} admin={admin} now={NOW} />, locale);

beforeEach(() => {
  vi.restoreAllMocks();
  toast.success.mockReset();
});

describe("a shop's public ratings (story 18-04)", () => {
  it("says the mean with one decimal and the readers, the tags with their counts, and each comment", () => {
    show(RATED);
    expect(screen.getByRole("heading", { level: 2, name: "Avis des lecteurs" })).toBeInTheDocument();
    expect(screen.getByText("4,4 sur 5 · 3 lecteurs")).toBeInTheDocument();
    expect(screen.getByText("Bien emballé")).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("listitem").filter((item) => item.dataset.slot === "rating");
    expect(within(first!).getByText("4 sur 5")).toBeInTheDocument();
    expect(within(first!).getByText("Aïcha N. · il y a 3 jours")).toBeInTheDocument();
    expect(within(first!).getByText("Réponse de Page 237")).toBeInTheDocument();
    expect(within(first!).getByText("Remboursement accordé")).toBeInTheDocument();
    expect(within(second!).getByText("Compte supprimé · il y a 3 jours")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Masquer" })).toBeNull();
  });

  it("under 3 readers, no star anywhere, and says from when they appear", () => {
    show({ summary: null, tags: [], items: [row({ stars: null })], next: null });
    expect(screen.getByText("Les étoiles s'affichent à partir de 3 lecteurs.")).toBeInTheDocument();
    expect(screen.queryByText(/sur 5/)).toBeNull();
    expect(screen.getByText("Livre bien emballé.")).toBeInTheDocument();
  });

  // 0, 1 or 2 published ratings without a comment look the same from here: the sentence is true of each.
  it("no comment and under 3 readers: the title, an empty shelf and one sentence that stays true", () => {
    const { container } = show({ summary: null, tags: [], items: [], next: null });
    expect(screen.getByText("Aucun commentaire à afficher. Les étoiles s'affichent à partir de 3 lecteurs.")).toBeInTheDocument();
    expect(screen.queryByText(/Pas encore d'avis/)).toBeNull();
    expect(container.querySelector("[aria-hidden=true]")).not.toBeNull();
  });

  it("3 readers and no visible comment: the summary and one sentence, no empty list", () => {
    const { container } = show({ ...RATED, items: [] });
    expect(screen.getByText("4,4 sur 5 · 3 lecteurs")).toBeInTheDocument();
    expect(screen.getByText("Aucun commentaire à afficher.")).toBeInTheDocument();
    expect(container.querySelector("ul:empty")).toBeNull();
  });

  it.each([
    ["3 readers", RATED.summary, "Aucun commentaire à afficher."],
    ["under 3 readers", null, "Aucun commentaire à afficher. Les étoiles s'affichent à partir de 3 lecteurs."],
  ])("%s, the last comment hidden: says so at once", async (_, summary, sentence) => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(200, { id: row().id, hiddenAt: NOW }));
    const { container } = show({ summary, tags: [], items: [row()], next: null }, true);
    fireEvent.click(screen.getByRole("button", { name: "Masquer" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Raison, gardée au journal"), { target: { value: "Injure" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Masquer" }));
    expect(await screen.findByText(sentence)).toBeInTheDocument();
    expect(container.querySelector("ul:empty")).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Avis des lecteurs" })).toHaveFocus());
  });

  it("says « aujourd'hui » on the day of publication, never « dans 0 jour »", () => {
    show({ ...RATED, items: [row({ at: "2027-01-12" })] });
    expect(screen.getByText("Aïcha N. · aujourd'hui")).toBeInTheDocument();
  });

  it("in English", () => {
    show(RATED, false, "en");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBeTruthy();
  });

  it("a name that cannot be published is « Un lecteur », never « Compte supprimé »", () => {
    show({ ...RATED, items: [row({ author: null })] });
    expect(screen.getByText("Un lecteur · il y a 3 jours")).toBeInTheDocument();
    expect(screen.queryByText(/Compte supprimé/)).toBeNull();
  });

  it("the same in English", () => {
    const { errors } = renderWithSegment(<StoreRatingsSection slug="page-237" storeName="Page 237" initial={{ ...RATED, items: [row({ author: null })] }} admin={false} now={NOW} />, "stores", "en");
    expect(screen.getByText(/^A reader · /)).toBeInTheDocument();
    expect(errors).toEqual([]);
  });

  it("with the messages the shop's page really sends to the browser, « Masquer » has all its words", async () => {
    const { errors } = renderWithSegment(<StoreRatingsSection slug="page-237" storeName="Page 237" initial={{ ...RATED, items: [row({ author: null })] }} admin now={NOW} />, "stores");
    fireEvent.click(screen.getByRole("button", { name: "Masquer" }));
    const dialog = await screen.findByRole("dialog", { name: "Masquer ce commentaire ?" });
    expect(within(dialog).getByRole("button", { name: "Fermer" })).toBeInTheDocument();
    expect(errors).toEqual([]);
  });

  it("« Voir plus d'avis » adds the next page", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(200, { ...RATED, items: [row({ id: "00000000-0000-4000-8000-000000000003", comment: "Très bien." })], next: null }));
    show({ ...RATED, next: "abc" });
    fireEvent.click(screen.getByRole("button", { name: "Voir plus d'avis" }));
    expect(await screen.findByText("Très bien.")).toBeInTheDocument();
    expect(screen.getByText("Livre bien emballé.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Voir plus d'avis" })).toBeNull();
    expect(fetch).toHaveBeenCalledWith("/api/v1/stores/page-237/ratings?cursor=abc", expect.anything());
  });

  it("the owner hides a comment with a reason", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(200, { id: RATED.items[0]!.id, hiddenAt: NOW }));
    show(RATED, true);
    fireEvent.click(screen.getAllByRole("button", { name: "Masquer" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Masquer ce commentaire ?" });
    expect(within(dialog).getByText("Le texte et la réponse disparaissent. Les étoiles restent.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Raison, gardée au journal"), { target: { value: "Injure" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Masquer" }));
    await waitFor(() => expect(screen.queryByText("Livre bien emballé.")).toBeNull());
    // The button that opened the dialog is gone with its comment.
    expect(screen.getByRole("heading", { level: 2, name: "Avis des lecteurs" })).toHaveFocus();
    expect(fetch).toHaveBeenCalledWith(`/api/v1/admin/ratings/${RATED.items[0]!.id}/hide`, expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "Injure" }) }));
  });

  it("without the second factor, sends the owner to the desk", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(403, { error: { code: "SECOND_FACTOR_REQUIRED" } }));
    show(RATED, true);
    fireEvent.click(screen.getAllByRole("button", { name: "Masquer" })[0]!);
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Raison, gardée au journal"), { target: { value: "Injure" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Masquer" }));
    expect(await within(dialog).findByText("Ouvrez d'abord le guichet avec votre code.", { exact: false })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Ouvrir le guichet" })).toHaveAttribute("href", "/admin");
    expect(screen.getByText("Livre bien emballé.")).toBeInTheDocument();
  });
});
