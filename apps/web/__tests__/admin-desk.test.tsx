import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
const replace = vi.fn();
/** The URL's query as the page reads it; a test changes it and renders again. */
const url = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace }),
  useSearchParams: () => url.params,
  usePathname: () => "/admin",
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
/** The page's language: French unless a test reads the board on /en. */
const pageLocale = vi.hoisted(() => ({ value: "fr" }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => pageLocale.value,
  // The page's own catalogue: /en reads en.json, as the app's request config does (review 2, P2-1).
  getTranslations: async (namespace: string) =>
    pageLocale.value === "en"
      ? createTranslator({ locale: "en", messages: enMessages, namespace: namespace as "adminDesk" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "adminDesk" }),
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
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: AdminPage } = await import("@/app/[locale]/(admin)/admin/page");
const { approveShop, refuseShop, markCallbackDone, reasonFits, correctFacts } = await import("@/lib/admin-shops");

const NOW = new Date("2026-12-02T10:05:00.000Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();

/** Two shops waiting (the board's « Le Baobab » 31 h, « Mama Rose » 6 h) and one callback. */
const BAOBAB = {
  id: "s-1",
  slug: "le-baobab",
  name: "Librairie Le Baobab",
  city: "YAOUNDE",
  district: "Mvog-Mbi",
  status: "PENDING",
  submittedAt: hoursAgo(31),
  reviewedAt: null,
  owner: { name: "Aïcha Ngono" },
  activityType: "SHOP_WITH_PREMISES",
  checks: [
    { check: "IDENTITY", seen: true },
    { check: "RCCM", seen: false },
  ],
  phoneVerified: true,
  ownedByYou: false,
  ownerDeleted: false,
};
const MAMA_ROSE = {
  ...BAOBAB,
  id: "s-2",
  slug: "mama-rose",
  name: "Stand Mama Rose",
  district: "Marché central",
  submittedAt: hoursAgo(6),
  activityType: "MARKET_STAND",
  checks: [
    { check: "IDENTITY", seen: true },
    { check: "STAND_PHOTO", seen: true },
  ],
};
const CALLBACK = { id: "c-1", requestedAt: hoursAgo(3), name: "Paul Ateba", phoneMasked: "+237 6•• •• •• 21", phone: "+237699124021" };

const DETAIL = {
  id: "s-1",
  slug: null,
  name: "Librairie Le Baobab",
  city: "YAOUNDE",
  district: "Mvog-Mbi",
  tagline: "Littérature africaine et jeunesse.",
  address: "Rue 1.839, en face de la pharmacie",
  specialities: ["LITTERATURE_AFRICAINE", "JEUNESSE"],
  activityType: "SHOP_WITH_PREMISES",
  status: "PENDING",
  reviewNote: "Précisez le repère : quelle pharmacie ?",
  submittedAt: hoursAgo(31),
  reviewedAt: null,
  updatedAt: hoursAgo(31),
  owner: { name: "Aïcha Ngono", email: "aicha@example.com", deleted: false },
  phone: "+237699124021",
  ownedByYou: false,
  phoneVerified: true,
  checks: [
    { check: "IDENTITY", seen: true, seenAt: hoursAgo(2), seenBy: "Mireille" },
    { check: "RCCM", seen: false, seenAt: null, seenBy: null },
  ],
  history: [{ decision: "CHANGES_REQUESTED", at: hoursAgo(40), by: "Mireille", reason: "Précisez le repère : quelle pharmacie ?", check: null }],
  previousNote: { note: "Précisez le repère : quelle pharmacie ?", at: hoursAgo(40) },
};

function queue(shops: unknown[], callbacks: unknown[] = []) {
  answers["/v1/admin/shop-applications"] = { status: 200, data: { items: shops } };
  answers["/v1/admin/callback-requests"] = { status: 200, data: { items: callbacks } };
}

/** The browser's calls to the API: the detail on GET, `reply` for the rest. */
function browser(reply: (url: string, init?: RequestInit) => Response = () => Response.json({ id: "s-1", status: "REFUSED" })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input as string;
    if ((!init?.method || init.method === "GET") && url.startsWith("/api/v1/admin/shop-applications/")) return Response.json(DETAIL);
    // `?kind=shops` also draws story 10-03's « Toutes les boutiques », which reads its own list.
    if ((!init?.method || init.method === "GET") && url.startsWith("/api/v1/admin/shops")) return Response.json({ items: [], nextCursor: null });
    return reply(url, init);
  });
}

