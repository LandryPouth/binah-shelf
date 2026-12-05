import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const { approveShop, refuseShop, markCallbackDone, reasonFits, approveStoreChange, refuseStoreChange } = await import("@/lib/admin-shops");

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
  setViewport(1440);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("/admin: the guichet (story 03-04)", () => {
  it("rows oldest first with wait and checks", async () => {
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : 2 boutiques attendent leur vérification.");
    expect(screen.getByRole("link", { name: "2 boutiques" })).toHaveAttribute("href", "#queue");
    expect(screen.getByText("Mercredi 2 décembre · 11 h 05")).toBeInTheDocument();
    // Only the kinds that exist: no litiges or versements (the book references came with story 04-05).
    expect(screen.getByRole("radio", { name: "Tout · 3" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Boutiques · 2" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Fiches livres · 0" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);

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

  it("nothing waiting: a drawn empty state; a lost session renews; a reader gets nothing", async () => {
    queue([]);
    await desk();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Ce matin : aucune boutique n’attend sa vérification.");
    expect(screen.getByText("Rien à traiter pour l’instant.")).toBeInTheDocument();
    answers["/v1/admin/shop-applications"] = { status: 401 };
    expect(((await AdminPage()) as { props: { next: string } }).props.next).toBe("/admin");
    answers["/v1/admin/shop-applications"] = { status: 403 };
    await expect(AdminPage()).resolves.toBeNull();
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
    expect(dialog).toHaveTextContent(/Par Mireille, 2 décembre/);
    expect(within(dialog).getByRole("heading", { name: "Note précédente" })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(/Écrite le 30 novembre/);
    const history = within(dialog).getByRole("heading", { name: "Historique" }).parentElement!;
    expect(history).toHaveTextContent("Complément demandé");
    expect(history).toHaveTextContent("Mireille");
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
    expect(JSON.parse(post[1]!.body as string)).toEqual({ note: "Vue sur place, bienvenue." });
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
    expect(await refuseShop("s-1", "Une raison assez longue.", refusing(403, "OWN_APPLICATION"))).toEqual({ ok: false, error: "own" });
    expect(await markCallbackDone("c-1", refusing(409, "CALLBACK_CLOSED"))).toEqual({ ok: false, error: "closed" });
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

/** A storefront's change request waiting 2 h (story 03-07): a new name and hours. */
const CHANGE = {
  id: "r-1",
  store: { id: "st-1", slug: "page-237", name: "Page 237", city: "YAOUNDE", district: "Bastos" },
  createdAt: hoursAgo(2),
  fields: ["name", "hours"],
  ownedByYou: false,
};
const CHANGE_DETAIL = {
  id: "r-1",
  status: "PENDING",
  proposed: { name: "Page 237 bis", hours: "Lun – sam · 9 h – 19 h" },
  reason: "Nous avons déménagé <b>rue 2</b>",
  createdAt: hoursAgo(2),
  reviewedAt: null,
  reviewNote: null,
  store: CHANGE.store,
  ownerName: "Brice Mballa",
  ownedByYou: false,
  current: {
    name: "Page 237",
    tagline: "Librairie de quartier.",
    about: null,
    city: "YAOUNDE",
    district: "Bastos",
    address: "Rue 1.839",
    hours: null,
    specialities: ["JEUNESSE"],
    activityType: "SHOP_WITH_PREMISES",
  },
  history: [
    { id: "r-0", status: "REFUSED", proposed: { tagline: "x" }, reason: "Une phrase plus courte.", createdAt: hoursAgo(50), reviewedAt: hoursAgo(48), reviewNote: "Phrase trop vague." },
  ],
};

describe("/admin: the storefronts' change requests (story 03-07)", () => {
  function changes(items: unknown[]) {
    answers["/v1/admin/store-change-requests"] = { status: 200, data: { items } };
  }
  function changeBrowser(reply: (url: string, init?: RequestInit) => Response = () => Response.json({ id: "r-1", status: "APPROVED" })) {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = input as string;
      if ((!init?.method || init.method === "GET") && url.startsWith("/api/v1/admin/store-change-requests/")) return Response.json(CHANGE_DETAIL);
      return reply(url, init);
    });
  }
  const openChange = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Vérifier la modification de Page 237" }));
    return screen.findByRole("dialog", { name: "Modification · Page 237" });
  };

  it("« Modification · <shop> » rows sit beside the applications, oldest first, and count as shops", async () => {
    queue([BAOBAB, MAMA_ROSE], [CALLBACK]);
    changes([CHANGE]);
    await desk();
    expect(screen.getByText("1 modification de vitrine attend votre validation.")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Tout · 4" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Boutiques · 3" })).toBeInTheDocument();
    const rows = within(document.getElementById("queue")!).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Librairie Le Baobab"),
      expect.stringContaining("Stand Mama Rose"),
      expect.stringContaining("Rappel demandé"),
      expect.stringContaining("Modification · Page 237"),
    ]);
    expect(rows[3]).toHaveTextContent("depuis 2 h");
    expect(rows[3]).toHaveTextContent("Change : Nom, Horaires");
  });

  it("change request diff: « ancien → nouveau » for each field, the reason as text, the shop's history", async () => {
    queue([]);
    changes([CHANGE]);
    changeBrowser();
    await desk();
    const dialog = within(await openChange());
    const name = await dialog.findByText("Nom");
    expect(name.closest("[data-diff]")).toHaveTextContent("Page 237→ devient Page 237 bis");
    expect(dialog.getByText("Horaires").closest("[data-diff]")).toHaveTextContent("(vide)→ devient Lun – sam · 9 h – 19 h");
    expect(dialog.getByText("Nous avons déménagé <b>rue 2</b>")).toBeInTheDocument();
    expect(document.querySelector("[role=dialog] b")).toBeNull();
    expect(dialog.getByText(/Demandée le .* par Brice Mballa/)).toBeInTheDocument();
    expect(dialog.getByText(/^Refusée · /)).toBeInTheDocument();
    expect(dialog.getByText("Phrase trop vague.")).toBeInTheDocument();
  });

  it("« Valider » asks first, then writes and refreshes; « Refuser » needs a reason", async () => {
    queue([]);
    changes([CHANGE]);
    const fetchSpy = changeBrowser();
    await desk();
    const dialog = within(await openChange());
    await dialog.findByText("Nom");
    fireEvent.click(screen.getByRole("button", { name: "Refuser" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Écrivez au moins 10 caractères");
    expect(fetchSpy.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);

    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Valider la modification de Page 237 ?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Valider" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetchSpy).toHaveBeenCalledWith("/api/v1/admin/store-change-requests/r-1/approve", expect.objectContaining({ method: "POST" }));
    expect(toast.success).toHaveBeenCalledWith("La modification de Page 237 est en ligne.");
  });

  it("the admin's own shop: marked, no decision", async () => {
    queue([]);
    changes([{ ...CHANGE, ownedByYou: true }]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ...CHANGE_DETAIL, ownedByYou: true }));
    await desk();
    expect(screen.getByText("Votre propre boutique : un autre admin doit traiter cette demande")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Voir la modification de Page 237" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Modification · Page 237" }));
    await dialog.findByText("Votre propre boutique : un autre admin doit traiter cette demande.");
    expect(screen.queryByRole("button", { name: "Valider" })).toBeNull();
  });

  it("values the rules no longer allow: said, the detail stays open to refuse it", async () => {
    queue([]);
    changes([CHANGE]);
    changeBrowser(() => Response.json({ error: { code: "CHANGE_INVALID" } }, { status: 409 }));
    await desk();
    const dialog = within(await openChange());
    await dialog.findByText("Nom");
    fireEvent.click(screen.getByRole("button", { name: "Valider" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Valider" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Ces valeurs ne respectent plus les règles de la vitrine : refusez la demande en expliquant pourquoi."),
    );
    expect(screen.getByRole("dialog", { name: "Modification · Page 237" })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("the calls map OWN_REQUEST and NOT_PENDING", async () => {
    const refusing = (status: number, code?: string) => (async () => Response.json(code ? { error: { code } } : {}, { status })) as typeof fetch;
    expect(await approveStoreChange("r-1", refusing(403, "OWN_REQUEST"))).toEqual({ ok: false, error: "own" });
    expect(await approveStoreChange("r-1", refusing(409, "CHANGE_INVALID"))).toEqual({ ok: false, error: "invalid" });
    expect(await refuseStoreChange("r-1", "Une raison assez longue.", refusing(409, "NOT_PENDING"))).toEqual({ ok: false, error: "notPending" });
  });
});
