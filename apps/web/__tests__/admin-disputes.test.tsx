import { setViewport } from "@binah/ui/test/viewport";
import { screen, waitFor, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { createTranslator } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 09-05: « Litiges » of the guichet — the queue, one dispute, the owner's decision. */
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/disputes",
}));
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "adminDisputes" }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const ID = "00000000-0000-4000-8000-0000000000d1";
const LINE_A = "00000000-0000-4000-8000-0000000000a1";
const LINE_B = "00000000-0000-4000-8000-0000000000b1";
const item = (id: string, title: string) => ({ id, title, author: "Mongo Beti", quantity: 1, unitPriceXaf: 4500, photoUrl: null, pickedAt: null, copyPhotos: [] });
const ESCALATED = {
  id: ID,
  orderRef: "BNH-1612-0042",
  storeName: "Page 237",
  readerName: "Aïcha N.",
  order: { status: "HANDED_OVER", createdAt: "2026-12-14T09:00:00.000Z", paidAt: "2026-12-14T09:05:00.000Z", acceptedAt: "2026-12-14T10:00:00.000Z", readyAt: "2026-12-14T12:00:00.000Z", handedOverAt: "2026-12-15T09:00:00.000Z", handedOverByAdmin: false },
  reason: "MISSING_BOOK",
  status: "ESCALATED",
  itemIds: [LINE_A],
  outcome: null,
  refundItemIds: [],
  escalatedBy: "READER",
  openedAt: "2026-12-15T10:00:00.000Z",
  escalatedAt: "2026-12-16T11:00:00.000Z",
  decidedAt: null,
  decisionReason: null,
  decidedAgainst: null,
  items: [item(LINE_A, "Ville cruelle"), item(LINE_B, "Mission terminée")],
  entries: [
    { id: "e1", side: "READER", kind: "OPENED", text: "Il manque Ville cruelle dans le colis.", disagreeReason: null, itemIds: [LINE_A], photos: [], createdAt: "2026-12-15T10:00:00.000Z", mine: false, authorDeleted: false },
    { id: "e2", side: "READER", kind: "ESCALATED", text: null, disagreeReason: null, itemIds: [], photos: [], createdAt: "2026-12-16T11:00:00.000Z", mine: false, authorDeleted: false },
  ],
  history: { reader: { opened: 2, refunded: 1, decidedAgainst: 0 }, shop: { received: 4, refunded: 1, decidedAgainst: 1 } },
  badFaith: false,
};
const LIST = {
  total: 1,
  items: [{ id: ID, orderRef: "BNH-1612-0042", storeName: "Page 237", reason: "MISSING_BOOK", escalatedBy: "SYSTEM", openedAt: "2026-12-15T10:00:00.000Z", escalatedAt: "2026-12-16T11:00:00.000Z", lastMessage: { side: "SHOP", kind: "MESSAGE", text: "Nous regardons.", createdAt: "2026-12-15T12:00:00.000Z" } }],
};
const REASON = "Les photos montrent le livre manquant.";

