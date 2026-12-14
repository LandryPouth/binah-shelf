import type { MyRequest, SellerRequest } from "@binah/openapi-client";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import french from "../messages/fr.json";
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
const { postRequest, reportRequest } = await import("@/lib/requests");

const NOW = new Date("2026-12-13T12:00:00.000Z");
const REQUEST: MyRequest = {
  id: "8f1d2c3b-0000-4000-8000-000000000001",
  title: "Le Monde s'effondre",
  author: null,
  details: null,
  city: "YAOUNDE",
  status: "OPEN",
  acceptedCondition: "ANY",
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
  acceptedCondition: "ANY",
  school: false,
  found: false,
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

describe("ask, answer by a copy, see the answer (stories 11-01, 11-09)", () => {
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

    // Before an answer: « En recherche »; after Page 237's of before 11-09 (a price, no copy, the request still OPEN):
    // « En recherche » still, as everyone else reads it (review 11-09), its price read below; FOUND: « Trouvé ».
    const before = renderWithIntl(<MyRequests items={[REQUEST]} signInHref="/requests" now={NOW} />);
    expect(screen.getByText("En recherche")).toBeInTheDocument();
    before.unmount();
    renderWithIntl(
      <MyRequests items={[{ ...REQUEST, answers: [{ shopName: "Page 237", priceXaf: 5500, answeredAt: "2026-12-13T10:00:00.000Z", condition: null, availability: null, byCopy: false, copy: null }] }]} signInHref="/requests" now={NOW} />,
    );
    expect(screen.getByText("En recherche")).toBeInTheDocument();
    expect(screen.queryByText("Trouvé")).not.toBeInTheDocument();
    expect(screen.getByText(/^Page 237 · Prix proposé · 5\s500\sF$/)).toBeInTheDocument();
    cleanup();
    renderWithIntl(<MyRequests items={[{ ...REQUEST, status: "FOUND" }]} signInHref="/requests" now={NOW} />);
    expect(screen.getByText("Trouvé")).toBeInTheDocument();
    expect(screen.queryByText("En recherche")).not.toBeInTheDocument();
  });

  it("no budget in any word of the requests, the shops' requests or the studio, fr and en (criterion 7, review 11-09)", () => {
    for (const messages of [french, english])
      for (const words of [messages.requests, messages.sellerRequests, messages.studio]) expect(JSON.stringify(words)).not.toMatch(/budget/i);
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

  it("the shop's « Je l'ai » opens the studio, once: an answered row says so with its price, after a reload too", () => {
    renderWithIntl(<SellerRequests items={[ASKED, { ...ASKED, id: "8f1d2c3b-0000-4000-8000-000000000002", title: "Petit Pays", answeredByMe: true }]} />);
    expect(screen.getByText("Vous avez répondu")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Je l’ai" })).toHaveLength(1);
    // No price form any more (11-09): the copy published from the studio is the answer.
    expect(screen.queryByLabelText("Votre prix")).toBeNull();
    expect(screen.getByRole("link", { name: "Je l’ai" }).getAttribute("href")).toMatch(/^\/seller\/books\/new\?request=8f1d2c3b-0000-4000-8000-000000000001&/);
  });

  it("after a reload, an answered row still shows its price (myPriceXaf)", () => {
    renderWithIntl(<SellerRequests items={[{ ...ASKED, answeredByMe: true, myPriceXaf: 4200 }]} />);
    expect(screen.getByText(/^Vous avez répondu · 4\s200\sF$/)).toBeInTheDocument();
  });

  it("the browser calls go through the site's origin and read 401, 429 and refusals", async () => {
    const ok = answer(201);
    expect(await postRequest({ title: "Petit Pays", city: "DOUALA" }, ok)).toEqual({ ok: true });
    expect(ok).toHaveBeenCalledWith("/api/v1/requests", expect.objectContaining({ method: "POST", body: JSON.stringify({ title: "Petit Pays", city: "DOUALA" }) }));
    expect(await postRequest({ title: "Petit Pays", city: "DOUALA" }, answer(429))).toEqual({ ok: false, error: "rateLimited" });
    const refused = await reportRequest(ASKED.id, answer(404, { error: { code: "REQUEST_NOT_FOUND" } }));
    expect(refused).toEqual({ ok: false, error: "refused", failure: { code: "REQUEST_NOT_FOUND", status: 404 } });
    const gone = vi.fn(async () => new Response(null, { status: 401 }));
    expect(await reportRequest(ASKED.id, gone)).toEqual({ ok: false, error: "signedOut" });
  });
});
