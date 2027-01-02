import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DisputeView } from "@/lib/disputes";
import { renderWithIntl } from "./intl";

const refresh = vi.fn();
vi.mock("@/i18n/navigation", async () => {
  const actual = await vi.importActual<typeof import("@/i18n/navigation")>("@/i18n/navigation");
  return { ...actual, useRouter: () => ({ refresh, replace: vi.fn(), push: vi.fn() }) };
});
vi.mock("next/navigation", () => ({ usePathname: () => "/orders/BNH-1812-0001/dispute", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh, replace: vi.fn() }) }));
const toast = { success: vi.fn(), error: vi.fn() };
vi.mock("sonner", () => ({ toast }));

const { openDispute, refundDispute } = await import("@/lib/disputes");
const { ReaderDispute } = await import("@/components/disputes/reader-dispute");
const { ShopDispute } = await import("@/components/disputes/shop-dispute");

const LINE_A = "00000000-0000-4000-8000-00000000000a";
const LINE_B = "00000000-0000-4000-8000-00000000000b";
const item = (id: string, title: string) => ({ id, title, language: "fr", author: "Mongo Beti", quantity: 1, unitPriceXaf: 4300, photoUrl: null, pickedAt: null, copyPhotos: [] as string[] });
const VIEW: DisputeView = {
  orderRef: "BNH-1812-0001",
  storeName: "Page 237",
  openable: ["CODE_CONTESTED", "WRONG_BOOK", "CONDITION_NOT_AS_DESCRIBED", "DAMAGED_OR_PAGES_MISSING", "MISSING_BOOK"],
  items: [item(LINE_A, "Ville cruelle"), item(LINE_B, "Mission terminée")],
  dispute: null,
};
const OPEN: DisputeView = {
  ...VIEW,
  openable: [],
  dispute: {
    id: "00000000-0000-4000-8000-0000000000d1",
    reason: "DAMAGED_OR_PAGES_MISSING",
    status: "OPEN",
    itemIds: [LINE_A],
    outcome: null,
    refundItemIds: [],
    outcomeBy: null,
    escalatedBy: null,
    openedAt: "2026-12-18T08:00:00Z",
    shopAnsweredAt: null,
    shopProposedResolvedAt: null,
    resolvedAt: null,
    escalatedAt: null,
    decidedAt: null,
    decisionReason: null,
    escalatesFrom: "2026-12-19T08:00:00Z",
    canEscalate: false,
    entries: [
      { id: "e1", side: "READER", kind: "OPENED", text: "Les dernières pages sont collées.", disagreeReason: null, itemIds: [], photos: ["https://res.cloudinary.com/binah/image/upload/v1/a.jpg"], createdAt: "2026-12-18T08:00:00Z", mine: false, authorDeleted: false },
    ],
  },
};
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.restoreAllMocks();
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("disputes (story 09-04)", () => {
  it("the client posts to the party's route, and says a 14-02 refusal, a code or a signed-out visitor", async () => {
    const send = vi.fn().mockResolvedValueOnce(answer(201, OPEN));
    expect(await openDispute("BNH-1812-0001", { reason: "MISSING_BOOK", text: "Il manque un livre.", itemIds: [LINE_B] }, send)).toEqual({ ok: true, view: OPEN });
    expect(send).toHaveBeenCalledWith("/api/v1/orders/BNH-1812-0001/dispute", expect.objectContaining({ method: "POST", body: JSON.stringify({ reason: "MISSING_BOOK", text: "Il manque un livre.", itemIds: [LINE_B] }) }));

    const guard = vi.fn().mockResolvedValue(answer(400, { error: { code: "VALIDATION_FAILED", message: "…", details: [{ field: "text", rules: ["TEXT_CONTAINS_PHONE"] }] } }));
    expect(await openDispute("BNH-1812-0001", { reason: "MISSING_BOOK", text: "Appelez le 677 12 34 56" }, guard)).toEqual({ ok: false, contact: "contact:phone" });

    const closed = vi.fn().mockResolvedValue(answer(409, { error: { code: "DISPUTE_WINDOW_CLOSED", message: "…" } }));
    expect(await refundDispute("BNH-1812-0001", [LINE_A], closed)).toEqual({ ok: false, code: "DISPUTE_WINDOW_CLOSED" });
    expect(closed).toHaveBeenCalledWith("/api/v1/seller/orders/BNH-1812-0001/dispute/refund", expect.objectContaining({ body: JSON.stringify({ itemIds: [LINE_A] }) }));
  });

  it("the reader's form: the reasons of the closed list, the books, the photo asked only when the reason needs it", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(201, OPEN));
    renderWithIntl(<ReaderDispute view={VIEW} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Un souci avec cette commande ?");
    const reasons = screen.getByRole("radiogroup", { name: "Ce qui ne va pas" });
    expect(within(reasons).getAllByRole("radio")).toHaveLength(5);
    expect(screen.queryByText(/changement d’avis ne donne pas lieu/)).not.toBeNull();

    fireEvent.click(within(reasons).getByRole("radio", { name: "Il est abîmé ou il manque des pages" }));
    expect(screen.getByText("Vos photos")).toBeInTheDocument();
    fireEvent.click(within(reasons).getByRole("radio", { name: "Il manque un livre" }));
    expect(screen.queryByText("Vos photos")).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: /Mission terminée/ }));
    fireEvent.change(screen.getByLabelText("Ce que vous avez constaté"), { target: { value: "Mission terminée n’était pas dans le colis." } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({ reason: "MISSING_BOOK", text: "Mission terminée n’était pas dans le colis.", itemIds: [LINE_B] });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre signalement"));
  });

  it("a reason that needs a photo is not sent without one; a short text is said under the field", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    renderWithIntl(<ReaderDispute view={VIEW} />);
    fireEvent.click(screen.getByRole("radio", { name: "Ce n’est pas le bon livre ou la bonne édition" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Ville cruelle/ }));
    fireEvent.change(screen.getByLabelText("Ce que vous avez constaté"), { target: { value: "court" } });
    fireEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    expect(await screen.findByText("Ajoutez au moins une photo : elle aide la boutique à comprendre.")).toBeInTheDocument();
    expect(screen.getByText("Écrivez entre 10 et 1000 caractères.")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a settled dispute stays shown with its thread; another one opens from it while the window lasts", async () => {
    const settled: DisputeView = { ...OPEN, openable: ["MISSING_BOOK"], dispute: { ...OPEN.dispute!, status: "RESOLVED", outcome: "NO_REFUND", outcomeBy: "SHOP", resolvedAt: "2026-12-18T09:00:00Z" } };
    renderWithIntl(<ReaderDispute view={settled} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre signalement");
    expect(screen.getByText("Réglé, sans remboursement.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marquer comme résolu" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Signaler un autre souci" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Un souci avec cette commande ?");
  });

  it("a refunded dispute offers no other souci: the API closes the order to new ones (review 09-04 P2)", () => {
    const refunded: DisputeView = { ...OPEN, openable: [], dispute: { ...OPEN.dispute!, status: "RESOLVED", outcome: "REFUND_ALL", outcomeBy: "SHOP", resolvedAt: "2026-12-18T09:00:00Z" } };
    renderWithIntl(<ReaderDispute view={refunded} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre signalement");
    expect(screen.queryByRole("button", { name: "Signaler un autre souci" })).toBeNull();
  });

  it("« Envoyer » stops above the phone's tab bar when scrolled to (review 09-04 P3)", () => {
    renderWithIntl(<ReaderDispute view={{ ...OPEN, dispute: null, openable: ["MISSING_BOOK"] }} />);
    expect(screen.getByRole("button", { name: "Envoyer" }).parentElement?.className).toContain("scroll-mb-");
  });

  it("the shop sees the banner, the reader's photo beside its copy's, and refunds the ticked book", async () => {
    const resolved: DisputeView = { ...OPEN, dispute: { ...OPEN.dispute!, status: "RESOLVED", outcome: "REFUND_ITEMS", refundItemIds: [LINE_A], outcomeBy: "SHOP", resolvedAt: "2026-12-18T09:00:00Z" } };
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(answer(200, resolved));
    renderWithIntl(<ShopDispute view={OPEN} />);
    const section = screen.getByRole("region", { name: "Il est abîmé ou il manque des pages" });
    expect(section).toHaveTextContent("Litige");
    expect(within(section).getByText("Photos du lecteur")).toBeInTheDocument();
    expect(within(section).getAllByRole("img", { name: /Photos du lecteur 1/ })).toHaveLength(1);
    // The 24 h are not over: no « Demander l'aide de Binah Shelf » yet.
    expect(within(section).queryByRole("button", { name: "Demander l’aide de Binah Shelf" })).toBeNull();

    fireEvent.click(within(section).getByRole("button", { name: "Rembourser" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("radio", { name: "Les livres cochés" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Rembourser" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(fetch.mock.calls[0]![0]).toBe("/api/v1/seller/orders/BNH-1812-0001/dispute/refund");
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toEqual({ itemIds: [LINE_A] });
    await waitFor(() => expect(screen.getByText("Réglé : la boutique rembourse les livres concernés.")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Rembourser" })).toBeNull();
  });

  it("once escalated, the shop no longer refunds nor marks resolved: Binah Shelf decides; it still answers (review 09-04 round 2)", () => {
    const escalated: DisputeView = { ...OPEN, dispute: { ...OPEN.dispute!, status: "ESCALATED", escalatedBy: "SYSTEM", escalatedAt: "2026-12-18T08:00:01Z" } };
    renderWithIntl(<ShopDispute view={escalated} />);
    const section = screen.getByRole("region", { name: "Il est abîmé ou il manque des pages" });
    expect(within(section).queryByRole("button", { name: "Rembourser" })).toBeNull();
    expect(within(section).queryByRole("button", { name: "Marquer comme résolu" })).toBeNull();
    expect(within(section).getByRole("button", { name: "Je ne suis pas d’accord" })).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Répondre" })).toBeInTheDocument();
  });

  it("decided by Binah Shelf (story 09-05): both parties read the outcome, the reason and where the refund stands (story 08-07); never whom it went against; no action left", () => {
    const decided: DisputeView = {
      ...OPEN,
      dispute: {
        ...OPEN.dispute!,
        status: "DECIDED",
        outcome: "REFUND_ITEMS",
        outcomeBy: "OWNER",
        refundItemIds: [LINE_A],
        escalatedBy: "READER",
        escalatedAt: "2026-12-19T09:00:00Z",
        resolvedAt: "2026-12-20T09:00:00Z",
        decidedAt: "2026-12-20T09:00:00Z",
        decisionReason: "Les photos montrent les pages collées.",
        entries: [
          ...OPEN.dispute!.entries,
          { id: "e2", side: "OWNER", kind: "DECIDED", text: null, disagreeReason: null, itemIds: [LINE_A], photos: [], createdAt: "2026-12-20T09:00:00Z", mine: false, authorDeleted: false },
        ],
      },
    };
    for (const view of [<ReaderDispute key="reader" view={decided} />, <ShopDispute key="shop" view={decided} />]) {
      const { unmount } = renderWithIntl(view);
      const thread = screen.getByRole("list", { name: "Échanges" });
      expect(thread.textContent).toContain("A tranché : remboursement de Ville cruelle");
      expect(thread.textContent).toContain("Les photos montrent les pages collées.");
      expect(thread.textContent).toContain("Le remboursement part dans les minutes qui viennent.");
      expect(document.body.textContent).toContain("L’équipe Binah Shelf a tranché.");
      expect(document.body.textContent).not.toMatch(/En faveur|Sans suite/);
      expect(screen.queryByRole("button", { name: "Rembourser" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Répondre" })).toBeNull();
      unmount();
    }
  });
});

describe("disputes: each book's language (story 15-15)", () => {
  const LANGUAGES = ["en", "fr"];
  const items = VIEW.items.map((one, i) => ({ ...one, title: "Deep Work", language: LANGUAGES[i]! }));
  const said = () => Array.from(document.querySelectorAll("[data-slot=copy-language]")).map((el) => el.textContent);
  const agreed = { id: "e2", side: "SHOP" as const, kind: "REFUND_AGREED" as const, text: null, disagreeReason: null, itemIds: [LINE_A, LINE_B], photos: [], createdAt: "2026-12-18T09:00:00Z", mine: false, authorDeleted: false };
  const refunded = (view: DisputeView): DisputeView => ({ ...view, dispute: { ...view.dispute!, status: "RESOLVED", outcome: "REFUND_ITEMS", refundItemIds: [LINE_A, LINE_B], outcomeBy: "SHOP", resolvedAt: "2026-12-18T09:00:00Z", entries: [...view.dispute!.entries, agreed] } });

  it("the reader's form and the shop's page say each book's language (criteria 5, 7)", () => {
    const form = renderWithIntl(<ReaderDispute view={{ ...VIEW, items }} />);
    fireEvent.click(screen.getByRole("radio", { name: "Il est abîmé ou il manque des pages" }));
    expect(said()).toEqual(["Langue : Anglais", "Langue : Français"]);
    form.unmount();
    renderWithIntl(<ShopDispute view={{ ...OPEN, items, dispute: { ...OPEN.dispute!, itemIds: [LINE_A, LINE_B] } }} />);
    expect(said()).toEqual(["Langue : Anglais", "Langue : Français"]);
  });

  it("a one-book order: the reader's page names the book and its language, in the form and once opened (criteria 5, 7)", () => {
    const one = [items[0]!];
    const form = renderWithIntl(<ReaderDispute view={{ ...VIEW, items: one }} />);
    expect(document.querySelector("[data-slot=dispute-books]")?.textContent).toBe("Deep WorkLangue : Anglais");
    form.unmount();
    renderWithIntl(<ReaderDispute view={{ ...OPEN, items: one }} />);
    expect(document.querySelector("[data-slot=dispute-books]")?.textContent).toBe("Deep WorkLangue : Anglais");
  });

  it("an open dispute names only the books it is about", () => {
    renderWithIntl(<ReaderDispute view={{ ...OPEN, items }} />);
    expect(said()).toEqual(["Langue : Anglais"]);
  });

  it("the refunded titles name a language that is not the page's (criterion 8)", () => {
    renderWithIntl(<ReaderDispute view={refunded({ ...OPEN, items })} />);
    expect(document.body.textContent).toContain("Rembourse : Deep Work (anglais), Deep Work");
    expect(document.body.textContent).not.toContain("Deep Work (français)");
  });

  it("no language kept: nothing said, no empty label (criterion 6)", () => {
    renderWithIntl(<ShopDispute view={{ ...OPEN, items: items.map((one) => ({ ...one, language: null })) }} />);
    expect(said()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/Langue|non précisée|\(anglais\)/);
  });
});
