import type { ListingDraft } from "@binah/openapi-client";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import { COVER_POLL_MS } from "@/components/seller/edition-cover";
import { ListingStudio } from "@/components/seller/studio/listing-studio";
import { draftErrors, saveBodyOf, targetOf, valuesOfDraft } from "@/lib/listing-drafts";
import { renderWithIntl } from "./intl";
import { answered, loader, wrapped } from "./top-loader-mock";

/** Story 15-06: the one studio of « Ajouter un livre » and « Modifier », saved as typed. */

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push }), usePathname: () => "/seller/studio/d" }));
const toastSuccess = vi.fn();
const toastInfo = vi.fn();
vi.mock("sonner", () => ({ toast: { success: (...args: unknown[]) => toastSuccess(...args), info: (...args: unknown[]) => toastInfo(...args), error: vi.fn() } }));
// Section 03 is story 04-03's (listing-photos.test.tsx): here a ready photo is one tap.
// Like the real one, it reports the photos it starts from once mounted.
vi.mock("@/components/seller/listing-photos", async () => {
  const { useEffect, useState } = await import("react");
  type PhotosState = { ids: string[]; busy: boolean; failed: boolean; main: string | null; mainUploadId: string | null };
  return {
    ListingPhotos: ({ initial, onChange }: { initial: Array<{ id: string }>; onChange: (state: PhotosState) => void }) => {
      useEffect(() => onChange({ ids: initial.map((photo) => photo.id), busy: false, failed: false, main: null, mainUploadId: null }), []); // eslint-disable-line react-hooks/exhaustive-deps
      // A failed tile lives in the real component's own state: a remount drops it.
      const [failed, setFailed] = useState(false);
      return (
        <>
          <button type="button" onClick={() => onChange({ ids: [PHOTO], busy: false, failed: false, main: null, mainUploadId: null })}>
            Photo prête
          </button>
          <button
            type="button"
            onClick={() => {
              setFailed(true);
              onChange({ ids: [], busy: false, failed: true, main: null, mainUploadId: null });
            }}
          >
            Photo en échec
          </button>
          {failed ? <span>Tuile en échec</span> : null}
        </>
      );
    },
  };
});

// The table of contents is the real component; only the upload itself is the test's to answer.
const uploadPhoto = vi.fn();
vi.mock("@/lib/photo-upload", async (original) => ({ ...(await original<object>()), uploadPhoto: (...args: unknown[]) => uploadPhoto(...args) }));

const PHOTO = "33333333-3333-4333-8333-333333333333";
const VILLE = {
  id: "11111111-1111-4111-8111-111111111111",
  workId: "44444444-4444-4444-8444-444444444444",
  title: "Ville cruelle",
  author: "Eza Boto",
  publisher: "Présence Africaine",
  format: "POCHE",
  publishedYear: 1954,
  isbn: "9782708701236",
  language: "fr",
  rayon: "ROMANS",
  pages: 220,
  status: "APPROVED",
} as const;

const draftOf = (over: Partial<ListingDraft> = {}): ListingDraft => ({
  id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  listingId: null,
  listingStatus: null,
  requestId: null,
  request: null,
  revision: 1,
  book: {},
  fromEditionId: null,
  copy: {},
  photos: [],
  mainUploadId: null,
  tableOfContents: null,
  useEditionCover: true,
  otherTitle: null,
  isbnLookup: null,
  missing: ["TITLE", "AUTHOR", "CONDITION", "PRICE", "PICTURES"],
  errors: [],
  createdAt: "2026-12-13T10:00:00.000Z",
  updatedAt: "2026-12-13T10:00:00.000Z",
  ...over,
});

/** A fake API: saves merge into `server`, which computes its missing list as the API does (simplified). */
let server: ListingDraft;
/** The edition's cover is found (in the catalogue, or held after its background fetch). */
let coverFound = false;
let sent: Array<{ url: string; method: string; body?: Record<string, unknown>; keepalive?: boolean }> = [];
let answer: (url: string, method: string, body?: Record<string, unknown>) => Response | null | Promise<Response | null> = () => null;
function missingOf(draft: ListingDraft): ListingDraft["missing"] {
  const codes: ListingDraft["missing"] = [];
  if (!draft.book.title) codes.push("TITLE");
  if (!draft.book.author) codes.push("AUTHOR");
  if (!draft.copy.condition) codes.push("CONDITION");
  if (!draft.copy.priceXaf) codes.push("PRICE");
  const kept = draft.useEditionCover && Boolean(draft.book.isbn);
  if (draft.photos.length + (kept && coverFound ? 1 : 0) === 0 || draft.photos.length + (kept ? 1 : 0) > 6) codes.push("PICTURES");
  return codes;
}
function api() {
  sent = [];
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : undefined;
    sent.push({ url, method, body, keepalive: init?.keepalive });
    const custom = await answer(url, method, body);
    if (custom) return custom;
    if (url.startsWith("/api/v1/seller/editions?")) return Response.json({ items: [VILLE] });
    if (url.startsWith("/api/v1/seller/drafts/") && method === "PATCH" && body) {
      if (body.revision !== server.revision) return Response.json({ error: { code: "DRAFT_CHANGED", details: { draft: server } } }, { status: 409 });
      const next: ListingDraft = {
        ...server,
        revision: server.revision + 1,
        book: { ...server.book, ...(body.book as object) },
        copy: { ...server.copy, ...(body.copy as object) },
        ...("fromEditionId" in body && { fromEditionId: body.fromEditionId as string | null }),
        ...("isbnLookup" in body && { isbnLookup: body.isbnLookup as ListingDraft["isbnLookup"] }),
        ...("useEditionCover" in body && { useEditionCover: body.useEditionCover as boolean }),
        ...("requestId" in body && { requestId: null, request: null }),
        ...("photoUploadIds" in body && { photos: (body.photoUploadIds as string[]).map((id) => ({ id, url: `https://res.cloudinary.com/x/image/upload/v1/${id}.jpg` })) }),
      };
      server = { ...next, missing: missingOf(next) };
      return Response.json(server);
    }
    if (url.startsWith("/api/v1/seller/drafts/") && method === "GET") return Response.json({ ...server, missing: missingOf(server) });
    if (url.endsWith("/publish")) return answered(Response.json({ id: "l1", book: { title: server.book.title } }));
    if (method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ range: null }, { status: url.includes("price-range") ? 200 : 404 });
  });
}
const saves = () => sent.filter((call) => call.method === "PATCH");

const TOC = "66666666-6666-4666-8666-666666666666";
/** Picks a table of contents whose upload stays on its way until the test answers it. */
function pickToc() {
  let done: (outcome: unknown) => void = () => {};
  uploadPhoto.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
  URL.createObjectURL = () => "blob:toc";
  URL.revokeObjectURL = () => {};
  fireEvent.change(screen.getByLabelText("Ajouter la table des matières"), { target: { files: [new File(["x"], "toc.jpg", { type: "image/jpeg" })] } });
  return {
    ready: () => done({ ok: true, photo: { id: TOC } }),
    fail: () => done({ ok: false, error: "failed" }),
  };
}

beforeEach(() => {
  uploadPhoto.mockReset();
  push.mockReset();
  refresh.mockReset();
  toastSuccess.mockReset();
  toastInfo.mockReset();
  answer = () => null;
  coverFound = false;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});
afterEach(() => vi.restoreAllMocks());

const title = () => screen.getByRole("combobox", { name: "Titre" });
const step = (name: string) => within(screen.getByRole("navigation", { name: "Étapes" })).getByRole("button", { name: new RegExp(name) });

function studio(draft: ListingDraft) {
  server = draft;
  api();
  return renderWithIntl(<ListingStudio draft={draft} shopName="Page 237" />);
}


/** A draft ready to publish (the missing list empty), for the publish refusals. */
const readyDraft = (over: Partial<ListingDraft> = {}) =>
  draftOf({
    book: { title: "Ville cruelle", author: "Eza Boto", language: "fr" },
    copy: { condition: "GOOD", priceXaf: 2500 },
    photos: [{ id: PHOTO, url: `https://res.cloudinary.com/x/image/upload/v1/${PHOTO}.jpg` }],
    missing: [],
    ...over,
  });