let getReply: { status: number; body?: unknown } = { status: 200, body: ESCALATED };
const client = {
  GET: async () => {
    const ok = getReply.status === 200;
    return { data: ok ? getReply.body : undefined, error: ok ? undefined : getReply.body, response: new Response(null, { status: getReply.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: AdminDisputePage } = await import("@/app/[locale]/(admin)/admin/disputes/[id]/page");
const { default: AdminDisputesPage } = await import("@/app/[locale]/(admin)/admin/disputes/page");
const { decideDispute, decisionReasonFits, sidesOf } = await import("@/lib/admin-disputes");
const { adminNavItems, currentAdminTab } = await import("@/lib/admin-nav");

type Call = { url: string; method: string; body: unknown };
const calls: Call[] = [];
let postReply: () => Response = () => Response.json({ ...ESCALATED, status: "DECIDED" });

beforeEach(() => {
  calls.length = 0;
  getReply = { status: 200, body: ESCALATED };
  postReply = () => Response.json({ ...ESCALATED, status: "DECIDED" });
  for (const fn of [...Object.values(toast), refresh]) fn.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      calls.push({ url: input, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
      return postReply();
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const page = async (id = ID) => renderWithIntl(await AdminDisputePage({ params: Promise.resolve({ id }) }));

describe("« Litiges » of the guichet (story 09-05)", () => {
  it("lists the escalated disputes: who sent it, the ref and shop, the reason, the last thing said, « Ouvrir »", async () => {
    setViewport(1440);
    getReply = { status: 200, body: LIST };
    renderWithIntl(await AdminDisputesPage());
    const list = screen.getByRole("list", { name: "Litiges à trancher" });
    expect(list.textContent).toContain("Transmis par le système");
    expect(list.textContent).toContain("BNH-1612-0042 · Page 237");
    expect(list.textContent).toContain("Il manque un livre");
    expect(list.textContent).toContain("La boutique « Nous regardons. »");
    expect(within(list).getByRole("link", { name: "Ouvrir le litige de la commande BNH-1612-0042" })).toHaveAttribute("href", `/admin/disputes/${ID}`);
  });

  it("no escalated dispute: an honest empty state", async () => {
    getReply = { status: 200, body: { total: 0, items: [] } };
    renderWithIntl(await AdminDisputesPage());
    expect(screen.getByText("Aucun litige à trancher")).toBeInTheDocument();
  });

  it("refused by the desk's gate (story 10-07): nothing rendered, the layout shows the 404 or the code screen", async () => {
    for (const status of [401, 403, 404]) {
      getReply = { status, body: { error: { code: status === 403 ? "SECOND_FACTOR_REQUIRED" : "NOT_FOUND" } } };
      expect(await AdminDisputesPage()).toBeNull();
      expect(await AdminDisputePage({ params: Promise.resolve({ id: ID }) })).toBeNull();
    }
  });

  it("one dispute: the order's steps, the books with the one concerned, both parties' counts, the thread", async () => {
    setViewport(1440);
    await page();
    const article = screen.getByRole("article", { name: "Commande BNH-1612-0042" });
    expect(article.textContent).toContain("Aïcha N. · Page 237");
    expect(article.textContent).toContain("Motif : Il manque un livre");
    expect(within(article).getByRole("heading", { name: "La commande · Remise" })).toBeInTheDocument();
    const books = within(article).getAllByRole("listitem").filter((row) => row.textContent?.includes("Ville cruelle") || row.textContent?.includes("Mission terminée"));
    expect(books.find((row) => row.textContent?.includes("Ville cruelle"))?.textContent).toContain("Concerné");
    expect(books.find((row) => row.textContent?.includes("Mission terminée"))?.textContent).not.toContain("Concerné");
    expect(article.textContent).toContain("2 litiges ouverts · 1 remboursé · aucun tranché contre lui");
    expect(article.textContent).toContain("4 litiges reçus · 1 remboursé · 1 tranché contre elle");
    expect(within(article).getByRole("list", { name: "Échanges" }).textContent).toContain("Il manque Ville cruelle dans le colis.");
    // Story 08-07: a refund does not always leave by itself, and the owner is told when before deciding.
    expect(article.textContent).toContain("Il vous attend si le numéro qui a payé est incertain");
  });

  it("« Rembourser ces livres » with a reason, confirmed in the overlay: the call, the toast, the page read again", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("radio", { name: "Rembourser ces livres" }));
    expect(screen.getByRole("checkbox", { name: "Ville cruelle" })).toBeChecked();
    // Only the dispute's books can be refunded one by one.
    expect(screen.queryByRole("checkbox", { name: "Mission terminée" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Du lecteur" }));
    await user.type(screen.getByRole("textbox", { name: "Raison" }), REASON);
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    const alert = await screen.findByRole("alertdialog", { name: "Trancher le litige BNH-1612-0042 ?" });
    // The confirmation says what is decided: the outcome, how many books, whom it favours.
    expect(alert.textContent).toContain("Rembourser ces livres (1 livre) · En faveur du lecteur.");
    // Story 08-07: a refund then leaves, by itself or once the owner acts: the same words as the panel.
    expect(alert.textContent).not.toContain("Aucun argent ne bouge");
    expect(alert.textContent).toContain(messages.adminDisputes.decision.money);
    await user.click(within(alert).getByRole("button", { name: "Trancher" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ url: `/api/v1/admin/disputes/${ID}/decision`, method: "POST", body: { outcome: "REFUND_ITEMS", itemIds: [LINE_A], decidedAgainst: "SHOP", reason: REASON } });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Litige BNH-1612-0042 tranché."));
    expect(refresh).toHaveBeenCalled();
  });

  it("« Ne pas rembourser » offers the shop's favour or no further action, none chosen; a short reason, then no side, is said and nothing is sent; on a phone the confirmation is a drawer", async () => {
    setViewport(390);
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("radio", { name: "Ne pas rembourser" }));
    expect(screen.getByRole("radio", { name: "De la boutique" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Sans suite" })).not.toBeChecked();
    expect(screen.queryByRole("radio", { name: "Du lecteur" })).toBeNull();
    await user.type(screen.getByRole("textbox", { name: "Raison" }), "court");
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    expect(screen.getByRole("alert").textContent).toBe("Écrivez au moins 10 caractères.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await user.type(screen.getByRole("textbox", { name: "Raison" }), " mais suffisant maintenant");
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    expect(screen.getByRole("alert").textContent).toBe("Choisissez en faveur de qui.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "De la boutique" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    const drawer = await screen.findByRole("alertdialog");
    expect(drawer).toHaveAttribute("data-overlay-mode", "alert-drawer");
    expect(drawer.textContent).toContain("Ne pas rembourser · En faveur de la boutique.");
    expect(drawer.textContent).toContain("Rien n’est remboursé.");
    expect(drawer.textContent).not.toContain("Le remboursement part tout seul");
    expect(calls).toEqual([]);
  });

  it("story 18-01: the false-statement tick shows once a side is chosen, is unticked when the side changes, said in the confirmation and sent", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    const tick = () => screen.queryByRole("checkbox", { name: /fausse déclaration \(compte double\)/ });
    await user.click(screen.getByRole("radio", { name: "Ne pas rembourser" }));
    expect(tick()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "De la boutique" }));
    expect(tick()).toHaveAccessibleName("Le lecteur a fait une fausse déclaration (compte double)");
    await user.click(tick()!);
    // « Sans suite » is against no one: no tick; back to a side, it starts unticked.
    await user.click(screen.getByRole("radio", { name: "Sans suite" }));
    expect(tick()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "De la boutique" }));
    expect(tick()).not.toBeChecked();
    await user.click(tick()!);
    // The other outcome drops the side, and the tick with it.
    await user.click(screen.getByRole("radio", { name: "Rembourser toute la commande" }));
    expect(tick()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Du lecteur" }));
    expect(tick()).toHaveAccessibleName("La boutique a fait une fausse déclaration (compte double)");
    expect(tick()).not.toBeChecked();
    await user.click(tick()!);
    await user.type(screen.getByRole("textbox", { name: "Raison" }), REASON);
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Fausse déclaration : la décision compte double.");
    await user.click(within(dialog).getByRole("button", { name: "Trancher" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toEqual({ outcome: "REFUND_ALL", decidedAgainst: "SHOP", reason: REASON, badFaith: true });
  });

  it("review 09-05 round 1: no outcome nor side is chosen at first; sending without an outcome is refused; « Rembourser toute la commande » names every book in the confirmation", async () => {
    setViewport(1440);
    const user = userEvent.setup();
    await page();
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    // No side to pick before the outcome: which sides make sense depends on it.
    expect(screen.queryByRole("radiogroup", { name: "En faveur de" })).toBeNull();
    await user.type(screen.getByRole("textbox", { name: "Raison" }), REASON);
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    expect(screen.getByRole("alert").textContent).toBe("Choisissez une décision.");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Rembourser toute la commande" }));
    expect(screen.getByRole("radio", { name: "Du lecteur" })).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Sans suite" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    const alert = await screen.findByRole("alertdialog", { name: "Trancher le litige BNH-1612-0042 ?" });
    expect(alert.textContent).toContain("Rembourser toute la commande (2 livres) · Sans suite.");
    expect(calls).toEqual([]);
  });

  it("review 09-05 round 2: « Rembourser ces livres » with every line of the order ticked is the whole order: the confirmation says « Rembourser toute la commande »", async () => {
    setViewport(1440);
    getReply = { status: 200, body: { ...ESCALATED, reason: "CODE_CONTESTED", itemIds: [LINE_A, LINE_B] } };
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("radio", { name: "Rembourser ces livres" }));
    await user.click(screen.getByRole("radio", { name: "Du lecteur" }));
    await user.type(screen.getByRole("textbox", { name: "Raison" }), REASON);
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    const alert = await screen.findByRole("alertdialog");
    expect(alert.textContent).toContain("Rembourser toute la commande (2 livres) · En faveur du lecteur.");
    expect(alert.textContent).not.toContain("Rembourser ces livres");
    // One book unticked: back to « ces livres ».
    await user.click(within(alert).getByRole("button", { name: "Revenir" }));
    await user.click(screen.getByRole("checkbox", { name: "Mission terminée" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Rembourser ces livres (1 livre) · En faveur du lecteur.");
    expect(calls).toEqual([]);
  });

  it("review 09-05 round 2, requirement 3: the listing's photo beside the reader's, a handover confirmed by Binah Shelf, « Compte supprimé »; an order still ready links to « Commandes »", async () => {
    setViewport(1440);
    const LISTING = "https://res.cloudinary.com/binah/image/upload/v1/listings/ville-cruelle.jpg";
    const READER_PHOTO = "https://res.cloudinary.com/binah/image/upload/v1/disputes/colis.jpg";
    getReply = {
      status: 200,
      body: {
        ...ESCALATED,
        readerName: null,
        order: { ...ESCALATED.order, handedOverByAdmin: true },
        items: [{ ...item(LINE_A, "Ville cruelle"), photoUrl: LISTING }, item(LINE_B, "Mission terminée")],
        entries: [{ ...ESCALATED.entries[0]!, photos: [READER_PHOTO] }, ESCALATED.entries[1]!],
        history: { reader: { opened: 0, refunded: 0, decidedAgainst: 0 }, shop: { received: 4, refunded: 1, decidedAgainst: 1 } },
      },
    };
    await page();
    const article = screen.getByRole("article", { name: "Commande BNH-1612-0042" });
    expect(within(within(article).getByRole("list", { name: "Photo de l’annonce" })).getByRole("img", { name: "Ville cruelle" })).toHaveAttribute("src", LISTING);
    expect(within(within(article).getByRole("list", { name: "Photos du lecteur" })).getByRole("img", { name: "Photos du lecteur 1" })).toHaveAttribute("src", READER_PHOTO);
    expect(article.textContent).toContain("confirmée par Binah Shelf");
    expect(article.textContent).toContain("Compte supprimé · Page 237");
    expect(article.textContent).toContain("aucun litige ouvert · aucun remboursé · aucun tranché contre lui");
    expect(within(article).queryByRole("link", { name: "Ouvrir dans Commandes" })).toBeNull();
  });

  it("review 09-05 round 2, requirement 3: an order still waiting for its handover offers « Ouvrir dans Commandes »", async () => {
    setViewport(1440);
    getReply = { status: 200, body: { ...ESCALATED, reason: "NOT_HANDED_OVER", order: { ...ESCALATED.order, status: "READY_FOR_HANDOVER", handedOverAt: null } } };
    await page();
    const article = screen.getByRole("article", { name: "Commande BNH-1612-0042" });
    expect(article.textContent).toContain("La commande attend encore sa remise");
    expect(within(article).getByRole("link", { name: "Ouvrir dans Commandes" })).toHaveAttribute("href", "/admin/orders/BNH-1612-0042");
    expect(article.textContent).not.toContain("confirmée par Binah Shelf");
  });

  it("decided meanwhile: an info toast, the page read again", async () => {
    setViewport(1440);
    postReply = () => Response.json({ error: { code: "DISPUTE_ALREADY_DECIDED" } }, { status: 409 });
    const user = userEvent.setup();
    await page();
    await user.click(screen.getByRole("radio", { name: "Rembourser toute la commande" }));
    await user.click(screen.getByRole("radio", { name: "Du lecteur" }));
    await user.type(screen.getByRole("textbox", { name: "Raison" }), REASON);
    await user.click(screen.getByRole("button", { name: "Enregistrer la décision" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Trancher" }));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Ce litige vient d’être tranché."));
    expect(refresh).toHaveBeenCalled();
  });

  it("decided: the outcome, the side, the reason and the date, read only; no form", async () => {
    setViewport(1440);
    getReply = { status: 200, body: { ...ESCALATED, status: "DECIDED", outcome: "NO_REFUND", decidedAgainst: "READER", decisionReason: REASON, decidedAt: "2026-12-17T09:00:00.000Z" } };
    await page();
    const decided = screen.getByRole("region", { name: "Décision" });
    expect(decided.textContent).toContain("Ne pas rembourser · En faveur de la boutique");
    expect(decided.textContent).toContain(REASON);
    expect(screen.queryByRole("button", { name: "Enregistrer la décision" })).toBeNull();
    expect(decided.textContent).not.toContain("Fausse déclaration");
  });

  it("story 18-01: a decided dispute says the false statement, when it was ticked", async () => {
    getReply = { status: 200, body: { ...ESCALATED, status: "DECIDED", outcome: "NO_REFUND", decidedAgainst: "READER", badFaith: true, decisionReason: REASON, decidedAt: "2026-12-17T09:00:00.000Z" } };
    await page();
    expect(within(screen.getByRole("region", { name: "Décision" })).getByText("Fausse déclaration retenue : la faute compte double.")).toBeInTheDocument();
  });

  it("an id that is not one, or DISPUTE_NOT_FOUND: said", async () => {
    await page("nope");
    expect(screen.getByText("Ce litige est introuvable.")).toBeInTheDocument();
  });
});

describe("the decision's helpers and tab (story 09-05)", () => {
  it("the sides go with the outcome; the reason is 10 to 500 code points once tidied", () => {
    expect(sidesOf("REFUND_ALL")).toEqual(["SHOP", "NONE"]);
    expect(sidesOf("NO_REFUND")).toEqual(["READER", "NONE"]);
    expect(decisionReasonFits("  court   ")).toBe(false);
    expect(decisionReasonFits("x".repeat(10))).toBe(true);
    expect(decisionReasonFits("x".repeat(501))).toBe(false);
    expect(decisionReasonFits(`${"x".repeat(9)}​`)).toBe(false);
  });

  it("decideDispute: each refusal by its code; an id that is not one is never sent", async () => {
    const answer = (body: unknown, status: number) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
    const body = { outcome: "NO_REFUND" as const, decidedAgainst: "NONE" as const, reason: REASON };
    expect(await decideDispute(ID, body, answer({ error: { code: "DISPUTE_ALREADY_DECIDED" } }, 409))).toEqual({ ok: false, error: "alreadyDecided" });
    expect(await decideDispute(ID, body, answer({ error: { code: "DISPUTE_NOT_ESCALATED" } }, 409))).toEqual({ ok: false, error: "notEscalated" });
    expect(await decideDispute(ID, body, answer({ error: { code: "OWN_ORDER" } }, 409))).toEqual({ ok: false, error: "ownOrder" });
    expect(await decideDispute(ID, body, answer({ error: { code: "DISPUTE_DECISION_INVALID" } }, 400))).toEqual({ ok: false, error: "invalid" });
    expect(await decideDispute(ID, body, answer({ error: { code: "NOT_FOUND" } }, 404))).toEqual({ ok: false, error: "refused" });
    expect(await decideDispute(ID, body, answer({}, 500))).toEqual({ ok: false, error: "failed" });
    const never = vi.fn();
    expect(await decideDispute("../x", body, never as unknown as typeof fetch)).toEqual({ ok: false, error: "missing" });
    expect(never).not.toHaveBeenCalled();
  });

  it("« Litiges » is a tab of the desk after « Commandes », lit on a dispute's page", () => {
    const t = createTranslator({ locale: "fr", messages, namespace: "adminNav" });
    const items = adminNavItems(t, null);
    expect(items.map((entry) => entry.label)).toContain("Litiges");
    expect(items.findIndex((entry) => entry.key === "disputes")).toBe(items.findIndex((entry) => entry.key === "orders") + 1);
    expect(currentAdminTab(items, `/fr/admin/disputes/${ID}`, null)).toBe("disputes");
    expect(currentAdminTab(items, "/en/admin/disputes", null)).toBe("disputes");
  });
});

describe("« Litiges » of the guichet: each book's language (story 15-15)", () => {
  it("the dispute's books say their language; none kept says nothing (criteria 6, 7)", async () => {
    getReply = { status: 200, body: { ...ESCALATED, items: [{ ...item(LINE_A, "Deep Work"), language: "en" }, { ...item(LINE_B, "Deep Work"), language: null }] } };
    await page();
    const said = Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent);
    expect(said.length).toBeGreaterThan(0);
    expect(new Set(said)).toEqual(new Set(["Langue : Anglais"]));
  });
});
