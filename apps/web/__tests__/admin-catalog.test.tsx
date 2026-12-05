import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const replace = vi.fn();
const url = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace }),
  useSearchParams: () => url.params,
  usePathname: () => "/admin",
}));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "Africa/Douala" }),
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminDesk" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

type Answer = { status: number; data?: unknown };
const answers: Record<string, Answer> = {};
const client = {
  GET: async (path: string) => {
    const answer = answers[path] ?? { status: 200, data: { items: [] } };
    return { data: answer.data, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: AdminPage } = await import("@/app/(admin)/admin/page");
const { correctionChanges, correctionForm } = await import("@/lib/admin-references");

const NOW = new Date("2026-12-02T10:05:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

/** The board's « Sous l’orage » (4 h, a likely duplicate, no ISBN) and « Mathématiques Tle C » (3 h). */
const ORAGE = {
  id: "e-1",
  workId: "w-1",
  title: "Sous l’orage",
  author: "Seydou Badian",
  isbn: null,
  publisher: null,
  publishedYear: null,
  submittedAt: hoursAgo(4),
  newWork: true,
  shop: { id: "st-1", name: "Kiosque Mokolo" },
  duplicate: { editionId: "e-9", workId: "w-9", score: 92, title: "Sous l'orage", author: "Seydou Badian", isbn: "9782708701236", publisher: "Présence Africaine", publishedYear: 1963, format: null, status: "APPROVED" },
  copies: 2,
  thumbnails: ["/seed/listings/a.webp", "/seed/listings/b.webp"],
  ownedByYou: false,
};
const MATHS = {
  ...ORAGE,
  id: "e-2",
  workId: "w-2",
  title: "Mathématiques Tle C",
  author: "Ciam",
  isbn: "9789956000001",
  publisher: "Ciam",
  publishedYear: 2024,
  submittedAt: hoursAgo(3),
  shop: { id: "st-2", name: "La Petite Bibliothèque" },
  duplicate: null,
  copies: 1,
  thumbnails: [],
};
const DETAIL = {
  id: "e-1",
  workId: "w-1",
  submittedAt: hoursAgo(4),
  newWork: true,
  work: { title: "Sous l’orage", author: "Seydou Badian", language: "fr", rayon: "ROMANS", summary: null, status: "PENDING_REVIEW" },
  edition: { isbn: null, refusedIsbn: null, publisher: null, publishedYear: null, format: null, pages: null, status: "PENDING_REVIEW", reviewedAt: null, reviewNote: null },
  shop: { id: "st-1", name: "Kiosque Mokolo" },
  copies: [
    { id: "l-1", condition: "GOOD", priceXaf: 2500, status: "PUBLISHED", photoUrl: "/seed/listings/a.webp", photos: ["/seed/listings/a.webp", "/seed/listings/b.webp"], shopName: "Kiosque Mokolo" },
  ],
  duplicate: ORAGE.duplicate,
  history: [],
  ownedByYou: false,
};

function queue(references: unknown[], total = references.length) {
  answers["/v1/admin/book-references"] = { status: 200, data: { items: references, total } };
}

/** The browser's calls: the detail on GET, `reply` for the rest. */
function browser(reply: (url: string, init?: RequestInit) => Response = () => Response.json({ id: "e-1", decision: "APPROVED", editionId: "e-1", workId: "w-1" })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const target = input as string;
    if ((!init?.method || init.method === "GET") && target === "/api/v1/admin/book-references/e-1") return Response.json(DETAIL);
    return reply(target, init);
  });
}
const sent = (fetch: ReturnType<typeof browser>, path: string) =>
  fetch.mock.calls.filter(([target, init]) => target === `/api/v1/admin/${path}` && init?.method === "POST").map(([, init]) => JSON.parse(String(init!.body)));

const desk = async () => renderWithIntl(await AdminPage());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const key of Object.keys(answers)) delete answers[key];
  refresh.mockReset();
  replace.mockReset();
  url.params = new URLSearchParams();
  for (const fn of Object.values(toast)) fn.mockReset();
  setViewport(1440);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/admin: the book references (story 04-05)", () => {
  it.each([390, 1440])("reference rows oldest first at %i px", async (width) => {
    setViewport(width);
    queue([ORAGE, MATHS]);
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : aucune boutique n’attend sa vérification et 2 fiches livres sont à valider.");
    expect(screen.getByRole("link", { name: "2 fiches livres" })).toHaveAttribute("href", "/admin?kind=books#queue");
    expect(screen.getByRole("radio", { name: "Fiches livres · 2" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tout · 2" })).toBeChecked();

    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.querySelector(".font-serif")?.textContent)).toEqual(["Sous l’orage — Seydou Badian", "Mathématiques Tle C — Ciam"]);
    expect(rows[0]).toHaveTextContent("Fiche livre");
    expect(rows[0]).toHaveTextContent("depuis 4 h");
    expect(rows[0]).toHaveTextContent("Créée par Kiosque Mokolo · ISBN manquant");
    expect(rows[0]).toHaveTextContent("Doublon possible avec une fiche existante (92 %)");
    expect(rows[0]!.querySelectorAll("img")).toHaveLength(2);
    expect(within(rows[0]!).getByRole("button", { name: "Fusionner Sous l’orage" })).toBeInTheDocument();
    expect(within(rows[0]!).getByRole("button", { name: "Garder séparée : Sous l’orage" })).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("depuis 3 h");
    expect(rows[1]).toHaveTextContent("Créée par La Petite Bibliothèque");
    expect(rows[1]).not.toHaveTextContent("ISBN manquant");
    expect(rows[1]).toHaveTextContent("1 exemplaire en attente");
    // The board's check line without a duplicate (review 04-05, P3-14).
    expect(rows[0]).toHaveTextContent("2 exemplaires en attente");
    expect(rows[1]).toHaveTextContent("Éditeur et année renseignés");
    expect(within(rows[1]!).getByRole("button", { name: "Valider Mathématiques Tle C" })).toBeInTheDocument();
    expect(within(rows[1]!).getByRole("button", { name: "Corriger Mathématiques Tle C" })).toBeInTheDocument();
  });

  it("the « Fiches livres » chip and the bar's « Catalogue » filter the queue", async () => {
    queue([ORAGE]);
    answers["/v1/admin/shop-applications"] = { status: 200, data: { items: [{ id: "s-1", slug: "x", name: "Le Baobab", city: "YAOUNDE", district: "Bastos", status: "PENDING", submittedAt: hoursAgo(5), reviewedAt: null, owner: { name: "A" }, activityType: "SHOP_WITH_PREMISES", checks: [], phoneVerified: false, ownedByYou: false, ownerDeleted: false }] } };
    await desk();
    fireEvent.click(screen.getByRole("radio", { name: "Fiches livres · 1" }));
    expect(replace).toHaveBeenCalledWith("/admin?kind=books", { scroll: false });
    url.params = new URLSearchParams("kind=books");
    await desk();
    const lists = document.querySelectorAll("#queue");
    expect(within(lists[lists.length - 1] as HTMLElement).getAllByRole("listitem")).toHaveLength(1);
  });

  it("« Garder séparée » approves at once; the row leaves", async () => {
    queue([ORAGE]);
    const fetch = browser();
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Garder séparée : Sous l’orage" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Sous l’orage » est validée : ses exemplaires sont en ligne."));
    expect(sent(fetch, "book-references/e-1/approve")).toEqual([{}]);
    expect(refresh).toHaveBeenCalled();
  });

  it("the detail shows the fields, the copies and the duplicate side by side; a refusal needs its reason", async () => {
    queue([ORAGE]);
    const fetch = browser(() => Response.json({ id: "e-1", decision: "REFUSED", editionId: "e-1", workId: "w-1" }));
    await desk();
    fireEvent.click(screen.getAllByRole("button", { name: "Voir Sous l’orage" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Sous l’orage — Seydou Badian" });
    await within(dialog).findByText("Exemplaires rattachés (1)");
    expect(dialog).toHaveTextContent("Bon état · 2 500 F");
    // Every photo of the copy, in order (P3-14).
    expect(within(dialog).getAllByRole("img", { name: /^Photo / }).map((img) => [img.getAttribute("alt"), img.getAttribute("src")])).toEqual([
      ["Photo 1", "/seed/listings/a.webp"],
      ["Photo 2", "/seed/listings/b.webp"],
    ]);
    expect(dialog).toHaveTextContent("Doublon possible (92 %)");
    expect(dialog).toHaveTextContent("Présence Africaine");
    expect(dialog).toHaveTextContent("au catalogue");

    fireEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Écrivez au moins 10 caractères");
    fireEvent.change(within(dialog).getByLabelText("Raison du refus, pour le vendeur"), { target: { value: "  Fiche   en double.  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Refuser « Sous l’orage » ?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Refuser" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Sous l’orage » est refusée ; le vendeur est prévenu."));
    expect(sent(fetch, "book-references/e-1/refuse")).toEqual([{ reason: "Fiche en double." }]);
  });

  it("« Fusionner » opens the picker on the suggested duplicate, at the chosen level, confirmed first", async () => {
    queue([ORAGE]);
    const fetch = browser(() => Response.json({ id: "e-1", decision: "MERGED", editionId: "e-9", workId: "w-9" }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Fusionner Sous l’orage" }));
    const dialog = await screen.findByRole("dialog", { name: "Sous l’orage — Seydou Badian" });
    await within(dialog).findByText("Doublon suggéré");
    // Nothing chosen yet: said in place.
    fireEvent.click(within(dialog).getByRole("button", { name: "Fusionner" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Choisissez la fiche avec laquelle fusionner.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Choisir" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Autre édition de ce livre" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Fusionner" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Fusionner « Sous l’orage » avec « Sous l'orage » ?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Fusionner" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("« Sous l’orage » est fusionnée ; le vendeur est prévenu."));
    expect(sent(fetch, "book-references/e-1/merge")).toEqual([{ level: "WORK", targetId: "w-9" }]);
  });

  it("« Corriger » checks each field before sending, then sends only the fields changed; the API's refusal is said in place", async () => {
    queue([{ ...ORAGE, duplicate: null }]);
    const fetch = browser((target) =>
      target.endsWith("/correct") ? Response.json({ error: { code: "ISBN_EXISTS", message: "x", details: { editionId: "e-5", status: "PENDING_REVIEW" } } }, { status: 409 }) : Response.json({}),
    );
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Corriger Sous l’orage" }));
    const dialog = await screen.findByRole("dialog", { name: "Sous l’orage — Seydou Badian" });
    // Every field of a new book, with 04-04's rules (P3-11): language, rayon, format, summary too.
    expect(await within(dialog).findByLabelText("Titre")).toBeInTheDocument();
    for (const name of ["Français", "Romans", "Broché"]) expect(within(dialog).getByRole("radio", { name })).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Résumé")).toBeInTheDocument();

    // An invalid ISBN and a year that is not one: said at their field, nothing sent (P3-12).
    fireEvent.change(within(dialog).getByLabelText("ISBN (facultatif)"), { target: { value: "978-2-7087-0123-0" } });
    fireEvent.change(within(dialog).getByLabelText("Année"), { target: { value: "63" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Corriger et valider" }));
    const alerts = (await within(dialog).findAllByRole("alert")).map((a) => a.textContent);
    expect(alerts).toEqual(expect.arrayContaining(["Cet ISBN n'est pas valide : vérifiez ses chiffres.", "Une année entre 1450 et 2100."]));
    expect(sent(fetch, "book-references/e-1/correct")).toEqual([]);

    fireEvent.change(within(dialog).getByLabelText("ISBN (facultatif)"), { target: { value: "978-2-7087-0123-6" } });
    fireEvent.change(within(dialog).getByLabelText("Année"), { target: { value: "1963" } });
    fireEvent.change(within(dialog).getByLabelText("Titre"), { target: { value: "Sous l'orage" } });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Poche" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Corriger et valider" }));
    expect(await within(dialog).findByText("Cet ISBN est déjà en attente de vérification chez une autre boutique : traitez d’abord cette fiche.")).toBeInTheDocument();
    expect(sent(fetch, "book-references/e-1/correct")).toEqual([{ title: "Sous l'orage", isbn: "978-2-7087-0123-6", publishedYear: 1963, format: "POCHE" }]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("a capped queue says how many wait in all", async () => {
    queue([ORAGE, MATHS], 214);
    await desk();
    expect(screen.getByRole("radio", { name: "Fiches livres · 214" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("214 fiches livres sont à valider");
    expect(screen.getByText("Les 2 fiches les plus anciennes sont affichées sur 214 : les suivantes apparaissent à mesure que vous les traitez.")).toBeInTheDocument();
  });

  it("the admin's own shop's reference shows no decision", async () => {
    queue([{ ...ORAGE, ownedByYou: true }]);
    await desk();
    const row = within(document.getElementById("queue")!).getByRole("listitem");
    expect(row).toHaveTextContent("Proposée par votre boutique");
    expect(within(row).getAllByRole("button").map((b) => b.textContent)).toEqual(["Voir"]);
  });

  it("correctionChanges: emptied fields are null, the work's fields only for a new book", () => {
    const form = {
      title: "Autre",
      author: "Seydou Badian",
      language: "en" as const,
      rayon: "JEUNESSE" as const,
      summary: " Un résumé ",
      isbn: "",
      publisher: " Clé ",
      year: "1963",
      format: "RELIE" as const,
      pages: "",
    };
    expect(correctionChanges(DETAIL as never, form)).toEqual({ title: "Autre", language: "en", rayon: "JEUNESSE", summary: "Un résumé", publisher: "Clé", publishedYear: 1963, format: "RELIE" });
    expect(correctionChanges({ ...DETAIL, newWork: false } as never, form)).toEqual({ publisher: "Clé", publishedYear: 1963, format: "RELIE" });
    // A field emptied: null.
    const filled = { ...DETAIL, work: { ...DETAIL.work, summary: "Ancien" }, edition: { ...DETAIL.edition, pages: 120 } };
    expect(correctionChanges(filled as never, { ...correctionForm(filled as never), summary: "  ", pages: "" })).toEqual({ summary: null, pages: null });
  });
});
