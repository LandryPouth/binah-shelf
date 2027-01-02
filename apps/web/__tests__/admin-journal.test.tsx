import { setViewport } from "@binah/ui/test/viewport";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-02: the guichet's « Journal » tab and `/admin/journal`. */
const nav = vi.hoisted(() => ({ pathname: "/admin/journal", search: "" }));
const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
  usePathname: () => nav.pathname,
}));
const SessionRefresh = vi.fn((_props: unknown) => null);
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "journal" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const answer: { status: number; data?: unknown } = { status: 200 };
const client = { GET: vi.fn(async (_path: string, _init: unknown) => ({ data: answer.data, response: new Response(null, { status: answer.status }) })) };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

// The sliding row itself, with the `current` it was handed recorded.
const slideRows = vi.hoisted(() => vi.fn((_current: string | null | undefined) => {}));
vi.mock("@binah/ui/components/slide-row", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@binah/ui/components/slide-row")>();
  return {
    SlideRow: (props: Parameters<typeof actual.SlideRow>[0]) => {
      slideRows(props.current);
      return actual.SlideRow(props);
    },
  };
});

const { default: JournalPage } = await import("@/app/[locale]/(admin)/admin/journal/page");
const { JournalList, fieldLabel, valueLabel } = await import("@/components/admin/journal/journal-list");
const { AdminNavLinks } = await import("@/components/admin/admin-nav-links");
const { adminNavItems } = await import("@/lib/admin-nav");

const SHOP = "6f1c2d4e-0b7a-4c3e-9f10-2a3b4c5d6e7f";
function line(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    action: "SHOP_APPROVED",
    kind: "shops",
    actor: { type: "you", name: null },
    subject: { type: "shop", id: SHOP, name: "Librairie Le Baobab", openable: false },
    reason: null,
    changes: [{ field: "status", before: "PENDING", after: "APPROVED" }],
    createdAt: "2026-12-13T09:30:00.000Z",
    ...overrides,
  };
}
const LINES = [
  line("l1", { action: "SHOP_PROFILE_CHANGED", actor: { type: "account", name: "Joël T." }, changes: [{ field: "tagline", before: "Avant", after: "Après" }] }),
  line("l2", { action: "PHONE_CALLBACK_DONE", kind: "callbacks", actor: { type: "system", name: null }, subject: { type: "account", id: "u1", name: "Aïcha N.", openable: false }, reason: "Numéro vérifié par WhatsApp", changes: [] }),
  line("l3", { reason: "Vue sur place", subject: { type: "shop", id: SHOP, name: "Librairie Le Baobab", openable: true } }),
];

const show = async (items = LINES, nextCursor: string | null = null, search: Record<string, string> = {}) => {
  answer.status = 200;
  answer.data = { items, nextCursor };
  return renderWithIntl(await JournalPage({ searchParams: Promise.resolve(search) }));
};

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  refresh.mockReset();
  replace.mockReset();
  client.GET.mockClear();
  for (const fn of Object.values(toast)) fn.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  nav.pathname = "/admin/journal";
  nav.search = "";
  setViewport(1440);
});
afterEach(() => vi.unstubAllGlobals());

describe("the guichet's « Journal » tab (story 10-02)", () => {
  it("comes last, after Traduction and Réglages (story 08-12), and is current on /admin/journal", () => {
    const t = createTranslator({ locale: "fr", messages, namespace: "adminNav" });
    renderWithIntl(<AdminNavLinks label="Guichet, rubriques" items={adminNavItems(t, null)} />);
    const tabs = within(screen.getByRole("navigation", { name: "Guichet, rubriques" })).getAllByRole("link");
    expect(tabs.map((tab) => tab.getAttribute("href"))).toEqual(["/admin", "/admin?kind=shops", "/admin/catalogue", "/admin/ideas", "/admin/orders", "/admin/disputes", "/admin/money", "/admin/translation", "/admin/settings", "/admin/journal"]);
    expect(screen.getByRole("link", { name: "Journal" })).toHaveAttribute("aria-current", "page");
  });

  it("on a phone's strip, the row is told which tab is current: « Journal » sits past the edge", () => {
    // `SlideRow` brings its `current` item into view, and leaves a slid row alone until it changes
    // (packages/ui slide-row.test.tsx): jsdom has no layout, so what the strip hands it is checked here.
    const t = createTranslator({ locale: "fr", messages, namespace: "adminNav" });
    renderWithIntl(<AdminNavLinks variant="strip" label="Guichet, navigation mobile" items={adminNavItems(t, null)} />);
    const strip = screen.getByRole("navigation", { name: "Guichet, navigation mobile" });
    expect(strip.querySelector("[data-slot=slide-row]")).not.toBeNull();
    expect(slideRows.mock.lastCall![0]).toBe("journal");
    expect(within(strip).getByRole("link", { name: "Journal" })).toHaveAttribute("aria-current", "page");
  });
});

