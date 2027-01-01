import type { NextPayoutView } from "@binah/openapi-client";
import { render, screen, within } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextPayout } from "@/components/seller/money/next-payout";
import enMessages from "../messages/en.json";
import messages from "../messages/fr.json";
import { renderWithIntl } from "./intl";

type Mine = Awaited<ReturnType<typeof import("@/lib/seller-money-server").getMyNextPayout>>;
let mine: Mine = { kind: "failed" };

vi.mock("next-intl/server", () => ({
  getLocale: async () => "fr",
  getTranslations: async (namespace: string) => createTranslator({ locale: "fr", messages, namespace: namespace as "sellerMoney" }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/seller/money", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: ({ next }: { next: string }) => <p>refresh {next}</p> }));
vi.mock("@/lib/api", () => ({ visitorApi: async () => ({}) }));
vi.mock("@/lib/seller-money-server", () => ({ getMyNextPayout: async () => mine }));
// The terms are accepted (terms-private-pages.test.tsx covers the pages that wait for it).
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const { default: SellerMoneyPage } = await import("@/app/[locale]/(seller)/seller/money/page");

const NUMBER = "+237 6•• •• •• 08";
/** 09:00 in Douala on 3 January. */
const NOW = new Date("2027-01-03T08:00:00.000Z");
const view = (more: Partial<NextPayoutView>): NextPayoutView => ({ availableXaf: 14_000, state: "PLANNED", amountXaf: null, sentXaf: 0, at: null, numberMasked: NUMBER, last: null, ...more });
const section = () => document.querySelector<HTMLElement>('[data-slot="next-payout"]')!;
/** The section's text, its no-break spaces read as spaces. */
const said = () => section().textContent!.replace(/\s+/g, " ");

const show = (payout: NextPayoutView, locale: "fr" | "en", now = NOW) =>
  locale === "fr"
    ? renderWithIntl(<NextPayout payout={payout} now={now} />)
    : render(
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <NextPayout payout={payout} now={now} />
        </NextIntlClientProvider>,
      );

const STATES: [string, Partial<NextPayoutView>, string, string][] = [
  ["PLANNED today", { state: "PLANNED", amountXaf: 14_000, at: "2027-01-03T09:00:00.000Z" }, "14 000 FAujourd’hui à 10 h, sur le +237 6•• •• •• 08.", "14,000 FCFAToday at 10:00, to +237 6•• •• •• 08."],
  ["PLANNED tomorrow", { state: "PLANNED", amountXaf: 14_000, at: "2027-01-04T09:00:00.000Z" }, "Demain à 10 h, sur le +237 6•• •• •• 08.", "Tomorrow at 10:00, to +237 6•• •• •• 08."],
  ["PLANNED above 500 000 F", { availableXaf: 700_000, state: "PLANNED", amountXaf: 500_000, at: "2027-01-04T09:00:00.000Z" }, "Le reste part les jours suivants : 500 000 F au plus par jour.", "The rest leaves on the following days: 500,000 FCFA a day at most."],
  ["SENDING", { availableXaf: 0, state: "SENDING", amountXaf: 14_000 }, "14 000 F en cours d’envoi vers le +237 6•• •• •• 08.", "14,000 FCFA on its way to +237 6•• •• •• 08."],
  ["WAITING", { availableXaf: 0, state: "WAITING", amountXaf: 14_000 }, "Votre versement de 14 000 F vers le +237 6•• •• •• 08 attend : les versements sont en pause. Votre argent reste à vous.", "Your payout of 14,000 FCFA to +237 6•• •• •• 08 is waiting: payouts are paused. Your money stays yours."],
  ["CHECKING", { availableXaf: 0, state: "CHECKING", amountXaf: 14_000 }, "Votre versement de 14 000 F est en cours de vérification. Votre argent est suivi, rien n’est perdu.", "Your payout of 14,000 FCFA is being checked. Your money is tracked, nothing is lost."],
  ["BELOW_MIN", { availableXaf: 300, state: "BELOW_MIN" }, "300 F disponibles. Un versement part à partir de 500 F.", "300 FCFA available. A payout leaves from 500 FCFA."],
  ["OWING", { availableXaf: -3_000, state: "OWING" }, "À rembourser : 3 000 F, déduits de vos prochaines ventes.", "To pay back: 3,000 FCFA, taken from your next sales."],
  ["NO_NUMBER", { state: "NO_NUMBER", numberMasked: null }, "14 000 F disponibles. Ajoutez votre numéro de versement pour les recevoir.", "14,000 FCFA available. Add your payout number to receive it."],
  ["NUMBER_LATER", { state: "NUMBER_LATER", at: "2027-01-06T10:05:00.000Z" }, "14 000 F disponibles. Votre numéro pourra être payé à partir du 6 janv. 2027 à 11 h 05.", "14,000 FCFA available. Your number can be paid from 6 Jan 2027 at 11:05."],
  ["NUMBER_REFUSED", { state: "NUMBER_REFUSED" }, "14 000 F disponibles. L’opérateur a refusé le +237 6•• •• •• 08 : vérifiez-le ou changez-le.", "14,000 FCFA available. The operator refused +237 6•• •• •• 08: check it or change it."],
  ["NUMBER_PENDING", { state: "NUMBER_PENDING" }, "14 000 F disponibles. Votre numéro +237 6•• •• •• 08 attend encore sa confirmation.", "14,000 FCFA available. Your number +237 6•• •• •• 08 is still waiting to be confirmed."],
  ["SUSPENDED", { state: "SUSPENDED", numberMasked: null }, "14 000 F gardés. Les versements reprennent quand votre boutique est réactivée.", "14,000 FCFA kept. Payouts start again when your shop is reinstated."],
  ["PAUSED", { state: "PAUSED" }, "14 000 F disponibles. Les versements sont en pause ; votre argent reste à vous.", "14,000 FCFA available. Payouts are paused; your money stays yours."],
];

describe("« Prochain versement » (story 08-06)", () => {
  describe.each(STATES)("%s", (_name, more, fr, en) => {
    it("in French", () => {
      show(view(more), "fr");
      expect(screen.getByRole("heading", { level: 2, name: "Prochain versement" })).toBeInTheDocument();
      expect(said()).toContain(fr);
    });
    it("in English", () => {
      show(view(more), "en");
      expect(screen.getByRole("heading", { level: 2, name: "Next payout" })).toBeInTheDocument();
      expect(said()).toContain(en);
    });
  });

  it.each(["SENDING", "WAITING", "CHECKING"] as const)("%s with a part already sent says how much", (state) => {
    show(view({ availableXaf: 0, state, amountXaf: 14_000, sentXaf: 9_999 }), "fr");
    expect(said()).toContain("Dont 9 999 F déjà envoyés.");
  });

  it("with a part already sent, in English", () => {
    show(view({ availableXaf: 0, state: "CHECKING", amountXaf: 14_000, sentXaf: 9_999 }), "en");
    expect(said()).toContain("9,999 FCFA of it already sent.");
  });

  it("says nothing about a part when none was sent", () => {
    show(view({ availableXaf: 0, state: "CHECKING", amountXaf: 14_000 }), "fr");
    expect(said()).not.toContain("déjà envoyés");
  });

  it("says nothing about « the rest » when the whole balance leaves", () => {
    show(view({ amountXaf: 14_000, at: "2027-01-04T09:00:00.000Z" }), "fr");
    expect(said()).not.toContain("Le reste part");
  });

  it("a planned amount is never a promise of the whole: a busy day may send a part, or nothing", () => {
    const planned = view({ amountXaf: 14_000, at: "2027-01-04T09:00:00.000Z" });
    const french = show(planned, "fr");
    expect(said()).toContain("Les jours chargés, tout ou partie peut attendre les jours suivants.");
    french.unmount();
    const english = show(planned, "en");
    expect(said()).toContain("On busy days, all or part of it may wait for the following days.");
    english.unmount();
    show(view({ state: "PAUSED" }), "fr");
    expect(said()).not.toContain("Les jours chargés");
  });

  it("past 10:00 with today’s passes still running, it says today or tomorrow, never tomorrow alone", () => {
    const payout = view({ amountXaf: 14_000, at: "2027-01-03T09:00:00.000Z" });
    /** 10:20 in Douala. */
    const later = new Date("2027-01-03T09:20:00.000Z");
    const french = show(payout, "fr", later);
    expect(said()).toContain("Aujourd’hui avant 12 h, sinon demain à 10 h, sur le +237 6•• •• •• 08.");
    french.unmount();
    show(payout, "en", later);
    expect(said()).toContain("Today before 12:00, or else tomorrow at 10:00, to +237 6•• •• •• 08.");
  });

  it("a debt is never read as money kept: the sign is dropped by « owing » only", () => {
    show(view({ availableXaf: -3_000, state: "SUSPENDED", numberMasked: null }), "fr");
    expect(said()).not.toMatch(/(?<![-−])3 000 F gardés/);
  });

  it.each([
    ["NO_NUMBER", "Ajouter un numéro"],
    ["NUMBER_REFUSED", "Voir mon numéro"],
    ["NUMBER_PENDING", "Voir mon numéro"],
  ] as const)("%s leads to the payout number", (state, name) => {
    show(view({ state }), "fr");
    expect(within(section()).getByRole("link", { name }).getAttribute("href")).toMatch(/\/seller\/settings\?tab=payout$/);
  });

  it("no other state has a link", () => {
    show(view({ state: "PAUSED" }), "fr");
    expect(within(section()).queryByRole("link")).not.toBeInTheDocument();
  });

  it.each([
    [{ amountXaf: 14_000, paidXaf: 14_000, status: "PAID" as const }, "Dernier versement : 14 000 F, le 2 janv. 2027.", "Last payout: 14,000 FCFA, on 2 Jan 2027."],
    [{ amountXaf: 14_000, paidXaf: 0, status: "FAILED" as const }, "Le versement du 2 janv. 2027 n’est pas passé. 14 000 F sont de nouveau disponibles.", "The payout of 2 Jan 2027 did not go through. 14,000 FCFA is available again."],
    [{ amountXaf: 14_000, paidXaf: 9_999, status: "FAILED" as const }, "9 999 F envoyés le 2 janv. 2027. Les 4 001 F restants sont de nouveau disponibles.", "9,999 FCFA sent on 2 Jan 2027. The remaining 4,001 FCFA is available again."],
  ])("the last payout: %o", (last, fr, en) => {
    const payout = view({ state: "BELOW_MIN", availableXaf: 0, last: { ...last, at: "2027-01-02T09:00:05.000Z" } });
    const french = show(payout, "fr");
    expect(said()).toContain(fr);
    french.unmount();
    show(payout, "en");
    expect(said()).toContain(en);
  });
});

describe("/seller/money, the page", () => {
  beforeEach(() => {
    mine = { kind: "failed" };
  });
  const open = async () => renderWithIntl((await SellerMoneyPage()) as ReactNode);

  it("the payout under the page's title", async () => {
    mine = { kind: "payout", payout: view({ state: "PAUSED" }) };
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "Votre argent" })).toBeInTheDocument();
    expect(said()).toContain("Les versements sont en pause");
  });

  it("what cannot be read is said, never an empty figure", async () => {
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Impossible de lire votre prochain versement. Réessayez.");
    expect(section()).toBeNull();
  });

  it.each([
    ["forbidden", "Cette page est réservée aux libraires."],
    ["notApproved", "Votre boutique n’est pas encore validée"],
  ] as const)("%s: an honest state", async (kind, title) => {
    mine = { kind };
    await open();
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeInTheDocument();
  });

  it("signed out: the session is read again", async () => {
    mine = { kind: "signedOut" };
    await open();
    expect(screen.getByText("refresh /seller/money")).toBeInTheDocument();
  });
});

describe("the route's answers (lib/seller-money-server)", () => {
  const real = async () => (await vi.importActual<typeof import("@/lib/seller-money-server")>("@/lib/seller-money-server")).getMyNextPayout;
  const client = (status: number, body: object = {}) => ({ GET: async () => (status === 200 ? { data: body, response: new Response(null, { status }) } : { error: body, response: new Response(null, { status }) }) }) as never;

  it.each([
    [200, view({}), "payout"],
    [401, {}, "signedOut"],
    [403, { error: { code: "SHOP_NOT_APPROVED" } }, "notApproved"],
    [403, { error: { code: "FORBIDDEN" } }, "forbidden"],
    [500, {}, "failed"],
  ])("%i %o is « %s »", async (status, body, kind) => {
    expect((await (await real())(client(status, body))).kind).toBe(kind);
  });

  it("the network down is « failed »", async () => {
    const broken = { GET: async () => Promise.reject(new Error("fetch failed")) } as never;
    expect((await (await real())(broken)).kind).toBe("failed");
  });
});
