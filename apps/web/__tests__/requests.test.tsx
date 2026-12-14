import type { MyRequest, SellerRequest } from "@binah/openapi-client";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const push = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, push, replace: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/requests", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, push, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { RequestForm } = await import("@/components/requests/request-form");
const { MyRequests } = await import("@/components/requests/my-requests");
const { SellerRequests } = await import("@/components/seller/requests/seller-requests");
const { answerRequest, postRequest } = await import("@/lib/requests");

const NOW = new Date("2026-12-13T12:00:00.000Z");
const REQUEST: MyRequest = {
  id: "8f1d2c3b-0000-4000-8000-000000000001",
  title: "Le Monde s'effondre",
  author: null,
  details: null,
  city: "YAOUNDE",
  status: "OPEN",
  acceptedCondition: "ANY",
  budgetXaf: null,
  school: false,
  supportCount: 0,
  found: null,
  photoUrl: null,
  createdAt: "2026-12-13T09:00:00.000Z",
  expiresAt: "2027-02-11T09:00:00.000Z",
  answers: [],
};
const ASKED: SellerRequest = {
  id: REQUEST.id,
  title: REQUEST.title,
  author: null,
  details: null,
  city: "YAOUNDE",
  createdAt: REQUEST.createdAt,
  readers: 1,
  budgetXaf: null,
  acceptedCondition: "ANY",
  school: false,
  onMyShelves: false,
  suggestedPriceXaf: null,
  book: null,
  answeredByMe: false,
  reportedByMe: false,
  myPriceXaf: null,
  myAnswer: null,
};