/** Review round 1 (P2): the form's and the editor's regression tests, ported to the studio that replaced them. */
describe("the studio keeps the old forms' rules (story 15-06, review P2)", () => {
  it("the suggestions are a listbox: arrows, Enter, Escape (listing-form)", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    answer = (url) => (url.startsWith("/api/v1/seller/editions?") ? Response.json({ items: [VILLE, { ...VILLE, id: "11111111-1111-4111-8111-111111111112", publishedYear: 1960 }] }) : null);
    await user.type(title(), "Ville cr");
    const list = await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    const second = within(list).getAllByRole("option")[1]!;
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(title()).toHaveAttribute("aria-activedescendant", second.id);
    await user.keyboard("{Enter}");
    expect(screen.getByLabelText("Année")).toHaveValue("1960");
    await user.type(title(), "s");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("« Effacer » empties the book's step (listing-form)", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.type(title(), "Ville cr");
    const list = await screen.findByRole("listbox", { name: "Livres que Binah connaît déjà" });
    await user.click(within(list).getAllByRole("option")[0]!);
    await user.click(screen.getByRole("button", { name: "Effacer" }));
    expect(title()).toHaveValue("");
    expect(screen.getByLabelText("Auteur")).toHaveValue("");
    expect(screen.getByLabelText("ISBN")).toHaveValue("");
    expect(screen.queryByRole("button", { name: "Effacer" })).not.toBeInTheDocument();
  });

  it("an ISBN of another book: said with that book, and « C'est ce livre » fills the fields (listing-form)", async () => {
    const other = { ...VILLE, id: "55555555-5555-4555-8555-555555555555", title: "Le Pauvre Christ de Bomba", author: "Mongo Beti", isbn: "9782000000013", publishedYear: 1956 };
    const user = userEvent.setup();
    studio(readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: "9782000000013" } }));
    answer = (url) => (url.endsWith("/publish") ? Response.json({ error: { code: "ISBN_OTHER_BOOK", message: "x", details: { edition: other } } }, { status: 409 }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    const notice = await screen.findByText("Cet ISBN est celui de « Le Pauvre Christ de Bomba » de Mongo Beti.");
    expect(notice.closest("[role=alert]")).toHaveTextContent("C'est bien ce livre ? Tout se remplit. Sinon, corrigez ou effacez l'ISBN.");
    expect(screen.getByLabelText("ISBN")).toHaveAttribute("aria-invalid", "true");
    expect(toastSuccess).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "C'est ce livre" }));
    expect(title()).toHaveValue("Le Pauvre Christ de Bomba");
    expect(screen.getByLabelText("Auteur")).toHaveValue("Mongo Beti");
    expect(screen.queryByText(/Cet ISBN est celui de/)).not.toBeInTheDocument();
  });

  it("a draft « Je l'ai » opened names its request, says before « Publier » when the copy will be published alone, and « Ne plus lier » drops it (review 11-09)", async () => {
    const user = userEvent.setup();
    const request = { id: "66666666-6666-4666-8666-666666666666", title: "L’Aventure ambiguë", acceptedCondition: "NEW_ONLY" as const, readers: 3, mismatch: "CONDITION" as const };
    studio(readyDraft({ requestId: request.id, request }));
    const band = document.querySelector('[data-slot="studio-request"]') as HTMLElement;
    expect(band).toHaveTextContent("Pour la demande « L’Aventure ambiguë » · 3 lecteurs");
    await user.click(step("Vérifier"));
    expect(screen.getByText("Le lecteur accepte « Neuf seulement » : dans cet état, l’exemplaire sera mis en vente seul, sans répondre à la demande.")).toBeInTheDocument();
    await user.click(within(band).getByRole("button", { name: "Ne plus lier" }));
    expect(document.querySelector('[data-slot="studio-request"]')).toBeNull();
    expect(document.querySelector('[data-slot="request-mismatch"]')).toBeNull();
    await waitFor(() => expect(saves().at(-1)?.body).toMatchObject({ requestId: null }), { timeout: 3000 });
  });

  it("another book than the request's: said before « Publier » (review 11-09)", async () => {
    const user = userEvent.setup();
    studio(readyDraft({ requestId: "66666666-6666-4666-8666-666666666666", request: { id: "66666666-6666-4666-8666-666666666666", title: "L’Aventure ambiguë", acceptedCondition: "ANY", readers: 1, mismatch: "BOOK" } }));
    expect(document.querySelector('[data-slot="studio-request"]')).toHaveTextContent("Pour la demande « L’Aventure ambiguë » · 1 lecteur");
    await user.click(step("Vérifier"));
    expect(screen.getByText("Ce livre n’est pas celui de la demande : l’exemplaire sera mis en vente seul, sans y répondre.")).toBeInTheDocument();
  });

  it("the price hint describes the price input (my-books, review P3-8)", async () => {
    const user = userEvent.setup();
    // The hint asks as soon as the studio opens (its step is only hidden).
    answer = (url) => (url.includes("/price-range") ? Response.json({ range: { minXaf: 2000, maxXaf: 3500 } }) : null);
    studio(readyDraft({ fromEditionId: VILLE.id }));
    await user.click(step("L'exemplaire"));
    const hint = await screen.findByText(/Autres « bon état » : 2\s000 – 3\s500 F/);
    expect(hint.id).not.toBe("");
    await waitFor(() => expect(screen.getByLabelText(/^Prix/).getAttribute("aria-describedby")?.split(" ")).toContain(hint.id));
  });

  it("a language another shop's book keeps is said under its field, nothing published (my-books, review P2-3)", async () => {
    const user = userEvent.setup();
    studio(readyDraft());
    answer = (url) =>
      url.endsWith("/publish")
        ? Response.json({ error: { code: "BOOK_SHARED", message: "", requestId: "r", details: [{ field: "book.language", rules: ["shared"] }] } }, { status: 409 })
        : null;
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByText("D'autres boutiques vendent ce livre : il garde celui de sa fiche.")).toBeInTheDocument();
    expect(screen.getByText("Étape 1 sur 4")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the one studio (story 15-06)", () => {
  it("four steps, the same for a new copy and a change; one shown at a time, each reachable at any time", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    expect(screen.getByRole("heading", { level: 1, name: "Ajouter un livre" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mes livres" })).toHaveAttribute("href", "/seller/books");
    const steps = within(screen.getByRole("navigation", { name: "Étapes" })).getAllByRole("button");
    expect(steps.map((s) => s.textContent)).toEqual(["01Le livre", "02L'exemplaire", "03Photos", "04Vérifier et publier"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
    // One step shown; the wide preview aside keeps its own heading.
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["01Le livre", "Ce que verront les lecteurs"]);
    // The phone's step bar and buttons.
    expect(screen.getByText("Étape 1 sur 4")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Précédent" })).toBeNull();
    // Straight to the last step: nothing is locked by order.
    await user.click(step("Vérifier"));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toContain("04Vérifier et publier");
    await user.click(screen.getByRole("button", { name: "Précédent" }));
    expect(screen.getByText("Étape 3 sur 4")).toBeInTheDocument();
    // No « Garder en brouillon » any more: the draft is already saved.
    expect(document.body).not.toHaveTextContent("Garder en brouillon");
  });

  it("criterion 2: one save 800 ms after the last keystroke, the indicator « Enregistrement… » then « Enregistré »", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    expect(screen.getByText("Enregistré")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Auteur"), "Eza Boto");
    expect(saves()).toHaveLength(0);
    await waitFor(() => expect(saves()).toHaveLength(1), { timeout: 5000 });
    expect(saves()[0]).toMatchObject({ url: `/api/v1/seller/drafts/${server.id}`, body: { revision: 1, book: { author: "Eza Boto" } } });
    await waitFor(() => expect(screen.getByText(/^Enregistré /)).toBeInTheDocument());
    expect(server.revision).toBe(2);
  });

  it("criterion 2: a failed save says « Échec de l'enregistrement — Réessayer », and « Réessayer » sends the changes", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    let fail = true;
    answer = (_url, method) => (method === "PATCH" && fail ? Response.json({ error: { code: "INTERNAL" } }, { status: 500 }) : null);
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    expect(await screen.findByText("Échec de l'enregistrement", {}, { timeout: 5000 })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(server.book).toEqual({ author: "Eza" }));
    expect(screen.queryByText("Échec de l'enregistrement")).toBeNull();
  });

  it("offline: « Hors ligne : vos changements seront envoyés », sent when the connection returns", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    let offline = true;
    answer = (_url, method) => {
      if (method === "PATCH" && offline) throw new TypeError("Failed to fetch");
      return null;
    };
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    expect(await screen.findByText("Hors ligne : vos changements seront envoyés", {}, { timeout: 5000 })).toBeInTheDocument();
    offline = false;
    await act(async () => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(server.book).toEqual({ author: "Eza" }));
  });

  it("a step change saves at once; a suggestion tapped is saved with its edition as the hint", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.type(title(), "Ville cr");
    const list = await screen.findByRole("listbox", { name: "Livres que Binah connaît déjà" });
    await user.click(within(list).getAllByRole("option")[0]!);
    expect(screen.getByLabelText("Auteur")).toHaveValue("Eza Boto");
    await user.click(screen.getByRole("button", { name: "Suivant" }));
    await waitFor(() => expect(server.fromEditionId).toBe(VILLE.id));
    expect(server.book).toMatchObject({ title: "Ville cruelle", author: "Eza Boto", publisher: "Présence Africaine", publishedYear: 1954, isbn: "9782708701236", pages: 220 });
    // A title edited after the tap is another book: the hint is dropped.
    await user.click(step("Le livre"));
    await user.type(title(), " (poche)");
    await user.click(step("L'exemplaire"));
    await waitFor(() => expect(server.fromEditionId).toBeNull());
    expect(server.book.title).toBe("Ville cruelle (poche)");
  });

  it("criterion 5: the missing list links to its fields; « Publier » waits until it is empty, then publishes and leaves", async () => {
    loader.start.mockClear();
    loader.done.mockClear();
    const user = userEvent.setup();
    studio(draftOf());
    await user.click(step("Vérifier"));
    const publish = screen.getByRole("button", { name: "Publier sur ma vitrine" });
    expect(publish).toBeDisabled();
    const lines = within(screen.getByRole("list", { name: "Ce qu'il manque pour publier" })).getAllByRole("button");
    expect(lines.map((l) => l.textContent)).toEqual(["Le titre du livre", "L'auteur", "L'état de l'exemplaire", "Le prix", "Entre 1 et 6 photos (la couverture gardée compte pour une)"]);
    await user.click(lines[3]!);
    await waitFor(() => expect(screen.getByLabelText(/^Prix/)).toHaveFocus());
    expect(screen.getByText("Étape 2 sur 4")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Prix/), "2 500");
    await user.click(screen.getByRole("radio", { name: "Bon état" }));
    await user.click(step("Le livre"));
    await user.type(title(), "Les Impatientes");
    await user.type(screen.getByLabelText("Auteur"), "Djaïli Amadou Amal");
    await user.click(step("Photos"));
    await user.click(screen.getByRole("button", { name: "Photo prête" }));
    await user.click(step("Vérifier"));
    await waitFor(() => expect(screen.getByText("Tout est prêt : vous pouvez publier.")).toBeInTheDocument(), { timeout: 5000 });
    expect(server.copy).toMatchObject({ condition: "GOOD", priceXaf: 2500 });
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([`/api/v1/seller/drafts/${server.id}/publish`]);
    expect(toastSuccess).toHaveBeenCalledWith("« Les Impatientes » est en vente sur votre vitrine.");
    // « Publier »: the top bar runs around the publish request (story 16-02), never around the autosave.
    const fetchMock = vi.mocked(globalThis.fetch);
    const post = fetchMock.mock.calls.findIndex(([url]) => (url as string).endsWith("/publish"));
    expect(wrapped({ mock: { invocationCallOrder: [fetchMock.mock.invocationCallOrder[post]!] } })).toBe(true);
    // The preview shows what readers will see, at 10 %.
  });

  it("criterion 4: the API's errors stay under their fields; a contact detail says the 14-02 sentence", async () => {
    const user = userEvent.setup();
    studio(
      draftOf({
        copy: { description: "appelez le 6 99 12 34 56" },
        errors: [{ field: "description", rules: ["TEXT_CONTAINS_PHONE"] }],
        missing: ["TITLE", "AUTHOR", "CONDITION", "PRICE", "PICTURES", "CONTACT_IN_TEXT"],
      }),
    );
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Un texte contient un numéro, un lien ou une adresse : retirez-le" }));
    await waitFor(() => expect(screen.getByLabelText("Votre description (facultatif)")).toHaveFocus());
    expect(screen.getAllByText("Retirez le numéro de téléphone : les lecteurs commandent sur Binah.").length).toBeGreaterThan(0);
  });

  it("criterion 9: another device's save: the current draft is shown, the seller's unsent change kept and sent on it, the sentence said", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    // Another tab saved meanwhile.
    server = { ...server, revision: 4, book: { title: "Ailleurs" }, missing: ["AUTHOR", "CONDITION", "PRICE", "PICTURES"] };
    await user.type(screen.getByLabelText("Auteur"), "Eza Boto");
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith("Ce brouillon a été modifié ailleurs : la dernière version est affichée."), { timeout: 5000 });
    expect(title()).toHaveValue("Ailleurs");
    expect(screen.getByLabelText("Auteur")).toHaveValue("Eza Boto");
    await waitFor(() => expect(server).toMatchObject({ revision: 5, book: { title: "Ailleurs", author: "Eza Boto" } }));
  });

  it("review round 3 P2-1: a save lost offline, then another device's save of that revision: its fields are shown, the seller's change sent on it", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    let offline = true;
    answer = (_url, method) => {
      if (method === "PATCH" && offline) throw new TypeError("Failed to fetch");
      return null;
    };
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    expect(await screen.findByText("Hors ligne : vos changements seront envoyés", {}, { timeout: 5000 })).toBeInTheDocument();
    // Meanwhile, another device saved: the revision the lost save would have made.
    server = { ...server, revision: server.revision + 1, book: { title: "Ailleurs" }, missing: ["AUTHOR", "CONDITION", "PRICE", "PICTURES"] };
    offline = false;
    await act(async () => window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(title()).toHaveValue("Ailleurs"), { timeout: 5000 });
    expect(screen.getByLabelText("Auteur")).toHaveValue("Eza");
    await waitFor(() => expect(server.book).toEqual({ title: "Ailleurs", author: "Eza" }));
  });

  it("review round 2 P3: another device's save while a photo change waits: the seller's photos are kept and sent, not the other's", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.click(step("Photos"));
    // The other device chose another photo.
    const theirs = "44444444-4444-4444-8444-444444444441";
    server = { ...server, revision: 4, book: { title: "Ailleurs" }, photos: [{ id: theirs, url: `https://res.cloudinary.com/x/image/upload/v1/${theirs}.jpg` }], missing: ["AUTHOR", "CONDITION", "PRICE"] };
    // The seller's photo, sent again on the other device's revision, takes a moment to answer.
    answer = (_url, method, body) => (method === "PATCH" && body?.revision === 4 ? new Promise((resolve) => setTimeout(() => resolve(null), 300)) : null);
    await user.click(screen.getByRole("button", { name: "Photo prête" }));
    await waitFor(() => expect(toastInfo).toHaveBeenCalled(), { timeout: 5000 });
    await waitFor(() => expect(server.revision).toBe(5), { timeout: 5000 });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(server.photos.map((photo) => photo.id)).toEqual([PHOTO]);
    await user.click(step("Le livre"));
    expect(title()).toHaveValue("Ailleurs");
  });

  it.each(["on its way", "failed"])("another device's save: a table of contents %s stays on screen", async (state) => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.click(step("Photos"));
    const upload = pickToc();
    if (state === "failed") await act(async () => upload.fail());
    server = { ...server, revision: 4, book: { title: "Ailleurs" } };
    await user.click(step("Le livre"));
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    await waitFor(() => expect(title()).toHaveValue("Ailleurs"), { timeout: 5000 });
    if (state === "failed") return expect(screen.getByAltText("Table des matières (si possible)").parentElement).toHaveAttribute("data-status", "failed");
    await act(async () => upload.ready());
    await waitFor(() => expect(saves().map((call) => call.body?.tableOfContentsUploadId)).toContain(TOC), { timeout: 5000 });
  });

  it("another device's save: a failed photo tile stays, with its « Réessayer »", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.click(step("Photos"));
    await user.click(screen.getByRole("button", { name: "Photo en échec" }));
    server = { ...server, revision: 4, book: { title: "Ailleurs" } };
    await user.click(step("Le livre"));
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    await waitFor(() => expect(title()).toHaveValue("Ailleurs"), { timeout: 5000 });
    expect(screen.getByText("Tuile en échec")).toBeInTheDocument();
  });

  it("review round 2 P1: a link inside the app before the save leaves: the change is sent at once, with keepalive", async () => {
    const user = userEvent.setup();
    const { unmount } = studio(draftOf());
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    unmount();
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]).toMatchObject({ body: { book: { author: "Eza" }, revision: 1 }, keepalive: true });
  });

  it("review round 2 P1: offline, a link inside the app asks first; « Rester » keeps the studio, « Quitter quand même » leaves", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    answer = (_url, method) => {
      if (method === "PATCH") throw new TypeError("Failed to fetch");
      return null;
    };
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    await screen.findByText("Hors ligne : vos changements seront envoyés", {}, { timeout: 5000 });
    const books = screen.getByRole("link", { name: "Mes livres" });
    await user.click(books);
    const ask = await screen.findByRole("alertdialog", { name: "Vos derniers changements ne sont pas enregistrés" });
    await user.click(within(ask).getByRole("button", { name: "Rester" }));
    expect(push).not.toHaveBeenCalled();
    await user.click(books);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Quitter quand même" }));
    expect(push).toHaveBeenCalledWith(new URL(books.getAttribute("href")!, window.location.href).pathname);
  });

  it("review round 3 P3: a change still waiting its delay says « Enregistrement… », and offline a link asks before it leaves", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const onLine = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => window.dispatchEvent(new Event("offline")));
    await user.type(screen.getByLabelText("Auteur"), "E");
    // Within the 800 ms: never « Enregistré » while the change waits.
    expect(document.querySelector("[data-slot=save-indicator]")).toHaveAttribute("data-state", "saving");
    expect(saves()).toHaveLength(0);
    await user.click(screen.getByRole("link", { name: "Mes livres" }));
    expect(await screen.findByRole("alertdialog", { name: "Vos derniers changements ne sont pas enregistrés" })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    onLine.mockRestore();
  });

  it("review round 3 P3: the price takes 32 characters at most; « il y a N s » is not re-read to screen readers", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    expect(screen.getByLabelText(/^Prix/)).toHaveAttribute("maxLength", "32");
    await user.type(screen.getByLabelText("Auteur"), "Eza");
    await waitFor(() => expect(document.querySelector("[data-slot=save-indicator]")).toHaveAttribute("data-state", "saved"), { timeout: 5000 });
    const indicator = document.querySelector("[data-slot=save-indicator]")!;
    expect(indicator.querySelector(".sr-only")).toHaveTextContent("Enregistré");
    expect(indicator.querySelector("[aria-hidden=true]:not([class*=rounded-full])")).toHaveTextContent(/^Enregistré /);
  });

  it("criterion 7: a change of a published copy: « Publier les modifications », « Abandonner les modifications » asks first; the quantity is only read", async () => {
    const user = userEvent.setup();
    studio(draftOf({ listingId: "l1", listingStatus: "PUBLISHED", book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 2500, quantity: 3 }, photos: [{ id: PHOTO, url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" }], missing: [] }));
    expect(screen.getByRole("heading", { level: 1, name: "Modifier le livre" })).toBeInTheDocument();
    await user.click(step("L'exemplaire"));
    expect(screen.queryByRole("button", { name: "Un de plus" })).toBeNull();
    await user.click(step("Vérifier"));
    expect(screen.getByRole("button", { name: "Publier les modifications" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Retirer de la vente" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Abandonner les modifications" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("« Ville cruelle » reste tel qu'il est sur votre vitrine.");
    await user.click(within(dialog).getByRole("button", { name: "Abandonner" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/seller/books"));
    expect(sent.filter((c) => c.method === "DELETE").map((c) => c.url)).toEqual([`/api/v1/seller/drafts/${server.id}`]);
  });

  it("« Retirer de la vente » asks first, then withdraws the copy; the studio stays open on it, now to put back", async () => {
    const user = userEvent.setup();
    studio(draftOf({ listingId: "l1", listingStatus: "PUBLISHED", book: { title: "Livre ONLINE", author: "Mongo Beti" }, copy: { condition: "GOOD", priceXaf: 2500 }, missing: [] }));
    answer = (url, method) => (url.endsWith("/withdraw") && method === "POST" ? Response.json({ id: "l1", state: "WITHDRAWN", book: { title: "Livre ONLINE" } }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Retirer de la vente" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Retirer « Livre ONLINE » de la vente ?");
    expect(sent.filter((c) => c.url.endsWith("/withdraw"))).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("« Livre ONLINE » est retiré de la vente."));
    expect(sent.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/v1/seller/listings/l1/withdraw"]);
    expect(refresh).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Retirer de la vente" })).toBeNull();
  });

  it("a withdrawn copy: « Publier sur ma vitrine » puts it back; a publish refusal is said in the page's language", async () => {
    const user = userEvent.setup();
    studio(draftOf({ listingId: "l1", listingStatus: "WITHDRAWN", book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 2500 }, missing: [] }));
    answer = (url) => (url.endsWith("/publish") ? Response.json({ error: { code: "LISTING_RESERVED" } }, { status: 409 }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Ce livre est réservé : vous pourrez changer d’édition après la réservation.");
    expect(push).not.toHaveBeenCalled();
  });

  it("an old draft listing whose stock was corrected is not deleted: the refusal is said (story 05-01)", async () => {
    const user = userEvent.setup();
    studio(draftOf({ listingId: "l1", listingStatus: "DRAFT", book: { title: "Ville cruelle" } }));
    answer = (url, method) => (method === "DELETE" && url.includes("/listings/") ? Response.json({ error: { code: "STOCK_HISTORY_KEPT" } }, { status: 409 }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getAllByRole("button", { name: "Supprimer le brouillon" }).at(-1)!);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Le stock de ce livre a déjà été corrigé : son historique est gardé, ce livre ne peut plus être supprimé.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("integration with 10-03: a suspended shop's studio says it is suspended since when and why, never « doit être validée »", () => {
    server = draftOf();
    api();
    renderWithIntl(<ListingStudio draft={draftOf()} shopName="Page 237" suspension={{ since: "2026-12-10T09:00:00.000Z", reason: "Livres piratés" }} />);
    expect(screen.getByText(/Boutique suspendue depuis le .* : lecture seule/)).toBeInTheDocument();
    expect(screen.getByText("Raison donnée par Binah Shelf : Livres piratés")).toBeInTheDocument();
    expect(screen.queryByText(/doit être validée/)).toBeNull();
  });

  it("integration with 10-03: suspended while typing, the refused save stops and the studio reads the suspension, on /en too", async () => {
    server = draftOf();
    api();
    answer = (url, method) =>
      method === "PATCH"
        ? Response.json({ error: { code: "SHOP_NOT_APPROVED", message: "Votre boutique est suspendue" } }, { status: 403 })
        : url === "/api/v1/seller/store/suspension"
          ? Response.json({ since: "2026-12-10T09:00:00.000Z", reason: "Pirated books" })
          : null;
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={english}>
        <ListingStudio draft={server} shopName="Page 237" />
      </NextIntlClientProvider>,
    );
    await user.type(screen.getByLabelText("Author"), "E");
    expect(await screen.findByText(/Shop suspended since .*: read only/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText("Reason given by Binah Shelf: Pirated books")).toBeInTheDocument();
    expect(screen.queryByText(/must be approved/)).toBeNull();
    await user.type(screen.getByLabelText("Author"), "za");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(saves()).toHaveLength(1);
  });

  it("story 10-04 review round 3 P2: the copy removed while the studio is open, the save refused 409 LISTING_REMOVED stops the saves and refreshes the page to « Retiré par Binah Shelf », never « Échec »", async () => {
    const user = userEvent.setup();
    studio(draftOf({ listingId: "l1", listingStatus: "PUBLISHED", book: { title: "Ville cruelle", author: "Mongo Beti" } }));
    answer = (_url, method) => (method === "PATCH" ? Response.json({ error: { code: "LISTING_REMOVED" } }, { status: 409 }) : null);
    await user.type(screen.getByLabelText("Auteur"), "E");
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 5000 });
    expect(screen.queryByText("Échec de l'enregistrement")).toBeNull();
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
    // Typing again sends nothing: every save would be refused.
    await user.type(screen.getByLabelText("Auteur"), "za");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(saves()).toHaveLength(1);
  });

  it("story 10-04 review round 4: « Publier » refused 409 LISTING_REMOVED (the copy removed meanwhile) refreshes the page to « Retiré par Binah Shelf », never a form error", async () => {
    const user = userEvent.setup();
    studio(readyDraft({ listingId: "l1", listingStatus: "PUBLISHED" }));
    answer = (url) => (url.endsWith("/publish") ? Response.json({ error: { code: "LISTING_REMOVED", message: "x" } }, { status: 409 }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier les modifications" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("on /en, the studio and its indicator speak English", () => {
    server = draftOf();
    api();
    render(
      <NextIntlClientProvider locale="en" messages={english}>
        <ListingStudio draft={draftOf()} shopName="Page 237" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Add a book" })).toBeInTheDocument();
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 4")).toBeInTheDocument();
  });

  it("a publish refusal reads in the page's language with its limit: /en says the description's 500 (story 12-02, R2)", async () => {
    server = draftOf({ book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 2500, description: "x" }, photos: [{ id: PHOTO, url: "https://res.cloudinary.com/x/image/upload/v1/a.jpg" }], missing: [] });
    api();
    answer = (url) =>
      url.endsWith("/publish")
        ? Response.json({ error: { code: "VALIDATION_FAILED", message: "La requête est invalide.", details: [{ field: "description", rules: ["listingText"], limits: { min: 1, max: 500 } }] } }, { status: 400 })
        : null;
    const user = userEvent.setup();
    render(
      <NextIntlClientProvider locale="en" messages={english}>
        <ListingStudio draft={server} shopName="Page 237" />
      </NextIntlClientProvider>,
    );
    await user.click(within(screen.getByRole("navigation", { name: "Steps" })).getByRole("button", { name: /Review and publish/ }));
    await user.click(screen.getByRole("button", { name: "Publish on my shopfront" }));
    expect((await screen.findAllByText("Between 1 and 500 visible characters.")).length).toBeGreaterThan(0);
    expect(screen.queryByText("La requête est invalide.")).toBeNull();
  });
});

describe("« Table des matières (si possible) » in the studio (story 11-05)", () => {
  it("a new copy's photo step offers it; a change without one does not; a change keeps its own, which can be removed and is saved as null", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    await user.click(step("Photos"));
    expect(screen.getByText("Table des matières (si possible)")).toBeInTheDocument();
    cleanup();

    studio(draftOf({ listingId: "l1", listingStatus: "PUBLISHED" }));
    await user.click(step("Photos"));
    expect(screen.queryByText("Table des matières (si possible)")).not.toBeInTheDocument();
    cleanup();

    const toc = "55555555-5555-4555-8555-555555555555";
    studio(draftOf({ listingId: "l1", listingStatus: "PUBLISHED", tableOfContents: { id: toc, url: `https://res.cloudinary.com/x/image/upload/v1/${toc}.jpg` } }));
    await user.click(step("Photos"));
    expect(screen.getByAltText("Table des matières (si possible)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retirer la table des matières" }));
    await waitFor(() => expect(saves().some((call) => call.body?.tableOfContentsUploadId === null)).toBe(true));
  });
});

describe("the draft as the studio holds it", () => {
  it("reads numbers back as typed digits, and saves only what changed", () => {
    const values = valuesOfDraft(draftOf({ book: { title: "Ville cruelle", publishedYear: 1954 }, copy: { priceXaf: 2500, condition: "GOOD" } }));
    expect(values.book).toMatchObject({ title: "Ville cruelle", year: "1954", author: "" });
    expect(values.copy).toMatchObject({ price: "2500", condition: "GOOD", quantity: 1 });
    expect(saveBodyOf({ book: { year: "19 54", title: "  " }, copy: { price: "2 500 F", sellerRef: "RAYON-B3" } }, "fr")).toEqual({
      book: { publishedYear: 1954, publishedYearText: null, title: null },
      copy: { priceXaf: 2500, priceText: null, sellerRef: "RAYON-B3" },
    });
    // Review round 2 P3: a number typed in letters is kept as typed (no number), and read back as typed; the API names its error.
    expect(saveBodyOf({ book: { year: "mille neuf cent", pages: "200 p" }, copy: { price: "deux mille" } }, null)).toEqual({
      book: { publishedYear: null, publishedYearText: "mille neuf cent", pages: null, pagesText: "200 p" },
      copy: { priceXaf: null, priceText: "deux mille" },
    });
    const typed = valuesOfDraft(draftOf({ book: { publishedYear: null, publishedYearText: "mille neuf cent", pagesText: "200 p" }, copy: { priceXaf: null, priceText: "deux mille" } }));
    expect(typed.book).toMatchObject({ year: "mille neuf cent", pages: "200 p" });
    expect(typed.copy.price).toBe("deux mille");
  });

  it("the draft's errors are said under their fields, and each missing code leads to its field", () => {
    const refusal = draftErrors({ errors: [{ field: "book.title", rules: ["maxLength"], limits: { max: 200 } }] });
    expect(refusal.book).toEqual({ title: "titleMissing" });
    expect(targetOf("INVALID_FIELDS", refusal)).toEqual({ step: "book", field: "book-title" });
    expect(targetOf("PICTURES", refusal)).toEqual({ step: "photos", field: "photos-section" });
    expect(targetOf("CONTACT_IN_TEXT", { fields: { description: "contact:phone" }, book: {} })).toEqual({ step: "copy", field: "copy-description" });
  });
});

/** Story 15-07, « L'ISBN d'abord »: the ISBN comes first; what it finds fills and locks the facts. */
describe("the ISBN first (story 15-07)", () => {
  const ISBN = "9781544512280";
  const OTHER_ISBN = "9782070360024";
  const FACTS = { title: "Can't Hurt Me", author: "David Goggins", publisher: "Lioncrest Publishing", publishedYear: 2018, pages: 366, language: "en" };
  const byIsbn = (reply: Record<string, unknown> | Response) => {
    const asked: string[] = [];
    answer = (url) => {
      if (!url.startsWith("/api/v1/seller/editions/by-isbn")) return null;
      asked.push(url);
      return reply instanceof Response ? reply.clone() : Response.json(reply);
    };
    return asked;
  };
  const isbn = () => screen.getByLabelText("ISBN");

  it("criterion 1: the ISBN is the book step's first field, with where to find it; « Pas d'ISBN ? » goes to the title", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const fields = screen.getAllByRole("textbox").concat(screen.getAllByRole("combobox"));
    const first = fields.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
    expect(first).toBe(isbn());
    expect(isbn()).toHaveAccessibleDescription(/Au dos du livre, au-dessus du code-barres/);
    await user.click(screen.getByRole("button", { name: "Pas d'ISBN ?" }));
    expect(title()).toHaveFocus();
  });

  it("criterion 2: a catalogue hit fills the book, locked, « D'après le catalogue Binah », kept by the draft", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const asked = byIsbn({ status: "CATALOGUE", source: "CATALOGUE", edition: { ...VILLE, isbn: "9782708701236" }, facts: null });
    await user.type(isbn(), "9782708701236");
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    expect(asked).toEqual(["/api/v1/seller/editions/by-isbn?isbn=9782708701236"]);
    expect(title()).toHaveValue("Ville cruelle");
    expect(title()).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Auteur")).toHaveAttribute("readonly");
    expect(screen.getAllByRole("img", { name: "Rempli d'après l'ISBN" }).length).toBeGreaterThanOrEqual(2);
    // The lock is said by the source line: never « Tout reste modifiable » (15-06's line for a suggestion picked).
    expect(screen.queryByText(/Tout reste modifiable/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Suivant" }));
    await waitFor(() => expect(server.isbnLookup).toEqual({ status: "CATALOGUE", source: "CATALOGUE" }));
    expect(server.fromEditionId).toBe(VILLE.id);
  });

  it("criterion 3: an Open Library hit fills title, author and details, locked, « D'après Open Library », titles as given", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    byIsbn({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: FACTS });
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(title()).toHaveValue("Can't Hurt Me");
    expect(screen.getByLabelText("Auteur")).toHaveValue("David Goggins");
    expect(screen.getByLabelText("Année")).toHaveValue("2018");
    expect(screen.getByLabelText("Année")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Signaler une erreur" })).toBeInTheDocument();
  });

  it("criterion 4: facts without a page count leave pages editable; every fact with a value is locked", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    byIsbn({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: { ...FACTS, pages: null } });
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombre de pages|Pages/)).not.toHaveAttribute("readonly");
    for (const label of ["Auteur", "Éditeur", "Année"]) expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  });

  it("criterion 5: an ISBN nobody knows says so; everything stays to fill", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    byIsbn({ status: "NONE", source: null, edition: null, facts: null });
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("Nous ne connaissons pas cet ISBN : remplissez la fiche.")).toBeInTheDocument();
    expect(title()).not.toHaveAttribute("readonly");
    await user.type(title(), "Mon livre");
    expect(title()).toHaveValue("Mon livre");
  });

  it("criterion 6: while looking up a skeleton shows; a source that cannot answer leaves the sheet free; « Réessayer » asks again", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    let release: (reply: Response) => void = () => undefined;
    const asked: string[] = [];
    answer = (url) => {
      if (!url.startsWith("/api/v1/seller/editions/by-isbn")) return null;
      asked.push(url);
      return asked.length === 1 ? new Promise<Response>((resolve) => (release = resolve)) : new Response(null, { status: 503 });
    };
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("Recherche de ce livre…")).toBeInTheDocument();
    expect(document.querySelectorAll("[data-slot=skeleton]").length).toBeGreaterThan(0);
    await waitFor(() => expect(asked).toHaveLength(1));
    release(new Response(null, { status: 503 }));
    expect(await screen.findByText("Recherche impossible pour l'instant.")).toBeInTheDocument();
    expect(title()).not.toHaveAttribute("readonly");
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(asked).toHaveLength(2));
  });

  it("review round 3 P2-1: a title typed first that is another book's: no endless skeleton, nothing locked nor overwritten", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const asked = byIsbn({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: FACTS });
    await user.type(title(), "Un autre livre");
    await user.type(isbn(), ISBN);
    await waitFor(() => expect(asked).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText("Recherche de ce livre…")).not.toBeInTheDocument());
    expect(document.querySelectorAll("[data-slot=skeleton]")).toHaveLength(0);
    expect(title()).toHaveValue("Un autre livre");
    expect(title()).not.toHaveAttribute("readonly");
    expect(screen.queryByText("D'après Open Library")).not.toBeInTheDocument();
  });

  it("review round 3 P2-1: a title typed first that differs only by apostrophe and accents is the same book: filled and locked", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    byIsbn({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: { ...FACTS, title: "L’Étranger" } });
    await user.type(title(), "L'Etranger");
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(title()).toHaveValue("L’Étranger");
    expect(title()).toHaveAttribute("readonly");
  });

  it("review round 3 P3: a draft from before this story (an ISBN, no lookup kept) is looked up when step 1 opens; what was typed is kept", async () => {
    const asked = byIsbn({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: FACTS });
    studio(draftOf({ book: { isbn: ISBN, title: "Can't hurt me" }, isbnLookup: null }));
    await waitFor(() => expect(asked).toEqual([`/api/v1/seller/editions/by-isbn?isbn=${ISBN}`]));
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(screen.getByLabelText("Auteur")).toHaveValue("David Goggins");
    expect(title()).toHaveAttribute("readonly");
  });

  it("review round 3 P3: « Publier » answered DRAFT_CHANGED shows the draft as it now is; the next save leaves from its revision", async () => {
    const user = userEvent.setup();
    const ready = { book: { title: "Ville cruelle", author: "Eza Boto" }, copy: { condition: "GOOD", priceXaf: 2500 }, photos: [{ id: PHOTO, url: `https://res.cloudinary.com/x/image/upload/v1/${PHOTO}.jpg` }], missing: [] } as Partial<ListingDraft>;
    studio(draftOf(ready));
    const elsewhere = draftOf({ ...ready, revision: 5, book: { title: "Un autre livre", author: "Quelqu'un", isbn: ISBN } });
    answer = (url) => (url.endsWith("/publish") ? Response.json({ error: { code: "DRAFT_CHANGED", message: "Ce brouillon a été modifié ailleurs : la dernière version est affichée.", details: { draft: elsewhere } } }, { status: 409 }) : null);
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(title()).toHaveValue("Un autre livre"));
    expect(screen.getByText("Étape 1 sur 4")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    server = elsewhere;
    answer = () => null;
    await user.type(screen.getByLabelText("Auteur"), "!");
    await user.click(step("Photos"));
    await waitFor(() => expect(saves().at(-1)?.body?.revision).toBe(5));
  });

  it("criterion 11, review P3: a locked ISBN is read-only; « Changer l'ISBN » asks first; « Changer » clears what it filled and the new ISBN is looked up, « Annuler » keeps all", async () => {
    const user = userEvent.setup();
    studio(draftOf({ book: { ...FACTS, isbn: ISBN }, isbnLookup: { status: "FOUND", source: "OPEN_LIBRARY" } }));
    expect(title()).toHaveAttribute("readonly");
    expect(isbn()).toHaveAttribute("readonly");
    // A keystroke never opens the overlay nor changes the ISBN.
    await user.type(isbn(), "1");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(isbn()).toHaveValue(ISBN);
    await user.click(screen.getByRole("button", { name: "Changer l'ISBN" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Changer d'ISBN efface la fiche remplie");
    await user.click(within(confirm).getByRole("button", { name: "Annuler" }));
    expect(isbn()).toHaveValue(ISBN);
    expect(screen.getByLabelText("Titre")).toHaveValue("Can't Hurt Me");
    // The drawer's closing animation never ends in jsdom: the page is still marked hidden.
    await user.click(screen.getByRole("button", { name: "Changer l'ISBN", hidden: true }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer" }));
    expect(isbn()).toHaveValue("");
    expect(isbn()).not.toHaveAttribute("readonly");
    expect(screen.getByLabelText("Titre")).toHaveValue("");
    expect(screen.getByLabelText("Titre")).not.toHaveAttribute("readonly");
    // Every keystroke of the new ISBN is kept, then it is looked up.
    const asked: string[] = [];
    answer = (url) => {
      if (!url.startsWith("/api/v1/seller/editions/by-isbn")) return null;
      asked.push(url);
      return Response.json({ isbn13: OTHER_ISBN, status: "NONE", source: null, edition: null, facts: null, locked: [] });
    };
    await user.type(isbn(), OTHER_ISBN);
    expect(isbn()).toHaveValue(OTHER_ISBN);
    await waitFor(() => expect(asked.some((url) => url.includes(OTHER_ISBN))).toBe(true));
  });

  it("criterion 11: « Pas d'ISBN ? » on a locked ISBN erases it and unlocks the facts, values kept", async () => {
    const user = userEvent.setup();
    studio(draftOf({ book: { ...FACTS, isbn: ISBN }, isbnLookup: { status: "FOUND", source: "OPEN_LIBRARY" } }));
    await user.click(screen.getByRole("button", { name: "Pas d'ISBN ?" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(isbn()).toHaveValue("");
    expect(title()).toHaveValue("Can't Hurt Me");
    expect(title()).not.toHaveAttribute("readonly");
  });

  it("criterion 11: an ISBN typed again after « Pas d'ISBN ? » on a catalogue hit is looked up again", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const asked = byIsbn({ status: "CATALOGUE", source: "CATALOGUE", edition: { ...VILLE, isbn: "9782708701236" }, facts: null });
    await user.type(isbn(), "9782708701236");
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Pas d'ISBN ?" }));
    expect(title()).not.toHaveAttribute("readonly");
    await user.type(isbn(), "9782708701236");
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    expect(title()).toHaveAttribute("readonly");
  });

  it("criterion 12: « Signaler une erreur » sends the facts named wrong and a note, then thanks", async () => {
    const user = userEvent.setup();
    studio(draftOf({ book: { ...FACTS, isbn: ISBN }, isbnLookup: { status: "FOUND", source: "OPEN_LIBRARY" } }));
    answer = (url) => (url.includes("/isbn-facts/") ? Response.json({ isbn13: ISBN }, { status: 201 }) : null);
    await user.click(screen.getByRole("button", { name: "Signaler une erreur" }));
    const dialog = await screen.findByRole("dialog");
    const send = within(dialog).getByRole("button", { name: "Envoyer" });
    expect(send).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox", { name: "Titre" }));
    await user.type(within(dialog).getByLabelText("Précisez (facultatif)"), "Il manque l'apostrophe");
    await user.click(send);
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Merci : Binah va vérifier cette fiche."));
    const report = sent.find((call) => call.url.includes("/isbn-facts/"))!;
    expect(report.url).toBe(`/api/v1/seller/isbn-facts/${ISBN}/reports`);
    expect(report.body).toEqual({ fields: ["title"], note: "Il manque l'apostrophe" });
  });

  it("a book picked from the suggestions is not looked up again", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const asked = byIsbn({ status: "CATALOGUE", source: "CATALOGUE", edition: VILLE, facts: null });
    answer = ((inner) => (url: string, method: string, body?: Record<string, unknown>) =>
      url.startsWith("/api/v1/seller/editions?") ? Response.json({ items: [VILLE] }) : inner(url, method, body))(answer);
    await user.type(title(), "Ville cr");
    await user.click(within(await screen.findByRole("listbox")).getAllByRole("option")[0]!);
    expect(isbn()).toHaveValue("9782708701236");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(asked).toEqual([]);
    expect(title()).not.toHaveAttribute("readonly");
  });
});

describe("story 15-08 review round 1 (P1): a copy never keeps a cover box the seller did not see", () => {
  const ISBN = "9782708701236";
  const cover = (reply: Record<string, unknown>) => {
    answer = (url) => (url.startsWith("/api/v1/seller/editions/cover") ? Response.json(reply) : null);
  };
  const publishes = async () => {
    const user = userEvent.setup();
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier sur ma vitrine" }));
    await waitFor(() => expect(sent.some((c) => c.url.endsWith("/publish"))).toBe(true));
    const publishAt = sent.findIndex((c) => c.url.endsWith("/publish"));
    return sent.slice(0, publishAt).filter((c) => c.method === "PATCH").map((c) => c.body?.useEditionCover);
  };

  it("no cover for the ISBN (NONE): « Publier » saves the box unticked first", async () => {
    cover({ status: "NONE", url: null, previewUrl: null });
    studio(readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" } }));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    expect(await publishes()).toContain(false);
  });

  const SIX = Array.from({ length: 6 }, (_, i) => ({ id: `33333333-3333-4333-8333-33333333333${i}`, url: `https://res.cloudinary.com/x/image/upload/v1/${i}.jpg` }));
  const full = (over: Partial<ListingDraft> = {}) =>
    readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" }, photos: SIX, missing: ["PICTURES"], ...over });

  it.each(["NONE", "UNKNOWN"])("six photos and a hidden box (%s), new copy: the box is unticked without « Publier », which opens", async (status) => {
    cover({ status, url: null, previewUrl: null });
    studio(full());
    const user = userEvent.setup();
    await user.click(step("Vérifier"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Publier sur ma vitrine" })).toBeEnabled(), { timeout: 3_000 });
    expect(saves().map((c) => c.body?.useEditionCover)).toContain(false);
  });

  it("five photos and the table of contents, NONE: the limit is reached too", async () => {
    cover({ status: "NONE", url: null, previewUrl: null });
    studio(full({ photos: SIX.slice(1), tableOfContents: SIX[0]! }));
    await waitFor(() => expect(saves().map((c) => c.body?.useEditionCover)).toContain(false), { timeout: 3_000 });
  });

  it.each([
    ["no photo, the picture listed, not known now: the cover may still come", "UNKNOWN", { photos: [] as ListingDraft["photos"] }],
    ["a change of a published copy keeps its cover on UNKNOWN", "UNKNOWN", { listingId: "l1", listingStatus: "PUBLISHED" as const }],
    ["six photos, the cover still looked for (PENDING)", "PENDING", {}],
  ])("%s: the box stays ticked", async (_name, status, over) => {
    cover({ status, url: null, previewUrl: null });
    studio(full(over));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 1_100)));
    expect(saves().map((c) => c.body?.useEditionCover)).not.toContain(false);
  });

  it("not known now (UNKNOWN) for a new copy: unticked too", async () => {
    cover({ status: "UNKNOWN", url: null, previewUrl: null });
    studio(readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" } }));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    expect(await publishes()).toContain(false);
  });

  it.each([429, 500])("review round 2 P2: a change of a published copy keeping its cover, the lookup failing (%i): « Publier » never unticks it", async (code) => {
    answer = (url) => (url.startsWith("/api/v1/seller/editions/cover") ? new Response(null, { status: code }) : null);
    studio(readyDraft({ listingId: "l1", listingStatus: "PUBLISHED", useEditionCover: true, book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" } }));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    const user = userEvent.setup();
    await user.click(step("Vérifier"));
    await user.click(screen.getByRole("button", { name: "Publier les modifications" }));
    await waitFor(() => expect(sent.some((c) => c.url.endsWith("/publish"))).toBe(true));
    const publishAt = sent.findIndex((c) => c.url.endsWith("/publish"));
    expect(sent.slice(0, publishAt).filter((c) => c.method === "PATCH").map((c) => c.body?.useEditionCover)).not.toContain(false);
  });

  it("a change of a published copy with 6 photos and a kept cover, not known now (UNKNOWN), nothing missing: « Publier » is open and never unticks it", async () => {
    cover({ status: "UNKNOWN", url: null, previewUrl: null });
    studio(full({ listingId: "l1", listingStatus: "PUBLISHED", useEditionCover: true, missing: [] }));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 1_100)));
    const user = userEvent.setup();
    await user.click(step("Vérifier"));
    expect(screen.getByRole("button", { name: "Publier les modifications" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Publier les modifications" }));
    await waitFor(() => expect(sent.some((c) => c.url.endsWith("/publish"))).toBe(true));
    expect(saves().map((c) => c.body?.useEditionCover)).not.toContain(false);
  });

  it("no ISBN: unticked", async () => {
    studio(readyDraft());
    expect(await publishes()).toContain(false);
  });

  it("a cover shown (FOUND, or PENDING with its box): the seller's choice is sent as it is", async () => {
    cover({ status: "PENDING", url: null, previewUrl: null });
    studio(readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" } }));
    await waitFor(() => expect(sent.some((c) => c.url.startsWith("/api/v1/seller/editions/cover"))).toBe(true));
    expect(await publishes()).not.toContain(false);
  });
});

describe("a cover that arrives alone (fix of story 15-08): the missing list is read again from the server", () => {
  const ISBN = "9782708701236";
  const PREVIEW = `/v1/seller/editions/cover/preview?isbn=${ISBN}`;
  const reads = () => sent.filter((call) => call.method === "GET" && call.url === `/api/v1/seller/drafts/${server.id}`);
  const publishButton = () => screen.getByRole("button", { name: "Publier sur ma vitrine" });
  const listed = () => within(document.querySelector<HTMLElement>('[data-slot="missing"]')!).queryAllByRole("button").length;
  /** What the test answers before the fake API (a held or failed call). */
  let first: typeof answer = () => null;
  /** All but a picture: the cover, still being fetched, is the only one. */
  const waiting = (over: Partial<ListingDraft> = {}) =>
    readyDraft({ book: { title: "Ville cruelle", author: "Eza Boto", language: "fr", isbn: ISBN }, isbnLookup: { status: "FOUND", source: "CATALOGUE" }, photos: [], missing: ["PICTURES"], ...over });
  const pass = (ms: number) => act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  async function open(draft: ListingDraft) {
    studio(draft);
    fireEvent.click(step("Vérifier"));
    await pass(1_000);
    expect(publishButton()).toBeDisabled();
    expect(listed()).toBe(1);
  }
  const arrives = async () => {
    coverFound = true;
    await pass(COVER_POLL_MS.closed);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    first = () => null;
    answer = async (url, method, body) => {
      const custom = await first(url, method, body);
      if (custom) return custom;
      if (!url.startsWith("/api/v1/seller/editions/cover")) return null;
      return Response.json(coverFound ? { status: "FOUND", url: null, previewUrl: PREVIEW } : { status: "PENDING", url: null, previewUrl: null });
    };
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("« Publier » opens with no other action, nothing saved; the draft is read once", async () => {
    await open(waiting());
    await arrives();
    expect(publishButton()).toBeEnabled();
    expect(listed()).toBe(0);
    await pass(60_000);
    expect(reads()).toHaveLength(1);
    expect(saves()).toHaveLength(0);
  });

  it("the box unticked: « Publier » stays closed, the picture still listed", async () => {
    await open(waiting({ useEditionCover: false }));
    await arrives();
    expect(publishButton()).toBeDisabled();
    expect(listed()).toBe(1);
  });

  it("too many pictures: still refused once the cover is there, and not asked in a loop", async () => {
    const photos = Array.from({ length: 6 }, (_, i) => ({ id: `33333333-3333-4333-8333-33333333333${i}`, url: `https://res.cloudinary.com/x/image/upload/v1/${i}.jpg` }));
    await open(waiting({ photos }));
    await arrives();
    await pass(60_000);
    expect(publishButton()).toBeDisabled();
    expect(listed()).toBe(1);
    expect(reads()).toHaveLength(1);
  });

  it("typing while the draft is read again: what is typed stays, is saved with no conflict, and its save has the last word", async () => {
    let release = () => {};
    first = (url, method) => {
      if (method !== "GET" || !url.startsWith("/api/v1/seller/drafts/")) return null;
      const stale = Response.json({ ...server, missing: missingOf(server) });
      return new Promise((resolve) => (release = () => resolve(stale)));
    };
    await open(waiting());
    await arrives();
    expect(reads()).toHaveLength(1);
    fireEvent.change(screen.getByLabelText(/^Prix/), { target: { value: "" } });
    release();
    await pass(100);
    // The read is older than what is typed: it opens nothing.
    expect(publishButton()).toBeDisabled();
    await pass(1_000);
    expect(screen.getByLabelText(/^Prix/)).toHaveValue("");
    expect(saves()).toHaveLength(1);
    expect(saves()[0]!.body).toMatchObject({ revision: 1, copy: { priceXaf: null } });
    expect(toastInfo).not.toHaveBeenCalled();
    expect(publishButton()).toBeDisabled();
    expect(listed()).toBe(1);
  });

  it("a save on its way when the cover arrives, answered as before it: the draft is read after that save", async () => {
    let release = () => {};
    first = (_url, method, body) => {
      if (method !== "PATCH") return null;
      server = { ...server, revision: 2, copy: { ...server.copy, ...(body!.copy as object) } };
      const before = Response.json({ ...server, missing: ["PICTURES"] });
      return new Promise((resolve) => (release = () => resolve(before)));
    };
    await open(waiting());
    fireEvent.change(screen.getByLabelText(/^Prix/), { target: { value: "3000" } });
    await pass(1_000);
    expect(saves()).toHaveLength(1);
    await arrives();
    expect(reads()).toHaveLength(0);
    release();
    await pass(100);
    expect(reads()).toHaveLength(1);
    expect(publishButton()).toBeEnabled();
    expect(screen.getByLabelText(/^Prix/)).toHaveValue("3000");
  });

  /** Answers the draft's read (GET) with `reply`. */
  const onRead = (reply: () => Response) => {
    first = (url, method) => (method === "GET" && url.startsWith("/api/v1/seller/drafts/") ? reply() : null);
  };

  it("saved on another device meanwhile (another revision), nothing unsent: the server's draft is taken, said, and the next save leaves from it", async () => {
    onRead(() => {
      server = { ...server, revision: 5, book: { ...server.book, title: "Un autre titre" } };
      return Response.json({ ...server, missing: [] });
    });
    await open(waiting());
    await arrives();
    expect(screen.getByLabelText("Titre")).toHaveValue("Un autre titre");
    expect(toastInfo).toHaveBeenCalledWith("Ce brouillon a été modifié ailleurs : la dernière version est affichée.");
    expect(publishButton()).toBeEnabled();
    expect(saves()).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(/^Prix/), { target: { value: "3000" } });
    await pass(1_000);
    expect(saves().map((c) => c.body?.revision)).toEqual([5]);
  });

  it("the server's draft taken when the cover arrives: a table of contents on its way still arrives", async () => {
    onRead(() => {
      server = { ...server, revision: 5, book: { ...server.book, title: "Un autre titre" } };
      return Response.json({ ...server, missing: [] });
    });
    await open(waiting());
    const upload = pickToc();
    await arrives();
    expect(screen.getByLabelText("Titre")).toHaveValue("Un autre titre");
    await act(async () => upload.ready());
    await pass(1_000);
    expect(saves().map((c) => c.body?.tableOfContentsUploadId)).toEqual([TOC]);
  });

  it("reads given up after 3 minutes: the connection back reads again; nothing listens once the studio is gone", async () => {
    let down = true;
    first = (url, method) => (down && method === "GET" && url.startsWith("/api/v1/seller/drafts/") ? new Response(null, { status: 503 }) : null);
    await open(waiting());
    await arrives();
    await pass(COVER_POLL_MS.for + COVER_POLL_MS.open);
    down = false;
    const asked = reads().length;
    await act(async () => void window.dispatchEvent(new Event("online")));
    await pass(100);
    expect(reads()).toHaveLength(asked + 1);
    expect(publishButton()).toBeEnabled();
    // Read once: the connection back again asks nothing more.
    await act(async () => void window.dispatchEvent(new Event("online")));
    cleanup();
    await act(async () => void window.dispatchEvent(new Event("online")));
    expect(reads()).toHaveLength(asked + 1);
  });

  it("a read older than the revision on screen: dropped", async () => {
    onRead(() => Response.json({ ...server, revision: 1, book: { ...server.book, title: "Ancien" }, missing: [] }));
    await open(waiting({ revision: 3 }));
    await arrives();
    expect(screen.getByLabelText("Titre")).toHaveValue("Ville cruelle");
    expect(toastInfo).not.toHaveBeenCalled();
    expect(publishButton()).toBeDisabled();
  });

  it.each([401, 403, 404])("the read refused (%i): not asked again", async (status) => {
    onRead(() => new Response(null, { status }));
    await open(waiting());
    await arrives();
    await pass(60_000);
    expect(reads()).toHaveLength(1);
  });

  it("the read answered 429: asked again", async () => {
    let failures = 1;
    first = (url, method) => (method === "GET" && url.startsWith("/api/v1/seller/drafts/") && failures-- > 0 ? new Response(null, { status: 429 }) : null);
    await open(waiting());
    await arrives();
    await pass(COVER_POLL_MS.open);
    expect(publishButton()).toBeEnabled();
    expect(reads()).toHaveLength(2);
  });

  it("the read keeps failing: given up after 3 minutes", async () => {
    onRead(() => new Response(null, { status: 503 }));
    await open(waiting());
    await arrives();
    await pass(COVER_POLL_MS.for + COVER_POLL_MS.open);
    const asked = reads().length;
    expect(asked).toBeGreaterThan(10);
    await pass(60_000);
    expect(reads()).toHaveLength(asked);
  });

  it("the focused line disappears: the change is said politely and the focus moves to the list's block", async () => {
    await open(waiting());
    const block = document.querySelector<HTMLElement>('[data-slot="missing"]')!;
    const live = block.querySelector('[aria-live="polite"]')!;
    expect(live).toHaveTextContent("Ce qu'il manque pour publier");
    within(block).getByRole("button").focus();
    await arrives();
    expect(block.querySelector('[aria-live="polite"]')).toBe(live);
    expect(live).toHaveTextContent("Tout est prêt : vous pouvez publier.");
    expect(document.activeElement).toBe(block);
  });

  it("a line disappears without the focus: the focus stays where it is", async () => {
    await open(waiting());
    const other = screen.getByRole("button", { name: "Supprimer le brouillon" });
    other.focus();
    await arrives();
    expect(listed()).toBe(0);
    expect(document.activeElement).toBe(other);
  });

  it("the read fails (network, 5xx): asked again a little later", async () => {
    let failures = 1;
    first = (url, method) => (method === "GET" && url.startsWith("/api/v1/seller/drafts/") && failures-- > 0 ? new Response(null, { status: 503 }) : null);
    await open(waiting());
    await arrives();
    expect(publishButton()).toBeDisabled();
    await pass(COVER_POLL_MS.open);
    expect(publishButton()).toBeEnabled();
    expect(reads()).toHaveLength(2);
  });
});

describe("the ISBN completes as you type (story 15-09)", () => {
  const CANT = { editionId: "55555555-5555-4555-8555-555555555555", isbn: "9781544512280", title: "Can't Hurt Me", author: "David Goggins", publisher: "Lioncrest Publishing", publishedYear: 2018, coverUrl: null, ownShop: false };
  const MINE = { ...VILLE, editionId: VILLE.id, publishedYear: 1954, coverUrl: null, ownShop: true };
  const FACTS = { title: "Can't Hurt Me", author: "David Goggins", publisher: "Lioncrest Publishing", publishedYear: 2018, pages: 366, language: "en" };
  const isbn = () => screen.getByRole("combobox", { name: "ISBN" });
  const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  /** The prefixes asked, and the lookups (15-07) asked; `reply` answers a prefix. */
  const catalogue = (reply: (digits: string) => Response | Promise<Response>) => {
    const prefixes: string[] = [];
    const lookups: string[] = [];
    answer = (url) => {
      if (url.startsWith("/api/v1/seller/editions/isbn-prefix")) {
        const digits = new URL(url, "http://x").searchParams.get("digits")!;
        prefixes.push(digits);
        return reply(digits);
      }
      if (url.startsWith("/api/v1/seller/editions/by-isbn")) {
        lookups.push(url);
        return Response.json({ status: "FOUND", source: "OPEN_LIBRARY", edition: null, facts: FACTS });
      }
      return null;
    };
    return { prefixes, lookups };
  };

  it("criterion 8: from 4 digits, 200 ms after the last keystroke, the editions show: the typed part in bold, the shop's own marked", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const { prefixes } = catalogue(() => Response.json({ suggestions: [MINE, CANT], typoOf: null }));
    await user.type(isbn(), "978");
    await pause(300);
    expect(prefixes).toEqual([]);
    await user.type(isbn(), "2");
    expect(prefixes).toEqual([]); // not before the pause
    const list = await screen.findByRole("listbox", { name: "Livres du catalogue Binah pour cet ISBN" });
    expect(prefixes).toEqual(["9782"]);
    expect(isbn()).toHaveAttribute("aria-expanded", "true");
    const [mine, cant] = within(list).getAllByRole("option");
    expect(mine).toHaveTextContent("Ville cruelle");
    expect(within(mine!).getByText("Déjà dans votre boutique")).toBeInTheDocument();
    expect(within(mine!).getByText("9782").tagName).toBe("B");
    expect(cant).not.toHaveTextContent("Déjà dans votre boutique");
  });

  it("criterion 8: keyboard: arrows choose, Enter takes, Escape closes; the pick runs 15-07's lookup, which fills and locks the sheet", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const { lookups } = catalogue(() => Response.json({ suggestions: [MINE, CANT], typoOf: null }));
    await user.type(isbn(), "9781");
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await user.type(isbn(), "5");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(isbn()).toHaveAttribute("aria-activedescendant", screen.getAllByRole("option")[1]!.id);
    await user.keyboard("{Enter}");
    expect(isbn()).toHaveValue("9781544512280");
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(lookups).toEqual(["/api/v1/seller/editions/by-isbn?isbn=9781544512280"]);
    expect(title()).toHaveValue("Can't Hurt Me");
    expect(title()).toHaveAttribute("readonly");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("criterion 8: digits still being typed are not « pas valide »; the sentence comes back when the field is left", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    catalogue(() => Response.json({ suggestions: [CANT], typoOf: null }));
    await user.type(isbn(), "9781");
    await screen.findByRole("option", { name: /Can't Hurt Me/ });
    await pause(900); // the draft is saved, and the shape check has run
    expect(screen.queryByText("Cet ISBN n'est pas valide : vérifiez ses chiffres.")).not.toBeInTheDocument();
    expect(isbn()).not.toHaveAttribute("aria-invalid", "true");
    await user.click(title());
    expect(await screen.findByText("Cet ISBN n'est pas valide : vérifiez ses chiffres.")).toBeInTheDocument();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("criterion 8: a tap (touch or mouse) takes a suggestion", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    catalogue(() => Response.json({ suggestions: [CANT], typoOf: null }));
    await user.type(isbn(), "9781");
    await user.click(await screen.findByRole("option", { name: /Can't Hurt Me/ }));
    expect(isbn()).toHaveValue("9781544512280");
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
  });

  it("criterion 8: an answer to older digits arriving after the newer one's is dropped", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    let releaseOld: (reply: Response) => void = () => undefined;
    const { prefixes } = catalogue((digits) =>
      digits === "9782" ? new Promise<Response>((resolve) => (releaseOld = resolve)) : Response.json({ suggestions: [CANT], typoOf: null }),
    );
    await user.type(isbn(), "9782");
    await waitFor(() => expect(prefixes).toEqual(["9782"]));
    await user.type(isbn(), "7");
    expect(await screen.findByRole("option", { name: /Can't Hurt Me/ })).toBeInTheDocument();
    releaseOld(Response.json({ suggestions: [MINE], typoOf: null }));
    await pause(50);
    expect(screen.queryByRole("option", { name: /Ville cruelle/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("criterion 9: a sheet already holding another book's title asks first; « Annuler » keeps it, « Remplacer » erases it and the lookup fills it", async () => {
    const user = userEvent.setup();
    studio(draftOf({ book: { title: "Un autre livre", author: "Quelqu'un" } }));
    const { lookups } = catalogue(() => Response.json({ suggestions: [CANT], typoOf: null }));
    await user.type(isbn(), "9781");
    await user.click(await screen.findByRole("option", { name: /Can't Hurt Me/ }));
    const ask = await screen.findByRole("alertdialog", { name: "Remplacer la fiche par ce livre ?" });
    await user.click(within(ask).getByRole("button", { name: "Annuler" }));
    // The drawer's closing animation keeps the page aria-hidden in jsdom: the fields by their label.
    expect(screen.getByLabelText("Titre")).toHaveValue("Un autre livre");
    expect(screen.getByLabelText("ISBN")).toHaveValue("9781");
    expect(lookups).toEqual([]);
    await user.type(screen.getByLabelText("ISBN"), "5");
    await user.click(await screen.findByRole("option", { name: /Can't Hurt Me/, hidden: true }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remplacer" }));
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(screen.getByLabelText("Titre")).toHaveValue("Can't Hurt Me");
    expect(screen.getByLabelText("Titre")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Auteur")).toHaveValue("David Goggins");
    await waitFor(() => expect(server.book).toMatchObject({ isbn: "9781544512280", title: "Can't Hurt Me", author: "David Goggins" }), { timeout: 2000 });
  });

  it("criterion 9: the same book's title already typed is not asked about", async () => {
    const user = userEvent.setup();
    studio(draftOf({ book: { title: "can’t  hurt me" } }));
    catalogue(() => Response.json({ suggestions: [CANT], typoOf: null }));
    await user.type(isbn(), "9781");
    await user.click(await screen.findByRole("option", { name: /Can't Hurt Me/ }));
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("criterion 10: a wrong check digit shows « Vouliez-vous dire… » with the near ISBNs and the invalid sentence", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const { prefixes } = catalogue(() => Response.json({ suggestions: [CANT], typoOf: "9781544512281" }));
    await user.type(isbn(), "9781544512281");
    const list = await screen.findByRole("listbox", { name: "Vouliez-vous dire…" });
    expect(within(list).getByText("Vouliez-vous dire…")).toBeInTheDocument();
    // Its heading is not read a second time inside the listbox named by it (review 15-09).
    expect(within(list).getByText("Vouliez-vous dire…")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Cet ISBN n'est pas valide : vérifiez ses chiffres.")).toBeInTheDocument();
    expect(prefixes).toEqual(["9781544512281"]);
    await user.click(within(list).getByRole("option", { name: /Can't Hurt Me/ }));
    expect(isbn()).toHaveValue("9781544512280");
  });

  it("criterion 11: a refusal, a 429 or a network failure shows nothing and never blocks: the complete ISBN still runs the lookup", async () => {
    const user = userEvent.setup();
    studio(draftOf());
    const failures = [new Response(null, { status: 429 }), new Response(null, { status: 403 }), new Response(null, { status: 503 })];
    const { prefixes, lookups } = catalogue(() => failures.shift() ?? Promise.reject(new TypeError("Failed to fetch")));
    for (const digit of "978154451228") {
      await user.type(isbn(), digit);
      await pause(250);
    }
    expect(prefixes.length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Trop d’essais/)).not.toBeInTheDocument();
    await user.type(isbn(), "0");
    expect(await screen.findByText("D'après Open Library")).toBeInTheDocument();
    expect(lookups).toHaveLength(1);
  });
});

describe("« Scanner le code-barres » (story 15-10)", () => {
  const ISBN = "9782708701236";
  type Code = { format: string; rawValue: string };
  const isbn = () => screen.getByLabelText("ISBN");
  const scanButton = () => screen.queryByRole("button", { name: "Scanner le code-barres de l'ISBN" });

  /** A phone that can scan: BarcodeDetector (ean_13) answering `frames` one by one, and a rear camera. */
  function phone(frames: Code[][] = [], camera: () => Promise<MediaStream> | undefined = () => undefined) {
    const tracks = [{ stop: vi.fn() }];
    const stream = { getTracks: () => tracks } as unknown as MediaStream;
    const detect = vi.fn(async () => frames.shift() ?? []);
    const Detector = vi.fn(function (this: { detect: typeof detect }) {
      this.detect = detect;
    }) as unknown as { getSupportedFormats: () => Promise<string[]> };
    Detector.getSupportedFormats = async () => ["ean_13"];
    vi.stubGlobal("BarcodeDetector", Detector);
    const getUserMedia = vi.fn(async () => (await camera()) ?? stream);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia, enumerateDevices: async () => [{ kind: "videoinput" }] },
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    return { tracks, getUserMedia, detect, stopped: () => tracks.every((track) => track.stop.mock.calls.length > 0) };
  }
  const lookups = () => sent.filter((call) => call.url.startsWith("/api/v1/seller/editions/by-isbn")).map((call) => call.url);

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "mediaDevices");
  });

  it("criterion 1: no « Scanner » without BarcodeDetector (ean_13) and a camera", async () => {
    studio(draftOf());
    await act(async () => undefined);
    expect(scanButton()).not.toBeInTheDocument();
    cleanup();
    // A detector, but no camera at all.
    phone();
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn(), enumerateDevices: async () => [] } });
    studio(draftOf());
    await act(async () => undefined);
    expect(scanButton()).not.toBeInTheDocument();
  });

  it("criteria 2 and 3: the rear camera opens; other codes are skipped; the book's EAN-13 fills the field, runs the lookup and stops the camera", async () => {
    const user = userEvent.setup();
    const device = phone([[{ format: "ean_13", rawValue: "9771234567003" }], [{ format: "ean_13", rawValue: ISBN }]]);
    studio(draftOf());
    answer = (url) => (url.startsWith("/api/v1/seller/editions/by-isbn") ? Response.json({ status: "CATALOGUE", source: "CATALOGUE", edition: VILLE, facts: null }) : null);
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    expect(await screen.findByText("Placez le code-barres du dos du livre dans le cadre.")).toBeInTheDocument();
    expect(device.getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: "environment" } }, audio: false });
    await waitFor(() => expect(isbn()).toHaveValue(ISBN));
    expect(device.stopped()).toBe(true);
    // Closed: the drawer's exit animation never ends in jsdom, its content is marked closed.
    expect(screen.getByText("Placez le code-barres du dos du livre dans le cadre.").closest("[role=dialog]")).toHaveAttribute("data-state", "closed");
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    expect(title()).toHaveValue("Ville cruelle");
    expect(lookups()).toEqual([`/api/v1/seller/editions/by-isbn?isbn=${ISBN}`]);
  });

  it("criterion 3: « Annuler » stops the camera, the field stays as it was", async () => {
    const user = userEvent.setup();
    const device = phone();
    studio(draftOf());
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    await waitFor(() => expect(device.detect).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Annuler" }));
    expect(device.stopped()).toBe(true);
    expect(isbn()).toHaveValue("");
    expect(lookups()).toEqual([]);
  });

  it("criterion 3: Escape (any close) stops the camera too", async () => {
    const user = userEvent.setup();
    const device = phone();
    studio(draftOf());
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    await waitFor(() => expect(device.detect).toHaveBeenCalled());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(device.stopped()).toBe(true));
  });

  it("criterion 4: a refused permission closes the sheet, says « Caméra indisponible : tapez l'ISBN. », and gives the field the focus", async () => {
    const user = userEvent.setup();
    phone([], () => Promise.reject(new DOMException("denied", "NotAllowedError")));
    studio(draftOf());
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    expect(await screen.findByText("Caméra indisponible : tapez l'ISBN.")).toBeInTheDocument();
    await waitFor(() => expect(isbn()).toHaveFocus());
    // Closed: the drawer's exit animation never ends in jsdom, its content is marked closed.
    expect(screen.getByText("Placez le code-barres du dos du livre dans le cadre.").closest("[role=dialog]")).toHaveAttribute("data-state", "closed");
    // Nothing blocked: the ISBN is typed, and the sentence goes with the first keystroke.
    await user.type(isbn(), "978");
    expect(isbn()).toHaveValue("978");
    expect(screen.queryByText("Caméra indisponible : tapez l'ISBN.")).not.toBeInTheDocument();
  });

  it("review 15-10 round 1: a code found gives the ISBN field the focus, even once « Scanner » is gone with the locked sheet", async () => {
    const user = userEvent.setup();
    phone([[{ format: "ean_13", rawValue: ISBN }]]);
    studio(draftOf());
    answer = (url) => (url.startsWith("/api/v1/seller/editions/by-isbn") ? Response.json({ status: "CATALOGUE", source: "CATALOGUE", edition: VILLE, facts: null }) : null);
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    await waitFor(() => expect(isbn()).toHaveValue(ISBN));
    await waitFor(() => expect(isbn()).toHaveFocus());
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    expect(scanButton()).not.toBeInTheDocument();
    expect(isbn()).toHaveFocus();
  });

  it("review 15-10 round 1: the studio unmounted with the scanner open stops the camera", async () => {
    const user = userEvent.setup();
    const device = phone();
    const view = studio(draftOf());
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    await waitFor(() => expect(device.detect).toHaveBeenCalled());
    expect(device.stopped()).toBe(false);
    view.unmount();
    expect(device.stopped()).toBe(true);
    const reads = device.detect.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(device.detect.mock.calls.length).toBe(reads);
  });

  it("a sheet filled from an ISBN shows no « Scanner »: « Changer l'ISBN » comes first", async () => {
    const user = userEvent.setup();
    phone();
    studio(draftOf());
    answer = (url) => (url.startsWith("/api/v1/seller/editions/by-isbn") ? Response.json({ status: "CATALOGUE", source: "CATALOGUE", edition: VILLE, facts: null }) : null);
    await user.type(isbn(), ISBN);
    expect(await screen.findByText("D'après le catalogue Binah")).toBeInTheDocument();
    expect(scanButton()).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Changer l'ISBN" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Changer" }));
    expect(isbn()).not.toHaveAttribute("readonly");
    // The alert's closing animation never ends in jsdom: the page is still marked hidden.
    expect(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN", hidden: true })).toBeInTheDocument();
  });

  it("criterion 5: only the ISBN reaches the API, as if typed", async () => {
    const user = userEvent.setup();
    phone([[{ format: "ean_13", rawValue: ISBN }]]);
    studio(draftOf());
    answer = (url) => (url.startsWith("/api/v1/seller/editions/by-isbn") ? Response.json({ status: "NONE", source: null, edition: null, facts: null }) : null);
    await user.click(await screen.findByRole("button", { name: "Scanner le code-barres de l'ISBN" }));
    await waitFor(() => expect(lookups()).toHaveLength(1));
    for (const call of sent) {
      expect(JSON.stringify(call.body ?? {})).not.toMatch(/data:image|blob:/);
      expect(call.url).not.toMatch(/scan|frame|image/i);
    }
  });
});

describe("what the seller receives (story 08-12)", () => {
  it("AC 7: the studio passes the shop's share to its preview", () => {
    server = draftOf();
    api();
    renderWithIntl(<ListingStudio draft={server} shopName="Page 237" shopRateBps={650} />);
    expect(document.querySelector("[data-slot=preview-receive]")!.textContent!.replace(/\s/g, " ")).toBe("Votre prix moins 6,5 %");
  });
});
