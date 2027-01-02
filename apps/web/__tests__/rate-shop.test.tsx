import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OrderRating } from "@/lib/ratings";
import { renderWithIntl, renderWithSegment } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/orders/BNH-0101-0001", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { RateShop } = await import("@/components/reputation/rate-shop");

const OPEN: OrderRating = { open: true, until: "2027-01-08T09:00:00.000Z", signature: "Aïcha N.", mine: null };
const mine = (over: Partial<NonNullable<OrderRating["mine"]>> = {}): OrderRating => ({
  ...OPEN,
  open: false,
  mine: { stars: 4, tags: ["WELL_PACKED"], comment: "Livre bien emballé.", sentAt: "2027-01-01T09:00:00.000Z", published: false, publishAt: "2027-01-08T09:05:00.000Z", hidden: false, reply: null, ...over },
});
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Envoyer mon avis" }));

beforeEach(() => {
  vi.restoreAllMocks();
  refresh.mockReset();
  toast.error.mockReset();
});

describe("rating the shop (story 18-04)", () => {
  it("says what the shop sees and until when, and how the rating is signed", () => {
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />);
    expect(screen.getByRole("heading", { level: 2, name: "Votre avis sur Page 237" })).toBeInTheDocument();
    expect(screen.getByText("La boutique ne verra rien avant d'avoir donné le sien, ou avant le vendredi 8 janvier. Votre avis sera public, signé « Aïcha N. ».", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Un avis envoyé ne se modifie plus.")).toBeInTheDocument();
    expect(within(screen.getByRole("radiogroup", { name: "Votre note" })).getAllByRole("radio")).toHaveLength(5);
  });

  it("signs « Un lecteur » when the name cannot be published, with the order page's messages", () => {
    const { errors } = renderWithSegment(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={{ ...OPEN, signature: null }} />, "orders");
    expect(screen.getByText("Votre avis sera public, signé « Un lecteur ».", { exact: false })).toBeInTheDocument();
    expect(errors).toEqual([]);
  });

  it("a comment over 500 characters is said and cannot be sent", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const { errors } = renderWithSegment(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />, "orders");
    fireEvent.click(screen.getByRole("radio", { name: "5 sur 5" }));
    fireEvent.change(screen.getByLabelText("Commentaire, si vous voulez"), { target: { value: "a".repeat(501) } });
    expect(screen.getByRole("alert")).toHaveTextContent("Raccourcissez le texte : 500 caractères au plus.");
    expect(screen.getByRole("button", { name: "Envoyer mon avis" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("button", { name: "Envoyer mon avis" }).closest("form")!);
    expect(fetch).not.toHaveBeenCalled();
    expect(errors).toEqual([]);
  });

  it("rated from another tab: says so, reads again and shows the first rating", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(answer(409, { error: { code: "RATING_ALREADY_SENT" } })).mockResolvedValueOnce(answer(200, mine({ stars: 2, comment: "Le premier." })));
    const { errors } = renderWithSegment(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />, "orders");
    fireEvent.click(screen.getByRole("radio", { name: "5 sur 5" }));
    send();
    expect(await screen.findByText("Le premier.")).toBeInTheDocument();
    expect(errors).toEqual([]);
    expect(screen.getByText("2 sur 5")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Envoyer mon avis" })).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Votre avis est déjà envoyé.");
    expect(fetch).toHaveBeenLastCalledWith("/api/v1/orders/BNH-0101-0001/rating", expect.objectContaining({ cache: "no-store" }));
  });

  it("asks for a star before sending", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />);
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Choisissez une note.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the stars, the tags and the comment, then shows what was sent and when it will be public", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(201, mine()));
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />);
    fireEvent.click(screen.getByRole("radio", { name: "4 sur 5" }));
    fireEvent.click(screen.getByRole("button", { name: "Bien emballé" }));
    fireEvent.change(screen.getByLabelText("Commentaire, si vous voulez"), { target: { value: "Livre bien emballé." } });
    send();
    expect(await screen.findByText("Avis envoyé.")).toHaveFocus();
    expect(screen.getByText("4 sur 5")).toBeInTheDocument();
    expect(screen.getByText("Public dès que la boutique aura donné son avis, au plus tard le vendredi 8 janvier.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Envoyer mon avis" })).toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      "/api/v1/orders/BNH-0101-0001/rating",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ stars: 4, tags: ["WELL_PACKED"], comment: "Livre bien emballé." }) }),
    );
  });

  it("keeps what was typed after a refused contact detail, said in the page's words", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(400, { error: { code: "VALIDATION_FAILED", details: [{ field: "comment", rules: ["TEXT_CONTAINS_PHONE"] }] } }));
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />);
    fireEvent.click(screen.getByRole("radio", { name: "5 sur 5" }));
    const comment = screen.getByLabelText("Commentaire, si vous voulez");
    fireEvent.change(comment, { target: { value: "Appelez le 677 12 34 56" } });
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Retirez le numéro de téléphone : ce texte sera public.");
    expect(comment).toHaveValue("Appelez le 677 12 34 56");
  });

  it("says the window closed, and a failure without a code", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(answer(409, { error: { code: "RATING_WINDOW_CLOSED" } })).mockRejectedValueOnce(new Error("offline"));
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={OPEN} />);
    fireEvent.click(screen.getByRole("radio", { name: "1 sur 5" }));
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Le délai pour donner un avis est passé.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Envoyer mon avis" })).toBeEnabled());
    send();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("L'envoi n'a pas abouti. Réessayez."));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("once public, says since when; a hidden comment is said, and the stars stay", () => {
    renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={mine({ published: true, publishAt: "2027-01-03T09:00:00.000Z", hidden: true, comment: null })} />);
    expect(screen.getByText("Publié le dimanche 3 janvier.")).toBeInTheDocument();
    expect(screen.getByText("Votre commentaire a été masqué par Binah Shelf. Masquer le commentaire n'a pas changé votre note.")).toBeInTheDocument();
    expect(screen.getByText("4 sur 5")).toBeInTheDocument();
  });

  it("shows nothing once the window is over and nothing was sent", () => {
    const { container } = renderWithIntl(<RateShop orderRef="BNH-0101-0001" storeName="Page 237" view={{ ...OPEN, open: false }} />);
    expect(container).toBeEmptyDOMElement();
  });
});