const answer = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ask, answer, see the answer (story 11-01)", () => {
  it("publish and see the answer", async () => {
    const send = vi.fn(async () => ({ ok: true }) as const);
    renderWithIntl(<RequestForm signedIn send={send} />);
    fireEvent.change(screen.getByLabelText("Titre du livre"), { target: { value: "  Le Monde s'effondre " } });
    fireEvent.click(screen.getByRole("radio", { name: "Yaoundé" }));
    fireEvent.click(screen.getByRole("button", { name: "Publier ma demande" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith({ title: "Le Monde s'effondre", city: "YAOUNDE", acceptedCondition: "ANY", school: false }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Demande publiée. Les boutiques de Yaoundé la voient.");
    expect(screen.getByLabelText("Titre du livre")).toHaveValue("");

    // Before an answer: « En recherche »; after Page 237's: « Trouvé chez Page 237 · 5 500 F ».
    const before = renderWithIntl(<MyRequests items={[REQUEST]} signInHref="/requests" now={NOW} />);
    expect(screen.getByText("En recherche")).toBeInTheDocument();
    before.unmount();
    renderWithIntl(
      <MyRequests items={[{ ...REQUEST, answers: [{ shopName: "Page 237", priceXaf: 5500, answeredAt: "2026-12-13T10:00:00.000Z", condition: null, availability: null, overBudget: false }] }]} signInHref="/requests" now={NOW} />,
    );
    expect(screen.getByText(/^Trouvé chez Page 237 · 5\s500\sF$/)).toBeInTheDocument();
    expect(screen.queryByText("En recherche")).not.toBeInTheDocument();
  });

  it("signed out, « Publier ma demande » opens the sign-in modal and comes back to /requests", async () => {
    const send = vi.fn();
    renderWithIntl(<RequestForm signedIn={false} send={send} />);
    fireEvent.click(screen.getByRole("button", { name: "Publier ma demande" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    const href = push.mock.calls[0]![0] as string;
    expect(new URLSearchParams(href.split("?")[1]).get("modal")).toBe("login");
    expect(new URLSearchParams(href.split("?")[1]).get("next")).toBe("/requests");
    expect(send).not.toHaveBeenCalled();
  });

  it("a title too short is said before sending; the contact guard's refusal is said in words", async () => {
    const send = vi.fn(async () => ({ ok: false, error: "refused", failure: { code: "TEXT_CONTAINS_PHONE", status: 400 } }) as const);
    renderWithIntl(<RequestForm signedIn send={send} />);
    fireEvent.change(screen.getByLabelText("Titre du livre"), { target: { value: "a" } });
    fireEvent.click(screen.getByRole("button", { name: "Publier ma demande" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Écrivez au moins 2 caractères.");
    expect(send).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Titre du livre"), { target: { value: "Appelez le 6 77 12 34 56" } });
    fireEvent.click(screen.getByRole("button", { name: "Publier ma demande" }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(await screen.findByRole("alert")).not.toHaveTextContent("Écrivez au moins");
    expect(screen.getByLabelText("Titre du livre")).toHaveAttribute("aria-invalid", "true");
  });

  it("« Mes demandes » is never blank: signed out and none yet each say so", () => {
    const { unmount } = renderWithIntl(<MyRequests items={[]} signedOut signInHref="/requests?modal=login" now={NOW} />);
    expect(screen.getByText("Connectez-vous pour suivre vos demandes.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Se connecter" })).toBeInTheDocument();
    unmount();
    renderWithIntl(<MyRequests items={[]} signInHref="/requests" now={NOW} />);
    expect(screen.getByText("Aucune demande pour l’instant.")).toBeInTheDocument();
  });

  it("the shop answers « Je l'ai » with a price, once", async () => {
    const send = vi.fn(async () => ({ ok: true }) as const);
    renderWithIntl(<SellerRequests items={[ASKED, { ...ASKED, id: "8f1d2c3b-0000-4000-8000-000000000002", title: "Petit Pays", answeredByMe: true }]} send={send} />);
    expect(screen.getByText("Vous avez répondu")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Je l’ai" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Je l’ai" }));
    fireEvent.change(screen.getByLabelText("Votre prix"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer au lecteur" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Un prix entre 100\sF et 500\s000\sF\./);
    expect(send).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Votre prix"), { target: { value: "5 500" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer au lecteur" }));
    await waitFor(() => expect(send).toHaveBeenCalledWith(ASKED.id, { priceXaf: 5500, condition: "NEW", availability: "IN_SHOP" }));
    expect(await screen.findByText(/^Vous avez répondu · 5\s500\sF$/)).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith("Réponse envoyée : le lecteur la voit dans « Mes demandes ».");
  });

  it("ALREADY_ANSWERED from the API is said in words", async () => {
    const send = vi.fn(async () => ({ ok: false, error: "refused", failure: { code: "ALREADY_ANSWERED", status: 409 } }) as const);
    renderWithIntl(<SellerRequests items={[ASKED]} send={send} />);
    fireEvent.click(screen.getByRole("button", { name: "Je l’ai" }));
    fireEvent.change(screen.getByLabelText("Votre prix"), { target: { value: "5500" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer au lecteur" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Votre boutique a déjà répondu à cette demande.");
    // The row turns answered (review 11-01 round 2): no price form left open, the page reloaded for the price on record.
    expect(screen.getByText("Vous avez répondu")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Je l’ai" })).toBeNull();
    expect(screen.queryByLabelText("Votre prix")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it("after a reload, an answered row still shows its price (myPriceXaf)", () => {
    renderWithIntl(<SellerRequests items={[{ ...ASKED, answeredByMe: true, myPriceXaf: 4200 }]} send={vi.fn()} />);
    expect(screen.getByText(/^Vous avez répondu · 4\s200\sF$/)).toBeInTheDocument();
  });

  it("the browser calls go through the site's origin and read 401, 429 and refusals", async () => {
    const ok = answer(201);
    expect(await postRequest({ title: "Petit Pays", city: "DOUALA" }, ok)).toEqual({ ok: true });
    expect(ok).toHaveBeenCalledWith("/api/v1/requests", expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "Petit Pays", city: "DOUALA" }) }));
    expect(await postRequest({ title: "Petit Pays", city: "DOUALA" }, answer(429))).toEqual({ ok: false, error: "rateLimited" });
    const refused = await answerRequest(ASKED.id, { priceXaf: 5500, condition: "NEW", availability: "IN_SHOP" }, answer(409, { error: { code: "ALREADY_ANSWERED" } }));
    expect(refused).toEqual({ ok: false, error: "refused", failure: { code: "ALREADY_ANSWERED", status: 409 } });
    const gone = vi.fn(async () => new Response(null, { status: 401 }));
    expect(await answerRequest(ASKED.id, { priceXaf: 5500, condition: "NEW", availability: "IN_SHOP" }, gone)).toEqual({ ok: false, error: "signedOut" });
  });
});
