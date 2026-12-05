import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListingForm } from "@/components/seller/listing-form";
import { checkProposal, EMPTY_PROPOSAL, proposeEdition } from "@/lib/edition-proposals";
import { EMPTY_COPY } from "@/lib/seller-listings";
import { renderWithIntl } from "./intl";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }) }));
const toastSuccess = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), error: vi.fn() } }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));

const VILLE = {
  id: "11111111-1111-4111-8111-111111111111",
  workId: "33333333-3333-4333-8333-333333333333",
  title: "Ville cruelle",
  author: "Eza Boto",
  publisher: "Présence Africaine",
  format: "POCHE",
  publishedYear: 1971,
  isbn: null,
  status: "APPROVED",
} as const;
const MINE = { ...VILLE, id: "44444444-4444-4444-8444-444444444444", workId: "55555555-5555-4555-8555-555555555555", title: "Sous l'orage", author: "Seydou Badian", publisher: null, format: null, publishedYear: null, status: "PENDING_REVIEW" } as const;
const PROPOSED = { outcome: "PROPOSED", edition: MINE, listing: { id: "66666666-6666-4666-8666-666666666666", status: "PUBLISHED", waitingReview: true } };

type Reply = { status: number; body: unknown };
let sent: Array<{ url: string; method: string; body?: Record<string, unknown> }> = [];
/** The API: the edition search answers `items`; each proposal takes the next of `replies`. */
function api(items: unknown[], replies: Reply[] = []) {
  sent = [];
  const queue = [...replies];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    sent.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
    if (url.startsWith("/api/v1/seller/editions?")) return Response.json({ items });
    if (url === "/api/v1/seller/editions") {
      const reply = queue.shift() ?? { status: 201, body: PROPOSED };
      return Response.json(reply.body, { status: reply.status });
    }
    if (url === "/api/v1/seller/listings") return Response.json({ id: "x", status: "PUBLISHED", waitingReview: true, book: { slug: "sous-l-orage", title: "Sous l'orage" } }, { status: 201 });
    return new Response(null, { status: 404 });
  });
}
const proposals = () => sent.filter((s) => s.url === "/api/v1/seller/editions" && s.method === "POST");

