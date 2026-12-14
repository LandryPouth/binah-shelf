import { setViewport } from "@binah/ui/test/viewport";
import { render, screen } from "@testing-library/react";
import { createFormatter, createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

/** Story 10-03: « Ma boutique » of a suspended shop says since when, why (as typed), and how to reach the team. */
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/seller", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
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
const client = {
  GET: async (path: string) => {
    const answer = answers[path] ?? { status: 404 };
    return { data: answer.data, error: answer.error, response: new Response(null, { status: answer.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: SellerPage } = await import("@/app/[locale]/(seller)/seller/page");
const { default: MyBooksPage } = await import("@/app/[locale]/(seller)/seller/books/page");
const { default: SellerOrdersPage } = await import("@/app/[locale]/(seller)/seller/orders/page");
const { default: NewBookPage } = await import("@/app/[locale]/(seller)/seller/books/new/page");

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
const ROW = {
  ref: "BNH-2412-0001",
  status: "PAID",
  itemCount: 1,
  titles: ["Ville cruelle"],
  buyer: "Aïcha N.",
  district: "Bastos",
  totalXaf: 2500,
  mode: "CUSTOMER_PICKUP",
  handoverLabel: "Samedi · 9 h – 12 h",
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
    answers["/v1/seller/orders"] = { status: 200, data: { toAccept: [ROW], toPrepare: [], counts: { toAccept: 1, toPrepare: 0 }, acceptHours: 4 } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    renderWithIntl(await SellerOrdersPage());
    expect(screen.getByRole("region", { name: messages.storefront.suspended.label })).toBeInTheDocument();
    expect(screen.getByText("Ville cruelle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: messages.sellerParcels.accept })).toBeNull();
  });

  it("« Ajouter un livre »: the suspension, never an offer to apply for a shop", async () => {
    answers["/v1/seller/listings/shop"] = { status: 403, error: { error: { code: "SHOP_NOT_APPROVED" } } };
    answers["/v1/seller/store/suspension"] = { status: 200, data: SUSPENSION };
    renderWithIntl(await NewBookPage());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Votre boutique est suspendue depuis le 24 déc.");
    expect(screen.queryByRole("link", { name: messages.listingForm.notApproved.action })).toBeNull();
  });

  it("an API failure on the suspension is an error, never « no shop yet » (review P3)", async () => {
    answers["/v1/seller/store/suspension"] = { status: 500 };
    await expect(SellerPage()).rejects.toThrow(/suspension failed with status 500/);
  });
});