describe("/admin/journal (story 10-02)", () => {
  it("rows, newest first as the API sends them: the action, what it was about, the reason, who and when", async () => {
    await show();
    const rows = within(screen.getByRole("list", { name: "Lignes du journal" })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Page de la boutique modifiée · Librairie Le Baobab");
    expect(rows[0]).toHaveTextContent("Par Joël T.");
    expect(rows[1]).toHaveTextContent("Rappel fait · Aïcha N.");
    expect(rows[1]).toHaveTextContent("Raison : Numéro vérifié par WhatsApp");
    expect(rows[1]).toHaveTextContent("Par Système");
    expect(rows[2]).toHaveTextContent("Par Vous");
    expect(within(rows[1]!).getByText("Rappel")).toBeInTheDocument();
    // A shop that still waits in the queue: its name opens its application's detail.
    expect(within(rows[2]!).getByRole("link", { name: "Ouvrir la demande de Librairie Le Baobab" })).toHaveAttribute("href", `/admin?kind=shops&shop=${SHOP}`);
    expect(within(rows[0]!).queryByRole("link")).toBeNull();
  });

  it("chips: Tout is on; « Boutiques » asks for ?kind=shops, and the API is asked for that kind", async () => {
    await show();
    const chips = within(screen.getByRole("radiogroup", { name: "Filtrer le journal" })).getAllByRole("radio");
    expect(chips.map((chip) => chip.textContent)).toEqual(["Tout", "Boutiques", "Rappels", "Modération", "Commandes", "Paiements", "Réglages", "Sécurité"]);
    expect(chips[0]).toHaveAttribute("aria-checked", "true");
    fireEvent.click(chips[1]!);
    expect(replace).toHaveBeenCalledWith("/admin/journal?kind=shops", { scroll: false });

    client.GET.mockClear();
    await show(LINES, null, { kind: "shops" });
    expect(client.GET).toHaveBeenCalledWith("/v1/admin/journal", expect.objectContaining({ params: { query: { kind: "shops" } } }));
    client.GET.mockClear();
    await show(LINES, null, { kind: "nope" });
    expect(client.GET).toHaveBeenCalledWith("/v1/admin/journal", expect.objectContaining({ params: { query: {} } }));
  });

  it("row opens the change overlay", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Boutique validée" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("data-slot", "dialog-content");
    expect(dialog).toHaveTextContent("Ce qui a changé");
    expect(dialog).toHaveTextContent("Statut : En attente → Validée");
  });

  it("the overlay names every value the writers record: the account's role, a city, a list item by item, a refused change's fields (review 1, P2)", async () => {
    await show([
      line("a", { changes: [{ field: "status", before: "PENDING", after: "APPROVED" }, { field: "ownerRole", before: "READER", after: "SELLER" }] }),
      line("b", {
        action: "SHOP_PROFILE_CHANGED",
        changes: [
          { field: "city", before: "YAOUNDE", after: "DOUALA" },
          { field: "activityType", before: null, after: "MARKET_STAND" },
          { field: "specialities", before: "[]", after: '["NEUF","LITTERATURE_AFRICAINE"]' },
        ],
      }),
      line("c", { action: "SHOP_PROFILE_CHANGE_REFUSED", kind: null, changes: [{ field: "fields", before: null, after: '["name","hours"]' }] }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Boutique validée" }));
    let dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Rôle du compte : Lecteur → Libraire");
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Page de la boutique modifiée" }));
    dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Ville : Yaoundé → Douala");
    expect(dialog).toHaveTextContent("Type d’activité : vide → Stand ou bouquiniste de marché");
    expect(dialog).toHaveTextContent("Spécialités : vide → Neuf, Littérature africaine");
    expect(dialog).not.toHaveTextContent('"NEUF"');
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Modification de la page refusée" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Champs : vide → Nom, Horaires");
  });

  it("a handed-over order: named by its ref, the time shown as a date and an hour, never raw (09-01, review round 2)", async () => {
    await show([
      line("h", {
        action: "ORDER_HANDED_OVER",
        kind: "orders",
        subject: { type: "order", id: "o1", name: "BNH-1412-0007", openable: false },
        changes: [{ field: "status", before: "READY_FOR_HANDOVER", after: "HANDED_OVER" }, { field: "handedOverAt", before: null, after: "2026-12-14T09:05:00.000Z" }],
      }),
    ]);
    expect(screen.getByRole("listitem")).toHaveTextContent("Colis remis · Commande BNH-1412-0007");
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Colis remis" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent("2026-12-14T09:05");
    expect(dialog).toHaveTextContent(/Remis le : vide → .*10:05/);
  });

  it("a dispute's line opens its dispute in « Litiges », even once decided; another order line is plain text (review 09-05 round 2)", async () => {
    const DISPUTE = "0b6a8f8e-5d2c-4d6e-9b1a-2f3c4d5e6f70";
    await show([
      line("d", { action: "DISPUTE_DECIDED", kind: "orders", subject: { type: "order", id: "o1", name: "BNH-1812-0001", openable: false, disputeId: DISPUTE }, changes: [] }),
      line("h", { action: "ORDER_HANDED_OVER", kind: "orders", subject: { type: "order", id: "o2", name: "BNH-1412-0007", openable: false }, changes: [] }),
    ]);
    const [decided, handed] = screen.getAllByRole("listitem");
    expect(within(decided!).getByRole("link", { name: "Ouvrir le litige de la commande BNH-1812-0001" })).toHaveAttribute("href", `/admin/disputes/${DISPUTE}`);
    expect(within(handed!).queryByRole("link")).toBeNull();
  });

  it("a change of the rates reads in percent, never in basis points (story 08-12)", async () => {
    await show([
      line("p1", {
        action: "PRICING_CHANGED",
        kind: "settings",
        subject: { type: "setting", id: SHOP, name: null, openable: false },
        reason: "tarif pilote",
        changes: [
          { field: "commissionRateBps", before: "1000", after: "850" },
          { field: "providerFeeBps", before: "300", after: "300" },
          { field: "buyerShareBps", before: "10000", after: "5000" },
        ],
      }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Frais et taux changés" }));
    const changes = within(await screen.findByRole("dialog")).getAllByRole("listitem");
    expect(changes.map((row) => row.textContent!.replace(/\s/g, " "))).toEqual([
      "Commission Binah Shelf : 10 % → 8,5 %",
      "Frais du prestataire de paiement : 3 % → 3 %",
      "Part payée par le lecteur : 100 % → 50 %",
    ]);
  });

  it("a line with no before / after says so", async () => {
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Rappel fait" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Aucun avant / après enregistré pour cette ligne.");
  });

  it("the overlay is a drawer on a phone", async () => {
    setViewport(390);
    await show();
    fireEvent.click(screen.getByRole("button", { name: "Voir ce qui a changé : Boutique validée" }));
    const panel = await screen.findByRole("dialog");
    expect(panel).toHaveAttribute("data-slot", "drawer-content");
    expect(panel).toHaveTextContent("Statut : En attente → Validée");
  });

  it("« Plus ancien » adds the next page under the first, never a line twice, and goes when there is no more", async () => {
    await show(LINES, "cursor-1");
    fetchMock.mockResolvedValueOnce(Response.json({ items: [line("l3"), line("l4", { action: "SHOP_REFUSED" })], nextCursor: null }));
    fireEvent.click(screen.getByRole("button", { name: "Plus ancien" }));
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Lignes du journal" })).getAllByRole("listitem")).toHaveLength(4));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/admin/journal?cursor=cursor-1");
    expect(screen.queryByRole("button", { name: "Plus ancien" })).toBeNull();
  });

  it("« Plus ancien » failing says so", async () => {
    await show(LINES, "cursor-1");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    fireEvent.click(screen.getByRole("button", { name: "Plus ancien" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Impossible de charger la suite. Réessayez."));
  });

  it("empty: « Rien d'enregistré pour l'instant »", async () => {
    await show([]);
    expect(screen.getByText("Rien d’enregistré pour l’instant")).toBeInTheDocument();
  });

  it("an unknown code shows raw, a deleted account « Compte supprimé »", async () => {
    await show([line("x", { action: "SOMETHING_NEW", kind: null, actor: { type: "deleted", name: null }, subject: { type: "account", id: "u", name: null, openable: false } })]);
    const row = within(screen.getByRole("list", { name: "Lignes du journal" })).getByRole("listitem");
    expect(row).toHaveTextContent("SOMETHING_NEW · Compte supprimé");
    expect(row).toHaveTextContent("Par Compte supprimé");
    expect(row).toHaveTextContent("Autre");
  });

  it("refused by the gate (404 to anyone but an admin, 403 without the second factor, 401): the page renders nothing, the layout shows the 404 or the code screen (story 10-07)", async () => {
    answer.data = undefined;
    for (const status of [404, 403, 401]) {
      answer.status = status;
      expect(await JournalPage({ searchParams: Promise.resolve({}) })).toBeNull();
    }
    expect(SessionRefresh).not.toHaveBeenCalled();
  });

  it("« Plus ancien » refused by the gate (the second factor's 12 hours over) refreshes, so the layout brings the code screen back (story 10-07)", async () => {
    await show(LINES, "cursor-1");
    fetchMock.mockResolvedValueOnce(Response.json({ error: { code: "SECOND_FACTOR_REQUIRED" } }, { status: 403 }));
    fireEvent.click(screen.getByRole("button", { name: "Plus ancien" }));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("/en/admin/journal (story 10-02)", () => {
  it("a payout number's states read as words, never as codes, in both languages (08-05, review 3)", async () => {
    for (const [words, locale, active, scheduled] of [[messages, "fr", "Actif", "Prévu"], [en, "en", "Active", "Scheduled"]] as const) {
      const t = createTranslator({ locale, messages: words, namespace: "journal" });
      expect(valueLabel(t as never, "status", "ACTIVE")).toBe(active);
      expect(valueLabel(t as never, "status", "SCHEDULED")).toBe(scheduled);
    }
  });

  it("the money comparison's line reads in words, field by field and verdict by verdict, in both languages (08-09, review 1)", () => {
    for (const [words, locale] of [[messages, "fr"], [en, "en"]] as const) {
      const t = createTranslator({ locale, messages: words, namespace: "journal" }) as never;
      for (const field of ["verdict", "differenceXaf", "soldeXaf", "cashXaf", "unbooked", "stray", "payouts"]) expect(fieldLabel(t, field)).not.toBe(field);
      for (const verdict of ["MATCH", "IN_FLIGHT", "FEES", "DRIFT"]) expect(valueLabel(t, "verdict", verdict)).not.toBe(verdict);
    }
  });

  it("labels, chips and the overlay's field names read in English", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <JournalList filter="all" initial={{ items: LINES as never, nextCursor: "c" }} />
      </NextIntlClientProvider>,
    );
    const chips = within(screen.getByRole("radiogroup", { name: "Filter the journal" })).getAllByRole("radio");
    expect(chips.map((chip) => chip.textContent)).toEqual(["All", "Shops", "Callbacks", "Moderation", "Orders", "Payments", "Settings", "Security"]);
    const rows = within(screen.getByRole("list", { name: "Journal lines" })).getAllByRole("listitem");
    expect(rows[2]).toHaveTextContent("Shop approved · Librairie Le Baobab");
    expect(rows[2]).toHaveTextContent("By You");
    expect(screen.getByRole("button", { name: "Older" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See what changed: Shop approved" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Status: Pending → Approved");
  });
});