beforeEach(() => {
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => vi.restoreAllMocks());

async function openProposal(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Titre, auteur ou ISBN"), "sous l'orage");
  await screen.findByText(/Aucun livre du catalogue/);
  await user.click(screen.getByRole("button", { name: "Créer la fiche du livre" }));
}

async function fillOrage(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Titre"), "Sous l'orage");
  await user.type(screen.getByLabelText("Auteur"), "Seydou Badian");
  await user.click(screen.getByRole("radio", { name: "Romans" }));
  // « Neuf »: publishes without photo (story 04-03); a used copy's photo rule is « a used copy waits for its photo ».
  await user.click(screen.getByRole("radio", { name: "Neuf" }));
  await user.type(screen.getByLabelText(/^Prix/), "2 500");
}

describe("« Pas dans le catalogue ? » (story 04-04)", () => {
  it("is offered under the search with the 24 h promise, and no scan button", async () => {
    api([]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    expect(screen.getByText(/Pas dans le catalogue \?/)).toHaveTextContent("Pas dans le catalogue ? Créer la fiche du livre (vérifiée par Binah Shelf sous 24 h)");
    expect(document.body).not.toHaveTextContent(/Scanner|code-barres/);
    await openProposal(user);
    // In place of the search (no overlay), the required fields first; the details on tap.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Titre, auteur ou ISBN")).toBeNull();
    for (const label of ["Titre", "Auteur", "ISBN (facultatif)"]) expect(screen.getByLabelText(label)).toBeVisible();
    expect(screen.getByRole("radio", { name: "Français" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Éditeur")).not.toBeVisible();
    await user.click(screen.getByRole("button", { name: /Éditeur, année, format/ }));
    expect(screen.getByLabelText("Éditeur")).toBeVisible();
    expect(document.body).not.toHaveTextContent(/Scanner|code-barres/);
    // Back to the search.
    await user.click(screen.getByRole("button", { name: "Revenir à la recherche" }));
    expect(screen.getByLabelText("Titre, auteur ou ISBN")).toBeInTheDocument();
  });

  it("says each rule before sending: title, author, rayon, ISBN checksum", async () => {
    api([]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await user.type(screen.getByLabelText("ISBN (facultatif)"), "2-7087-0123-0");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText("Indiquez le titre.")).toBeInTheDocument();
    expect(screen.getByText("Indiquez l'auteur.")).toBeInTheDocument();
    expect(screen.getByText("Choisissez le rayon.")).toBeInTheDocument();
    expect(screen.getByText("Cet ISBN n'est pas valide : vérifiez ses chiffres.")).toBeInTheDocument();
    expect(proposals()).toEqual([]);
    expect(checkProposal({ ...EMPTY_PROPOSAL, title: "T", author: "A", rayon: "ROMANS", isbn: "2-7087-0123-1" }, true)).toEqual({});
    expect(checkProposal({ ...EMPTY_PROPOSAL, isbn: "080442957X", year: "1200" }, false)).toEqual({ year: "yearInvalid" });
  });

  it("sends the proposal with the copy; the copy waits « En attente de vérification »", async () => {
    api([]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    const preview = screen.getByRole("complementary", { name: "Ce que verront les lecteurs" });
    expect(preview).toHaveTextContent("Sous l'orage");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(proposals()).toEqual([
      {
        url: "/api/v1/seller/editions",
        method: "POST",
        body: {
          work: { title: "Sous l'orage", author: "Seydou Badian", language: "fr", rayon: "ROMANS" },
          edition: {},
          copy: { condition: "NEW", priceXaf: 2500, quantity: 1, publish: true },
        },
      },
    ]);
    expect(toastSuccess.mock.calls[0]![0]).toBe("« Sous l'orage » est en attente de vérification : il sera en vente dès que Binah Shelf aura vérifié sa fiche.");
    // The form starts again.
    expect(screen.getByLabelText("Titre, auteur ou ISBN")).toHaveValue("");
  });

  it("lists similar references: pick one, or « Ce n'est pas celui-ci » sends again", async () => {
    api([], [{ status: 409, body: { error: { code: "SIMILAR_EXISTS", message: "…", details: { suggestions: [VILLE, MINE] } } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.click(screen.getByRole("button", { name: "Garder en brouillon" }));
    const list = await screen.findByRole("list", { name: "Livres semblables du catalogue" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("En attente de vérification")).toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Ce n'est pas celui-ci" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    // Sent again with the same button's choice (a draft), now confirmed.
    expect(proposals().map((p) => [p.body!.notADuplicate, (p.body!.copy as { publish: boolean }).publish])).toEqual([
      [undefined, false],
      [true, false],
    ]);
  });

  it("the suggestions are announced; their title stays a heading and takes the focus (review 04-04)", async () => {
    api([], [{ status: 409, body: { error: { code: "SIMILAR_EXISTS", message: "…", details: { suggestions: [VILLE, MINE] } } } }]);
    const user = userEvent.setup();
    const { container } = renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    const status = container.querySelector('[data-slot="edition-similar-status"]')!;
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("");
    await fillOrage(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    const heading = await screen.findByRole("heading", { level: 4, name: "Ce livre est peut-être déjà dans le catalogue" });
    expect(heading).not.toHaveAttribute("role");
    expect(screen.queryByRole("alert", { name: /Ce livre est peut-être/ })).toBeNull();
    expect(status).toHaveTextContent("2 livres semblables sont peut-être déjà dans le catalogue : vérifiez avant d'envoyer.");
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("a new title or author clears the suggestions, and the next send asks again (review 04-04)", async () => {
    api([], [{ status: 409, body: { error: { code: "SIMILAR_EXISTS", message: "…", details: { suggestions: [VILLE] } } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await screen.findByRole("list", { name: "Livres semblables du catalogue" });
    // Another field keeps them.
    await user.type(screen.getByLabelText(/^Prix/), "0");
    expect(screen.getByRole("list", { name: "Livres semblables du catalogue" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Auteur"), " fils");
    expect(screen.queryByRole("list", { name: "Livres semblables du catalogue" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(proposals().map((p) => [p.body!.notADuplicate, (p.body!.work as { author: string }).author])).toEqual([
      [undefined, "Seydou Badian"],
      [undefined, "Seydou Badian fils"],
    ]);
  });

  it("the shop's daily proposals are counted: 20 in 24 hours (review 04-04)", async () => {
    api([], [{ status: 429, body: { error: { code: "PROPOSAL_LIMIT", message: "…" } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText("Votre boutique a atteint sa limite de fiches proposées pour 24 heures : réessayez demain, ou choisissez un livre du catalogue.")).toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("picking a similar reference lists the copy on it instead", async () => {
    api([], [{ status: 409, body: { error: { code: "SIMILAR_EXISTS", message: "…", details: { suggestions: [VILLE] } } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await user.click(await screen.findByRole("button", { name: "C'est celui-ci : Ville cruelle" }));
    expect(screen.getByText("Sélectionné")).toBeInTheDocument();
    expect(screen.queryByLabelText("Auteur")).toBeNull();
  });

  it("a known ISBN switches the form to its edition", async () => {
    api([], [{ status: 409, body: { error: { code: "ISBN_EXISTS", message: "…", details: { edition: VILLE } } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.type(screen.getByLabelText("ISBN (facultatif)"), "978-2-7087-0123-6");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText(/Cet ISBN est déjà dans le catalogue : sa fiche est choisie/)).toBeInTheDocument();
    expect(document.querySelector('[data-slot="edition-selected"]')).toHaveTextContent(/Ville cruelle.*Sélectionné/);
    expect(proposals()[0]!.body!.edition).toEqual({ isbn: "978-2-7087-0123-6" });
  });

  it("an ISBN under review attaches the copy and names nothing", async () => {
    api([], [{ status: 201, body: { outcome: "ISBN_UNDER_REVIEW", edition: null, listing: { id: "x", status: "PUBLISHED", waitingReview: true } } }]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.type(screen.getByLabelText("ISBN (facultatif)"), "9782708701236");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(toastSuccess.mock.calls[0]![0]).toBe("Cet ISBN est déjà en cours de vérification : votre exemplaire y est rattaché, en attente de vérification.");
  });

  it("« Une autre édition de ce livre » asks only the edition; the shop's pending reference shows its state", async () => {
    api([VILLE, MINE]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.type(screen.getByLabelText("Titre, auteur ou ISBN"), "ville");
    const results = await screen.findByRole("list", { name: "Livres du catalogue" });
    expect(within(results).getByText("En attente de vérification")).toBeInTheDocument();
    await user.click(within(results).getByRole("button", { name: /Ville cruelle/ }));
    await user.click(screen.getByRole("button", { name: "Une autre édition de ce livre" }));
    expect(screen.getByRole("heading", { name: "Une autre édition de « Ville cruelle »" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Titre")).toBeNull();
    expect(screen.queryByLabelText("Auteur")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Neuf" }));
    await user.type(screen.getByLabelText(/^Prix/), "2 500");
    await user.click(screen.getByRole("button", { name: /Éditeur, année, format/ }));
    await user.type(screen.getByLabelText("Éditeur"), "Clé");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(proposals()).toHaveLength(1));
    expect(proposals()[0]!.body).toMatchObject({ workId: VILLE.workId, edition: { publisher: "Clé" } });
    expect(proposals()[0]!.body).not.toHaveProperty("work");
  });

  it("a copy of the shop's own pending reference says it waits", async () => {
    api([MINE]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await user.type(screen.getByLabelText("Titre, auteur ou ISBN"), "orage");
    await user.click(await screen.findByRole("button", { name: /Sous l'orage/ }));
    // Its state instead of « Sélectionné », and no « autre édition » of a work not yet checked.
    expect(screen.getByText("En attente de vérification")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Une autre édition de ce livre" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Neuf" }));
    await user.type(screen.getByLabelText(/^Prix/), "2 500");
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(toastSuccess.mock.calls[0]![0]).toMatch(/« Sous l'orage » est en attente de vérification/);
    // No « Voir sa page »: its page exists only once approved.
    expect(toastSuccess.mock.calls[0]![1]).toBeUndefined();
  });

  it("a used copy waits for its photo; its photos go with the proposal (story 04-03)", async () => {
    api([]);
    const user = userEvent.setup();
    renderWithIntl(<ListingForm shopName="Page 237" />);
    await openProposal(user);
    await fillOrage(user);
    await user.click(screen.getByRole("radio", { name: "Bon état" }));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText("Ajoutez au moins la photo de couverture : un livre d'occasion se vend sur ses photos.")).toBeInTheDocument();
    expect(proposals()).toEqual([]);

    // The client: the ready photos in order with the copy, and the API's photo refusals.
    const values = { ...EMPTY_PROPOSAL, title: "T", author: "A", rayon: "ROMANS" as const };
    const copy = { ...EMPTY_COPY, condition: "GOOD" as const, price: "2500" };
    let body: { copy?: Record<string, unknown> } = {};
    const capture = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return Response.json(PROPOSED, { status: 201 });
    }) as unknown as typeof fetch;
    await proposeEdition(values, null, copy, true, false, capture, ["u1", "u2"]);
    expect(body.copy).toMatchObject({ condition: "GOOD", photoUploadIds: ["u1", "u2"] });
    await proposeEdition(values, null, { ...copy, condition: "NEW" }, true, false, capture);
    expect(body.copy).not.toHaveProperty("photoUploadIds");
    const refuse = (code: string) => (async () => Response.json({ error: { code } }, { status: 400 })) as unknown as typeof fetch;
    expect(await proposeEdition(values, null, copy, true, false, refuse("PHOTO_REQUIRED"))).toEqual({ ok: false, copyFields: { photos: "photoMissing" } });
    expect(await proposeEdition(values, null, copy, true, false, refuse("PHOTO_NOT_AVAILABLE"), ["u1"])).toEqual({ ok: false, copyFields: { photos: "photoGone" } });
  });
});