const desk = async () => renderWithIntl(await AdminPage());
/** The page rendered again in place, as Next does when the URL's query changes. */
async function rerenderDesk(view: Awaited<ReturnType<typeof desk>>) {
  const page = await AdminPage();
  view.rerender(
    <NextIntlClientProvider locale="fr" messages={messages}>
      {page}
    </NextIntlClientProvider>,
  );
}
const rowOf = (name: string) => screen.getByText(name, { exact: false }).closest("li")!;
async function openDetail(name = "Librairie Le Baobab") {
  fireEvent.click(screen.getByRole("button", { name: `Vérifier ${name}` }));
  return screen.findByRole("dialog", { name });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  for (const key of Object.keys(answers)) delete answers[key];
  refresh.mockReset();
  replace.mockReset();
  url.params = new URLSearchParams();
  for (const fn of Object.values(toast)) fn.mockReset();
  pageLocale.value = "fr";
  setViewport(1440);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/admin: the guichet (story 03-04)", () => {
  it("on /en the eyebrow reads the English day and a 24-hour clock, never « 11 h 05 » (story 12-03, review 1 P1)", async () => {
    pageLocale.value = "en";
    queue([BAOBAB], []);
    await desk();
    expect(screen.getByText("Wednesday 2 December · 11:05")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/\d h \d/);
  });

  it("on /en the whole desk and a shop's application read English, with no French word (story 12-03, review 2 P2-1)", async () => {
    pageLocale.value = "en";
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        {await AdminPage()}
      </NextIntlClientProvider>,
    );
    const FRENCH = /\b(Boutiques?|boutiques?|attendent|Vérifier|Tout|Rappels?|depuis|heures?|Refuser|Valider|Fermer|Mercredi|décembre|vérification)\b|«|»|\d h \d/;
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("This morning: 2 bookshops are waiting for verification.");
    expect(document.body.textContent).not.toMatch(FRENCH);
    fireEvent.click(screen.getByRole("button", { name: /Librairie Le Baobab/ }));
    const dialog = await screen.findByRole("dialog", { name: "Librairie Le Baobab" });
    expect(dialog.textContent).not.toMatch(FRENCH);
    // Waits read in words, one plural per unit (review 2 P3): « for 31 hours », never « 31 h » nor « 2 d ».
    expect(document.body).toHaveTextContent("for 31 hours");
    expect(document.body).not.toHaveTextContent(/\b\d+ (d|min)\b/);
  });

  it("English waits are words in every unit: « for 1 day », « for 3 days », « for 1 minute », « for 45 minutes » (review 2 P3)", () => {
    const t = createTranslator({ locale: "en", messages: enMessages, namespace: "adminDesk.wait" });
    expect([t("days", { count: 1 }), t("days", { count: 3 }), t("minutes", { count: 1 }), t("minutes", { count: 45 })]).toEqual([
      "for 1 day",
      "for 3 days",
      "for 1 minute",
      "for 45 minutes",
    ]);
  });

  it("rows oldest first with wait and checks", async () => {
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : 2 boutiques attendent leur vérification.");
    expect(screen.getByRole("link", { name: "2 boutiques" })).toHaveAttribute("href", "#queue");
    expect(screen.getByText("Mercredi 2 décembre · 11 h 05")).toBeInTheDocument();
    // Only the kinds that exist: no litiges or versements, and no « Fiches livres » (story 04-08: no review of
    // book sheets); « Fiches » is the facts shops reported wrong (story 15-07), none here.
    expect(screen.getByRole("radio", { name: "Tout · 3" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Boutiques · 2" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Fiches livres/ })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Fiches · 0" })).toBeInTheDocument();
    // « Signalements » is the copies readers reported (story 10-05), none here.
    expect(screen.getByRole("radio", { name: "Signalements · 0" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(document.body).not.toHaveTextContent(/fiches? livres?/i);

    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Librairie Le Baobab · Mvog-Mbi"),
      expect.stringContaining("Stand Mama Rose · Marché central"),
      expect.stringContaining("Rappel demandé · +237 6•• •• •• 21"),
    ]);
    expect(rows[0]).toHaveTextContent("Boutique");
    expect(rows[0]).toHaveTextContent("depuis 31 h");
    expect(rows[0]).toHaveTextContent("Librairie avec local");
    expect(rows[0]).toHaveTextContent("Numéro WhatsApp vérifié ✓ · Pièce d’identité vue ✓ · RCCM à vérifier");
    expect(rows[1]).toHaveTextContent("depuis 6 h");
    expect(rows[1]).toHaveTextContent("Pièce d’identité vue ✓ · Photo du stand vue ✓");
    // The callback: masked in the row, the full number on « Appeler ».
    expect(rows[2]).toHaveTextContent("Paul Ateba");
    expect(rows[2]).toHaveTextContent("+237 6 99 12 40 21");
    expect(within(rows[2]!).getByRole("link", { name: "Appeler le +237 6 99 12 40 21" })).toHaveAttribute("href", "tel:+237699124021");

  });

  it("the filter is the URL's: a chip replaces it, and the list, the chips and the bar follow it (review P2-2)", async () => {
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    const view = await desk();
    fireEvent.click(screen.getByRole("radio", { name: "Boutiques · 2" }));
    expect(replace).toHaveBeenCalledWith("/admin?kind=shops", { scroll: false });
    // Next renders the page again with the new query (the bar's « Boutiques » link does the same).
    url.params = new URLSearchParams("kind=shops");
    await rerenderDesk(view);
    expect(screen.getByRole("radio", { name: "Boutiques · 2" })).toBeChecked();
    expect(within(document.getElementById("queue")!).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/Rappel demandé/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Tout · 3" }));
    expect(replace).toHaveBeenLastCalledWith("/admin", { scroll: false });
    url.params = new URLSearchParams();
    await rerenderDesk(view);
    expect(within(document.getElementById("queue")!).getAllByRole("listitem")).toHaveLength(3);
  });

  it("« Boutiques » with only callbacks waiting: its own empty state, never an empty list (review P3-4)", async () => {
    queue([], [CALLBACK]);
    url.params = new URLSearchParams("kind=shops");
    await desk();
    expect(screen.getByRole("radio", { name: "Boutiques · 0" })).toBeChecked();
    expect(screen.getByText("Aucune boutique n’attend sa vérification.")).toBeInTheDocument();
    expect(document.getElementById("queue")).toBeNull();
  });

  it("before noon « Ce matin », from noon « Aujourd’hui » (Douala time)", async () => {
    queue([BAOBAB]);
    vi.setSystemTime(new Date("2026-12-02T10:59:00.000Z"));
    const view = await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : 1 boutique attend sa vérification.");
    view.unmount();
    vi.setSystemTime(new Date("2026-12-02T11:00:00.000Z"));
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Aujourd’hui : 1 boutique attend sa vérification.");
    expect(screen.getByText("Mercredi 2 décembre · 12 h 00")).toBeInTheDocument();
  });

  it("nothing waiting: a drawn empty state; refused by the guichet's gate (404, 403, 401), nothing: the layout shows the 404 or the code screen (story 10-07)", async () => {
    queue([]);
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : aucune boutique n’attend sa vérification.");
    expect(screen.getByText("Rien à traiter pour l’instant.")).toBeInTheDocument();
    for (const status of [404, 403, 401]) {
      answers["/v1/admin/shop-applications"] = { status };
      await expect(AdminPage()).resolves.toBeNull();
    }
    expect(SessionRefresh).not.toHaveBeenCalled();
  });

  it("the admin's own application: marked, no decision (décidé par l’humain le 02/12)", async () => {
    queue([{ ...BAOBAB, ownedByYou: true }]);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ...DETAIL, ownedByYou: true }));
    await desk();
    expect(rowOf("Librairie Le Baobab · Mvog-Mbi")).toHaveTextContent("Votre propre demande : un autre admin doit la traiter");
    expect(screen.queryByRole("button", { name: "Vérifier Librairie Le Baobab" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voir Librairie Le Baobab" }));
    const dialog = await screen.findByRole("dialog", { name: "Librairie Le Baobab" });
    expect(await within(dialog).findByText("Votre propre demande : un autre admin doit la traiter.")).toBeInTheDocument();
    for (const name of ["Valider", "Refuser", "Demander un complément"]) expect(within(dialog).queryByRole("button", { name })).not.toBeInTheDocument();
    for (const box of within(dialog).getAllByRole("checkbox")) expect(box).toBeDisabled();
    fetchMock.mockRestore();
  });

  it("the detail shows every field, the owner, the checks with who, the previous note and the history", async () => {
    queue([BAOBAB]);
    browser();
    await desk();
    const dialog = await openDetail();
    await within(dialog).findByText("aicha@example.com");
    expect(dialog).toHaveTextContent("Aïcha Ngono");
    expect(within(dialog).getByRole("link", { name: "+237 6 99 12 40 21" })).toHaveAttribute("href", "tel:+237699124021");
    expect(dialog).toHaveTextContent("Littérature africaine et jeunesse.");
    expect(dialog).toHaveTextContent("Rue 1.839, en face de la pharmacie");
    expect(dialog).toHaveTextContent("Littérature africaine · Jeunesse");
    expect(within(dialog).getByRole("checkbox", { name: "Pièce d’identité vue" })).toBeChecked();
    expect(within(dialog).getByRole("checkbox", { name: "RCCM vu" })).not.toBeChecked();
    expect(dialog).toHaveTextContent("Par Mireille, 2 déc. 2026, 09:05");
    expect(within(dialog).getByRole("heading", { name: "Note précédente" })).toBeInTheDocument();
    // The shared module's date and 24-hour time at Douala's clock (story 12-03, review 1 P2): 18:05 UTC is 19:05.
    expect(dialog).toHaveTextContent("Écrite le 30 nov. 2026, 19:05");
    const history = within(dialog).getByRole("heading", { name: "Historique" }).parentElement!;
    expect(history).toHaveTextContent("Complément demandé");
    expect(history).toHaveTextContent("Mireille");
  });

  it("?shop=<id> from « Journal » opens that shop's detail; closing it drops ?shop= and keeps the chip (story 10-02)", async () => {
    queue([BAOBAB]);
    browser();
    url.params = new URLSearchParams("kind=shops&shop=s-1");
    await desk();
    const dialog = await screen.findByRole("dialog", { name: "Librairie Le Baobab" });
    await within(dialog).findByText("aicha@example.com");
    fireEvent.click(within(dialog).getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/admin?kind=shops", { scroll: false }));
  });

  it("?shop= naming a shop the queue does not hold opens nothing, says so and drops ?shop= (story 10-02, review 1)", async () => {
    queue([BAOBAB]);
    url.params = new URLSearchParams("kind=shops&shop=gone");
    await desk();
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Cette demande n’est plus dans la file : elle a été tranchée, ou elle attend plus loin dans la liste."));
    expect(replace).toHaveBeenCalledWith("/admin?kind=shops", { scroll: false });
  });

  it("a tick is sent and shown with who ticked it", async () => {
    queue([BAOBAB]);
    const fetchMock = browser(() =>
      Response.json({ checks: [DETAIL.checks[0], { check: "RCCM", seen: true, seenAt: hoursAgo(0), seenBy: "Mireille" }] }),
    );
    await desk();
    const dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("checkbox", { name: "RCCM vu" }));
    await waitFor(() => expect(within(dialog).getByRole("checkbox", { name: "RCCM vu" })).toBeChecked());
    const put = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    expect(put[0]).toBe("/api/v1/admin/shop-applications/s-1/checks/RCCM");
    expect(JSON.parse(put[1]!.body as string)).toEqual({ seen: true });
    expect(refresh).toHaveBeenCalled();
  });

  it("« Refuser » needs a reason, then asks (AlertOverlay), then refuses and refreshes", async () => {
    queue([BAOBAB]);
    const fetchMock = browser();
    await desk();
    const dialog = await openDetail();
    const field = await within(dialog).findByLabelText("Raison ou note pour le vendeur");
    fireEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Écrivez au moins 10 caractères pour le vendeur.");
    expect(field).toHaveFocus();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    fireEvent.change(field, { target: { value: "Le RCCM est illisible sur la photo." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    const ask = await screen.findByRole("alertdialog", { name: "Refuser Librairie Le Baobab ?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Refuser" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(post[0]).toBe("/api/v1/admin/shop-applications/s-1/refuse");
    expect(JSON.parse(post[1]!.body as string)).toEqual({ reason: "Le RCCM est illisible sur la photo." });
    expect(toast.success).toHaveBeenCalledWith("Librairie Le Baobab est refusée ; le vendeur est prévenu.");
  });

  it("« Demander un complément » sends the note; « Valider » asks first", async () => {
    queue([BAOBAB]);
    const fetchMock = browser(() => Response.json({}));
    await desk();
    let dialog = await openDetail();
    fireEvent.change(await within(dialog).findByLabelText("Raison ou note pour le vendeur"), { target: { value: "Envoyez le RCCM en photo nette." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Demander un complément" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Complément demandé pour Librairie Le Baobab ; le vendeur est prévenu."));
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")![0]).toBe("/api/v1/admin/shop-applications/s-1/request-changes");

    fetchMock.mockClear();
    dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
    const ask = await screen.findByRole("alertdialog", { name: "Valider Librairie Le Baobab ?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Librairie Le Baobab est validée et en ligne."));
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")![0]).toBe("/api/v1/admin/shop-applications/s-1/approve");
    // Story 08-05 (review 2): the applicant's name as the desk showed it goes with the approval.
    expect(JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")![1]!.body as string)).toEqual({ ownerName: "Aïcha Ngono" });
  });

  it("the applicant renamed since the file was read: said, the file read again, nothing approved (story 08-05)", async () => {
    queue([BAOBAB]);
    const fetchMock = browser(() => Response.json({ error: { code: "OWNER_NAME_CHANGED" } }, { status: 409 }));
    await desk();
    const dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
    const reads = () => fetchMock.mock.calls.filter(([url, init]) => url === "/api/v1/admin/shop-applications/s-1" && (!init?.method || init.method === "GET")).length;
    const before = reads();
    const ask = await screen.findByRole("alertdialog", { name: "Valider Librairie Le Baobab ?" });
    fireEvent.click(within(ask).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Le nom du compte a changé : relisez le dossier avant de valider."));
    await waitFor(() => expect(reads()).toBe(before + 1));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Librairie Le Baobab" })).toBeInTheDocument();
  });

  it("« Annuler » sends nothing, for « Valider » as for « Refuser » (review P2-3)", async () => {
    queue([BAOBAB]);
    const fetchMock = browser();
    await desk();
    const dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
    const approving = await screen.findByRole("alertdialog", { name: "Valider Librairie Le Baobab ?" });
    expect(approving).toHaveTextContent("Elle sera en ligne et son propriétaire deviendra libraire.");
    fireEvent.click(within(approving).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());

    fireEvent.change(within(dialog).getByLabelText("Raison ou note pour le vendeur"), { target: { value: "Le RCCM est illisible sur la photo." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    const refusing = await screen.findByRole("alertdialog", { name: "Refuser Librairie Le Baobab ?" });
    fireEvent.click(within(refusing).getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Librairie Le Baobab" })).toBeInTheDocument();
  });

  it("a note written before « Valider » is quoted in the confirmation: it is emailed with the approval (review P3-9)", async () => {
    queue([BAOBAB]);
    const fetchMock = browser(() => Response.json({}));
    await desk();
    const dialog = await openDetail();
    fireEvent.change(await within(dialog).findByLabelText("Raison ou note pour le vendeur"), { target: { value: "  Vue sur place,   bienvenue.  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Valider" }));
    const ask = await screen.findByRole("alertdialog", { name: "Valider Librairie Le Baobab ?" });
    expect(ask).toHaveTextContent("Elle sera en ligne et son propriétaire deviendra libraire. Cette note lui sera envoyée par email : « Vue sur place, bienvenue. »");
    fireEvent.click(within(ask).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({ note: "Vue sur place, bienvenue.", ownerName: "Aïcha Ngono" });
  });

  it("after a decision, focus goes to the next row's button, else to the heading; never to the page (review P2-3)", async () => {
    queue([BAOBAB, MAMA_ROSE]);
    browser(() => Response.json({}));
    const view = await desk();
    const decide = async (name: string) => {
      const dialog = await openDetail(name);
      fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
      fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Valider" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    };
    await decide("Librairie Le Baobab");
    await waitFor(() => expect(screen.getByRole("button", { name: "Vérifier Stand Mama Rose" })).toHaveFocus());
    // The last row: the page's heading, focusable for this.
    await decide("Stand Mama Rose");
    const heading = screen.getByRole("heading", { level: 1 });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveAttribute("tabindex", "-1");
    // Closed without deciding (Escape): back to the row's button.
    const dialog = await openDetail("Librairie Le Baobab");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Vérifier Librairie Le Baobab" })).toHaveFocus());
    view.unmount();
  });

  it("the owner's account gone meanwhile (OWNER_GONE): an error toast, and the queue read again (review P2-3)", async () => {
    queue([BAOBAB]);
    browser(() => Response.json({ error: { code: "OWNER_GONE" } }, { status: 409 }));
    await desk();
    const dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Le compte qui a demandé cette boutique n’existe plus."));
    expect(toast.info).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("the history: every round's ticks, the platform's refusal; the number's mark is the owner's verification", async () => {
    queue([BAOBAB]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({
        ...DETAIL,
        phoneVerified: false,
        history: [
          { decision: "CHECK_SEEN", at: hoursAgo(45), by: "Mireille", reason: null, check: "IDENTITY" },
          { decision: "CHECK_CLEARED", at: hoursAgo(44), by: "Mireille", reason: null, check: "IDENTITY" },
          { ...DETAIL.history[0] },
          { decision: "REFUSED", at: hoursAgo(1), by: null, reason: "Compte supprimé", check: null },
        ],
      }),
    );
    await desk();
    const dialog = await openDetail();
    const history = (await within(dialog).findByRole("heading", { name: "Historique" })).parentElement!;
    const lines = within(history).getAllByRole("listitem").map((li) => li.textContent);
    expect(lines[0]).toContain("Coché : Pièce d’identité vue");
    expect(lines[1]).toContain("Décoché : Pièce d’identité vue");
    expect(lines[2]).toContain("Complément demandé");
    expect(lines[3]).toContain("Refusée");
    expect(lines[3]).toContain("· Binah Shelf");
    expect(lines[3]).toContain("Compte supprimé");
    expect(dialog).toHaveTextContent("Numéro WhatsApp non vérifié par son propriétaire");
    expect(dialog).not.toHaveTextContent("Numéro WhatsApp vérifié ✓");
  });

  it("an owner whose account is gone: « Compte supprimé », only « Refuser »", async () => {
    queue([{ ...BAOBAB, ownerDeleted: true, owner: { name: "" } }]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ...DETAIL, owner: { name: "", email: null, deleted: true } }));
    await desk();
    expect(rowOf("Librairie Le Baobab · Mvog-Mbi")).toHaveTextContent("Compte supprimé");
    const dialog = await openDetail();
    expect(await within(dialog).findByRole("button", { name: "Refuser" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Valider" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Demander un complément" })).not.toBeInTheDocument();
  });

  it("a decision already taken by another admin says so and refreshes the row", async () => {
    queue([BAOBAB]);
    browser(() => Response.json({ error: { code: "NOT_PENDING" } }, { status: 409 }));
    await desk();
    const dialog = await openDetail();
    fireEvent.click(await within(dialog).findByRole("button", { name: "Valider" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Cette demande a déjà été traitée : la liste est à jour."));
    expect(refresh).toHaveBeenCalled();
  });

  it("a reason with HTML is shown as text, never rendered", async () => {
    queue([BAOBAB]);
    const html = '<img src=x onerror="alert(1)"> <b>gras</b>';
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ ...DETAIL, history: [{ ...DETAIL.history[0], reason: html }], previousNote: { note: html, at: hoursAgo(40) } }),
    );
    await desk();
    const dialog = await openDetail();
    expect((await within(dialog).findAllByText(html)).length).toBe(2);
    expect(dialog.querySelector("img, b")).toBeNull();
  });

  it("the detail is a bottom drawer at 390 px, and the refusal's confirmation too", async () => {
    setViewport(390);
    queue([BAOBAB]);
    browser();
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Vérifier Librairie Le Baobab" }));
    const drawer = await screen.findByRole("dialog", { name: "Librairie Le Baobab" });
    expect(drawer).toHaveAttribute("data-overlay-mode", "drawer");
    fireEvent.change(await within(drawer).findByLabelText("Raison ou note pour le vendeur"), { target: { value: "Le RCCM est illisible sur la photo." } });
    fireEvent.click(within(drawer).getByRole("button", { name: "Refuser" }));
    expect(await screen.findByRole("alertdialog", { name: "Refuser Librairie Le Baobab ?" })).toHaveAttribute("data-overlay-mode", "alert-drawer");
  });

  it("« Fait » closes a callback and refreshes", async () => {
    queue([], [CALLBACK]);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 204 }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Rappel de Paul Ateba fait" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/admin/callback-requests/c-1/done");
    expect(toast.success).toHaveBeenCalledWith("Le rappel de Paul Ateba est noté comme fait.");
  });
});

describe("the guichet's calls, in the browser", () => {
  it("map the API's refusals", async () => {
    const refusing = (status: number, code?: string) => (async () => Response.json(code ? { error: { code } } : {}, { status })) as typeof fetch;
    expect(await approveShop("s-1", refusing(409, "NOT_PENDING"))).toEqual({ ok: false, error: "notPending" });
    expect(await approveShop("s-1", refusing(409, "OWNER_GONE"))).toEqual({ ok: false, error: "ownerGone" });
    expect(await approveShop("s-1", refusing(409, "PHONE_IN_USE"))).toEqual({ ok: false, error: "phoneInUse" });
    expect(await approveShop("s-1", refusing(404))).toEqual({ ok: false, error: "notPending" });
    expect(await approveShop("s-1", refusing(409, "OWNER_NAME_CHANGED"))).toEqual({ ok: false, error: "ownerNameChanged" });
    expect(await refuseShop("s-1", "Une raison assez longue.", refusing(403, "OWN_APPLICATION"))).toEqual({ ok: false, error: "own" });
    expect(await markCallbackDone("c-1", refusing(409, "CALLBACK_CLOSED"))).toEqual({ ok: false, error: "closed" });
    // Review 15-07 P3: a correction to another work's title and author.
    expect(await correctFacts("9781544512280", { title: "T", author: "A", publisher: null, publishedYear: null, pages: null, language: null, reason: "r" }, refusing(409, "FACTS_SAME_AS_OTHER_BOOK"))).toEqual({ ok: false, error: "sameAsOtherBook" });
    expect(await refuseShop("s-1", "x", refusing(500))).toEqual({ ok: false, error: "failed" });
  });

  it("the reason's bounds are the API's, counted once tidied", () => {
    expect(reasonFits("Trop bref")).toBe(false);
    expect(reasonFits("   Neuf car.   ")).toBe(false);
    expect(reasonFits("Assez long")).toBe(true);
    expect(reasonFits("x".repeat(500))).toBe(true);
    expect(reasonFits("x".repeat(501))).toBe(false);
  });
});

describe("/admin: storefront changes go online at once (story 04-11)", () => {
  it.each([1440, 390])("no change-request row at %i px: the applications are there, no « Modification · » row", async (width) => {
    setViewport(width);
    const get = vi.spyOn(client, "GET");
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    await desk();
    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Librairie Le Baobab"),
      expect.stringContaining("Stand Mama Rose"),
      expect.stringContaining("Rappel demandé"),
    ]);
    expect(screen.getByRole("radio", { name: "Boutiques · 2" })).toBeInTheDocument();
    expect(screen.queryByText(/Modification|modification de vitrine/)).toBeNull();
    // The removed route is never read.
    expect(get.mock.calls.map(([path]) => path)).not.toContain("/v1/admin/store-change-requests");
  });
});

/** Story 15-07: « Fiche à corriger », the facts of an ISBN shops reported wrong, corrected once for every shop. */
describe("/admin: « Fiche à corriger » (story 15-07)", () => {
  const SHEET = {
    isbn13: "9781544512280",
    facts: { title: "Cant Hurt Me", author: "David Goggins", publisher: "Lioncrest Publishing", publishedYear: 2018, pages: 366, language: "en" },
    source: "OPEN_LIBRARY",
    editionsOfWork: 2,
    fields: [
      { field: "title", shops: 2 },
      { field: "pages", shops: 1 },
    ],
    shops: 2,
    notes: ["Il manque l'apostrophe"],
    since: hoursAgo(3),
  };
  const sheets = (items: unknown[]) => {
    answers["/v1/admin/isbn-facts/reports"] = { status: 200, data: { items } };
  };

  it("criterion 13: the row says the book, its ISBN, the facts named wrong, by how many shops, and the notes", async () => {
    queue([], []);
    sheets([SHEET]);
    await desk();
    expect(screen.getByRole("radio", { name: "Fiches · 1" })).toBeInTheDocument();
    expect(screen.getByText("1 fiche signalée par des boutiques.")).toBeInTheDocument();
    const row = rowOf("Cant Hurt Me");
    expect(row).toHaveTextContent("Fiche à corriger");
    expect(row).toHaveTextContent("ISBN 9781544512280");
    expect(row).toHaveTextContent("Titre · Nombre de pages");
    expect(row).toHaveTextContent("Signalé par 2 boutiques");
    expect(row).toHaveTextContent("« Il manque l'apostrophe »");
  });

  it("criterion 13: « Corriger » asks a reason, then sends the facts for every shop and refreshes", async () => {
    queue([], []);
    sheets([SHEET]);
    const fetch = browser(() => new Response(null, { status: 204 }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Corriger la fiche de Cant Hurt Me" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Le titre, l'auteur et la langue changent pour les 2 éditions de ce livre. Son lien ne change pas.")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Titre"), { target: { value: "Can't Hurt Me" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enregistrer la correction" }));
    expect(await within(dialog).findByText("Indiquez la raison de la correction.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText("Raison (obligatoire)"), { target: { value: "  Titre de la couverture  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Enregistrer la correction" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe("/api/v1/admin/isbn-facts/9781544512280");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(init?.body as string)).toEqual({
      title: "Can't Hurt Me",
      author: "David Goggins",
      publisher: "Lioncrest Publishing",
      publishedYear: 2018,
      pages: 366,
      language: "en",
      reason: "Titre de la couverture",
    });
  });

  it("criterion 13: « Ignorer » closes the reports; one already closed says so", async () => {
    queue([], []);
    sheets([SHEET]);
    const fetch = browser(() => Response.json({ error: { code: "FACTS_REPORT_NOT_FOUND" } }, { status: 404 }));
    await desk();
    fireEvent.click(screen.getByRole("button", { name: "Ignorer les signalements de Cant Hurt Me" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch.mock.calls[0]![0]).toBe("/api/v1/admin/isbn-facts/9781544512280/dismiss");
    expect(fetch.mock.calls[0]![1]?.method).toBe("POST");
  });

  it("« Fiches » shows the sheets only; none says so", async () => {
    queue([BAOBAB], [CALLBACK]);
    sheets([SHEET]);
    url.params = new URLSearchParams("kind=sheets");
    await desk();
    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("Cant Hurt Me")]);
    sheets([]);
    await desk();
    expect(screen.getByText("Aucune fiche n'a été signalée.")).toBeInTheDocument();
  });
});

/** Story 09-05, requirement 9 (review 09-05 round 2): the escalated disputes in the desk's sentence, linked to « Litiges ». */
describe("/admin: « N litiges à trancher » (story 09-05)", () => {
  it("counts the escalated disputes through the count route (never the rows) and links to « Litiges »; none: no sentence", async () => {
    const get = vi.spyOn(client, "GET");
    queue([BAOBAB], []);
    answers["/v1/admin/disputes/count"] = { status: 200, data: { total: 3 } };
    await desk();
    expect(screen.getByRole("link", { name: "3 litiges à trancher." })).toHaveAttribute("href", "/admin/disputes");
    const paths = get.mock.calls.map(([path]) => path);
    expect(paths).toContain("/v1/admin/disputes/count");
    expect(paths).not.toContain("/v1/admin/disputes");
  });

  it("no escalated dispute: no sentence", async () => {
    queue([BAOBAB], []);
    answers["/v1/admin/disputes/count"] = { status: 200, data: { total: 0 } };
    await desk();
    expect(screen.queryByText(/litiges? à trancher/)).toBeNull();
  });
});
