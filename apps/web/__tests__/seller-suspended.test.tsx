import { setViewport } from "@binah/ui/test/viewport";
import { render, screen } from "@testing-library/react";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";
import { timelineOf } from "./order-timeline-fixture";

/** Story 10-03: « Ma boutique » of a suspended shop says since when, why (as typed), and how to reach the team. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/seller", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
// An async server component: reliability.test.tsx reads it, here only that the page holds it (story 18-01).
vi.mock("@/components/reputation/reliability-entry", () => ({ ReliabilityLine: () => <p data-slot="reliability-line" /> }));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
const pageLocale = vi.hoisted(() => ({ value: "fr" as "fr" | "en" }));
vi.mock("next-intl/server", () => ({
  getFormatter: async () => createFormatter({ locale: pageLocale.value, timeZone: "Africa/Douala" }),
  getLocale: async () => pageLocale.value,
  getTranslations: async (namespace: string) =>
    pageLocale.value === "en"
      ? createTranslator({ locale: "en", messages: enMessages, namespace: namespace as "storefront" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "storefront" }),
}));
vi.mock("@/lib/session", () => ({ getSessionUser: async () => ({ name: "Brice Mballa" }) }));

const REASON = "Vend des copies piratées — vu le 23 déc.";
const answers: Record<string, { status: number; data?: unknown; error?: unknown }> = {};
const answerOf = async (path: string) => {
  const answer = answers[path] ?? { status: 404 };
  return { data: answer.data, error: answer.error, response: new Response(null, { status: answer.status }) };
};
// « Ajouter un livre » opens a draft (story 15-06): `POST /v1/seller/drafts`, answered from `answers` too.
const client = { GET: answerOf, POST: answerOf };
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: SellerPage } = await import("@/app/[locale]/(seller)/seller/page");
const { default: SellerSettingsPage } = await import("@/app/[locale]/(seller)/seller/settings/page");
const { default: MyBooksPage } = await import("@/app/[locale]/(seller)/seller/books/page");
const { default: SellerOrdersPage } = await import("@/app/[locale]/(seller)/seller/orders/page");
const { default: NewBookPage } = await import("@/app/[locale]/(seller)/seller/books/new/page");
const { default: SellerParcelPage } = await import("@/app/[locale]/(seller)/seller/orders/[ref]/page");
const { DraftUnavailable } = await import("@/components/seller/studio/draft-unavailable");

beforeEach(() => {
  pageLocale.value = "fr";
  for (const key of Object.keys(answers)) delete answers[key];
  answers["/v1/seller/store"] = { status: 404 };
  setViewport(390);
});

describe("« Ma boutique » of a suspended shop (story 10-03)", () => {
  it("shows reason and contact", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    renderWithIntl(await SellerPage());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre boutique est suspendue depuis le 24 déc.");
    expect(screen.getByText(`Raison donnée par Binah Shelf : ${REASON}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Nous contacter" })).toHaveAttribute("href", "/help#contact");
    // No « create a shop » offer: the shop exists, it is suspended.
    expect(screen.queryByRole("link", { name: messages.storefront.none.action })).toBeNull();
  });

  it("on /en: the words in English, the reason as the owner typed it (never translated)", async () => {
    pageLocale.value = "en";
    setViewport(1440);
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Africa/Douala">
        {await SellerPage()}
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Your shop has been suspended since/);
    expect(screen.getByText(`Reason given by Binah Shelf: ${REASON}`)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/help#contact");
  });

  it("story 18-01: keeps the way to the shop's reliability", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    const { container } = renderWithIntl(await SellerPage());
    expect(container.querySelector('[data-slot="reliability-line"]')).not.toBeNull();
  });

  it("no shop and not suspended: the usual « no shop yet »", async () => {
    renderWithIntl(await SellerPage());
    expect(screen.getByRole("link", { name: messages.storefront.none.action })).toBeInTheDocument();
    expect(screen.queryByText(/suspendue/)).toBeNull();
  });
});

const SUSPENSION = { since: "2026-12-24T09:30:00.000Z", reason: REASON };
const COPY = {
  id: "00000000-0000-4000-8000-000000000001",
  status: "PUBLISHED",
  state: "ONLINE",
  condition: "GOOD",
  priceXaf: 2500,
  quantity: 2,
  reservedQuantity: 0,
  lowStockThreshold: 0,
  stockState: "IN_STOCK",
  description: null,
  sellerRef: null,
  publishedAt: "2026-12-02T10:00:00.000Z",
  createdAt: "2026-12-02T10:00:00.000Z",
  deletable: false,
  book: { slug: "ville-cruelle", title: "Ville cruelle", author: "Mongo Beti", language: "fr", rayon: "ROMANS" },
  edition: { id: "11111111-1111-4111-8111-000000000001", publisher: "Clé", format: "POCHE", publishedYear: 1971, isbn: null, pages: 180 },
  useEditionCover: false,
  photos: [],
};
const PARCEL = {
  ref: "BNH-2412-0002",
  status: "ACCEPTED",
  mode: "CUSTOMER_PICKUP",
  shopName: "L’Escale",
  itemCount: 1,
  handoverLabel: "Samedi · 9 h – 12 h",
  delay: null,
  pickupWindow: null,
  pickupAddress: "Rue 1.839",
  paidAt: "2026-12-23T15:02:00.000Z",
  acceptBy: "2026-12-23T19:02:00.000Z",
  acceptedAt: "2026-12-23T15:40:00.000Z",
  readyAt: null,
  items: [{ id: "0b6f3c1e-0000-4000-8000-000000000009", title: "Ville cruelle", author: "Mongo Beti", editionLabel: null, condition: "GOOD", quantity: 1, unitPriceXaf: 2500, photoUrl: null, shelfRef: null, pickedAt: null }],
  buyer: { name: "Aïcha Ndongo", district: "Bastos", addressLine: null, landmark: null, phone: "+237690123434", nthOrder: 1 },
  money: { booksXaf: 2500, deliveryFeeXaf: 0, shopFeeXaf: 0, payoutXaf: 2500 },
  timeline: timelineOf({ status: "ACCEPTED", paidAt: "2026-12-23T15:02:00.000Z", acceptedAt: "2026-12-23T15:40:00.000Z" }),
};
const ROW = {
  ref: "BNH-2412-0001",
  status: "PAID",
  itemCount: 1,
  titles: ["Ville cruelle"],
  buyer: "Aïcha N.",
  district: "Bastos",
  payoutXaf: 2500,
  mode: "CUSTOMER_PICKUP",
  handoverLabel: "Samedi · 9 h – 12 h",
  delay: null,
  pickupWindow: null,
  acceptBy: "2026-12-24T12:00:00.000Z",
  acceptedAt: null,
};

describe("« Mes livres » and « Vos colis » of a suspended shop: readable, no write control (story 10-03, review P2)", () => {
  it("« Mes livres »: the band says why, the copies are listed, no « Ajouter un livre », no stock − / +", async () => {
    answers["/v1/seller/listings"] = { status: 200, data: { items: [COPY] } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    renderWithIntl(await MyBooksPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toHaveTextContent("Boutique suspendue depuis le 24 déc. : lecture seule");
    expect(screen.getByText(`Raison donnée par Binah Shelf : ${REASON}`)).toBeInTheDocument();
    expect(screen.getByText("Ville cruelle")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: messages.myBooks.add })).toBeNull();
    expect(screen.queryByRole("button", { name: /Retirer un exemplaire|Ajouter un exemplaire/ })).toBeNull();
    expect(document.querySelector('[data-slot="stock-panel"]')).toBeNull();
  });

  it("« Mes livres » with no copy: the band, never the way to a new application", async () => {
    answers["/v1/seller/listings"] = { status: 200, data: { items: [] } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    renderWithIntl(await MyBooksPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: messages.listingForm.notApproved.action })).toBeNull();
    expect(screen.queryByRole("link", { name: messages.myBooks.empty.action })).toBeNull();
  });

  it("« Vos colis »: the paid order is listed, without « Accepter »", async () => {
    answers["/v1/seller/orders"] = { status: 200, data: { toAccept: [ROW], toPrepare: [], toHandOver: [], handedOver: [], counts: { toAccept: 1, toPrepare: 0, toHandOver: 0, handedOver: 0 }, acceptHours: 4 } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.getByText("Ville cruelle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.sellerParcels.accept })).toBeNull();
  });

  it("« Préparer un colis »: the parcel reads under the band, with no « Accepter », no tick and no « Colis prêt » (review 2)", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    answers["/v1/seller/orders/{ref}"] = { status: 200, data: PARCEL };
    renderWithIntl(await SellerParcelPage({ params: Promise.resolve({ ref: PARCEL.ref }) }));
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.getAllByText("Ville cruelle").length).toBeGreaterThan(0);
    expect(screen.getByRole("checkbox", { name: "Ville cruelle, en main" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: messages.sellerParcel.ready.pickup })).toBeNull();
  });

  it("« Préparer un colis » of a ready parcel: readable, no code entry (story 09-01 with 10-03)", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    answers["/v1/seller/orders/{ref}"] = { status: 200, data: { ...PARCEL, status: "READY_FOR_HANDOVER", readyAt: "2026-12-10T10:00:00.000Z", timeline: timelineOf({ ...PARCEL, status: "READY_FOR_HANDOVER", readyAt: "2026-12-10T10:00:00.000Z" }), items: PARCEL.items.map((item) => ({ ...item, pickedAt: "2026-12-10T09:00:00.000Z" })) } };
    renderWithIntl(await SellerParcelPage({ params: Promise.resolve({ ref: PARCEL.ref }) }));
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.sellerParcel.handover.open })).toBeNull();
  });

  it("« Préparer un colis » of a paid order: readable, no « Accepter » (review 2)", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    answers["/v1/seller/orders/{ref}"] = { status: 200, data: { ...PARCEL, status: "PAID", acceptedAt: null, timeline: timelineOf({ ...PARCEL, status: "PAID", acceptedAt: null }) } };
    renderWithIntl(await SellerParcelPage({ params: Promise.resolve({ ref: PARCEL.ref }) }));
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.sellerParcels.accept })).toBeNull();
  });

  it("« Ajouter un livre »: the suspension, never an offer to apply for a shop", async () => {
    // The studio's entry (story 15-06): the draft is refused like any write of a suspended shop.
    answers["/v1/seller/drafts"] = { status: 403, error: { error: { code: "SHOP_NOT_APPROVED" } } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    const page = await NewBookPage({ params: Promise.resolve({ locale: "fr" }), searchParams: Promise.resolve({}) });
    expect(page.type).toBe(DraftUnavailable);
    renderWithIntl(await DraftUnavailable(page.props));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre boutique est suspendue depuis le 24 déc.");
    expect(screen.queryByRole("link", { name: messages.listingForm.notApproved.action })).toBeNull();
  });

  it("an API failure on the suspension is an error, never « no shop yet » (review P3)", async () => {
    answers["/v1/seller/store/suspension"] = { status: 500 };
    await expect(SellerPage()).rejects.toThrow(/suspension failed with status 500/);
  });
});

describe("the payout number on the seller's pages (story 08-05)", () => {
  const NOTICE = { change: true, phoneMasked: "+237 6•• •• •• 08", confirmedAt: "2026-12-30T09:00:00.000Z", activeFrom: "2027-01-02T09:00:00.000Z" };
  const PAYOUT = {
    active: { id: "n-0", operator: "MTN", phoneMasked: "+237 6•• •• •• 21", holderName: "BRICE MBALLA", checkedAt: null, activeFrom: "2026-12-01T09:00:00.000Z" },
    pending: { id: "n-1", step: "SCHEDULED", operator: "MTN", phoneMasked: "+237 6•• •• •• 08", holderName: null, activeFrom: NOTICE.activeFrom },
    refused: null,
    blockedNumbers: [],
    notice: NOTICE,
    canEdit: false,
    holderCheckOpen: true,
  };

  it("a number approved lately is said on the home of a suspended shop, with the way to « Versements »", async () => {
    answers["/v1/seller/store/suspension"] = { status: 200, data: { since: "2026-12-24T09:30:00.000Z", reason: REASON } };
    answers["/v1/seller/payout-number"] = { status: 200, data: PAYOUT };
    renderWithIntl(await SellerPage());
    const said = screen.getByText(/^Le numéro de versement \+237 6•• •• •• 08 a été confirmé le 30 déc\. 2026/);
    // Nothing is paid to a shop not approved: no date of payment is promised (08-05, review 4).
    expect(said.textContent).toContain("Rien n’est versé tant que votre boutique n’est pas approuvée.");
    expect(said.textContent).not.toContain("payé à partir");
    expect(screen.getByRole("link", { name: "Voir mes versements" })).toHaveAttribute("href", "/seller/settings?tab=payout");
  });

  it("« Réglages » of a suspended shop with a change waiting: the change and « Annuler », nothing else to write", async () => {
    answers["/v1/seller/delivery"] = { status: 403, error: { error: { code: "SHOP_NOT_APPROVED" } } };
    answers["/v1/seller/payout-number"] = { status: 200, data: PAYOUT };
    answers["/v1/me"] = { status: 200, data: { hasPassword: true, providers: [] } };
    renderWithIntl(await SellerSettingsPage({}));
    expect(screen.getByRole("heading", { level: 1, name: "Réglages" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Annuler le changement" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Changer" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mot de passe actuel")).not.toBeInTheDocument();
  });

  it.each([
    ["the last refusal still standing", { phoneMasked: "+237 6•• •• •• 21", reason: REASON, decidedAt: "2026-12-30T09:00:00.000Z", blocked: true }],
    ["a number typed and dropped since", null],
  ])("« Réglages » of a shop whose number was blocked, then suspended, %s: the reason is read (08-05, review 3)", async (_case, refused) => {
    const block = { phoneMasked: "+237 6•• •• •• 21", reason: REASON, decidedAt: "2026-12-30T09:00:00.000Z" };
    answers["/v1/seller/delivery"] = { status: 403, error: { error: { code: "SHOP_NOT_APPROVED" } } };
    answers["/v1/seller/payout-number"] = { status: 200, data: { ...PAYOUT, active: null, pending: null, notice: null, refused, blockedNumbers: [block] } };
    answers["/v1/me"] = { status: 200, data: { hasPassword: true, providers: [] } };
    renderWithIntl(await SellerSettingsPage({}));
    expect(screen.getByRole("heading", { level: 2, name: messages.sellerSettings.payout.title })).toBeInTheDocument();
    expect(screen.getByText(/^Binah Shelf a bloqué le numéro/).textContent).toContain(`Raison\u00a0: ${REASON}`);
    expect(screen.queryByRole("link", { name: messages.sellerSettings.notApproved.action })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Mot de passe actuel")).not.toBeInTheDocument();
  });

  it("« Réglages » of a shop not approved with no number: the way to the application, as before", async () => {
    answers["/v1/seller/delivery"] = { status: 403, error: { error: { code: "SHOP_NOT_APPROVED" } } };
    answers["/v1/seller/payout-number"] = { status: 200, data: { ...PAYOUT, active: null, pending: null, notice: null } };
    answers["/v1/me"] = { status: 200, data: { hasPassword: true, providers: [] } };
    renderWithIntl(await SellerSettingsPage({}));
    expect(screen.queryByRole("button", { name: "Annuler le changement" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.sellerSettings.notApproved.action })).toBeInTheDocument();
  });
});
