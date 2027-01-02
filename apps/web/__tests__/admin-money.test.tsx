import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import english from "../messages/en.json";
import messages from "../messages/fr.json";

/** Story 08-09: « Argent » of the desk says the night's comparison, the totals and each shop's money. */
const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(), usePathname: () => "/admin/money" }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/admin/money",
  Link: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/shell/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/auth/session-refresh", () => ({ SessionRefresh: () => null }));
const page = vi.hoisted(() => ({ locale: "fr" as "fr" | "en" }));
vi.mock("next-intl/server", () => ({
  getLocale: async () => page.locale,
  getTranslations: async (namespace: string) =>
    page.locale === "en"
      ? createTranslator({ locale: "en", messages: english, namespace: namespace as "adminMoney" })
      : createTranslator({ locale: "fr", messages, namespace: namespace as "adminMoney" }),
}));
vi.mock("@/lib/terms-page", () => ({ awaitsTerms: async () => false }));

const run = (over: Record<string, unknown> = {}) => ({
  at: "2027-01-02T01:00:00.000Z",
  verdict: "MATCH",
  failure: null,
  final: false,
  stale: false,
  soldeXaf: 15_690,
  cashXaf: 15_690,
  paidNotBookedXaf: 0,
  inFlightOutXaf: 0,
  inFlightInXaf: 0,
  feeMaxXaf: 471,
  differenceXaf: 0,
  unbooked: 0,
  stray: 0,
  payouts: 0,
  ...over,
});
const totals = { heldXaf: 15_690, setAsideXaf: 0, availableXaf: 0, owedByShopsXaf: 0, inFlightXaf: 0, refundsXaf: 0, revenueXaf: 0, providerFeesXaf: 0, withdrawnXaf: 0, yoursXaf: 0 };
const counts = { sendingsWaiting: 0, operationsToCheck: 0, latePayments: 0 };
const view = (over: Record<string, unknown> = {}) => ({ simulated: false, night: run(), byHand: null, answeredNight: null, silentSince: null, lastComparedAt: "2027-01-02T01:00:00.000Z", totals, counts, ...over });
const shop = (name: string, over: Record<string, number> = {}) => ({ storeId: name, name, heldXaf: 0, availableXaf: 0, owedXaf: 0, inFlightXaf: 0, ...over });

const api = { status: 200, view: view(), shops: { shops: [] as ReturnType<typeof shop>[], nextCursor: null as string | null } };
const client = {
  GET: async (path: string) => {
    const data = path === "/v1/admin/money" ? api.view : path === "/v1/admin/money/shops" ? api.shops : { items: [], total: 0 };
    return { data: api.status === 200 ? data : undefined, response: new Response(null, { status: api.status }) };
  },
};
vi.mock("@/lib/api", () => ({ visitorApi: async () => client, api: client }));

const { default: MoneyPage } = await import("@/app/[locale]/(admin)/admin/money/page");
const { default: DeskPage } = await import("@/app/[locale]/(admin)/admin/page");

const plain = (el: Element | null | undefined) => el?.textContent?.replace(/[\u00a0\u202f]/g, " ") ?? "";
const answer = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function show(Page: () => Promise<ReactNode>, locale: "fr" | "en" = "fr") {
  page.locale = locale;
  const tree = await Page();
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? english : messages} timeZone="Africa/Douala">
      {tree}
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  api.status = 200;
  api.view = view();
  api.shops = { shops: [], nextCursor: null };
  router.refresh.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("« Argent » (story 08-09)", () => {
  it.each([
    ["MATCH", {}, "fr", "Cette nuit, MMGate et notre grand livre disent la même chose : 15 690 F."],
    ["IN_FLIGHT", { differenceXaf: -14_000 }, "fr", "Cette nuit, 14 000 F d’écart, expliqués par des opérations en cours."],
    ["FEES", { differenceXaf: -314 }, "fr", "Cette nuit, MMGate avait 314 F de moins que nous. Ce sont sans doute ses frais, pas encore enregistrés."],
    ["DRIFT", { differenceXaf: -2_000 }, "fr", "Écart à comprendre : MMGate a 2 000 F de moins que notre grand livre."],
    ["DRIFT", { differenceXaf: 2_000 }, "en", "A gap to explain: MMGate has 2,000 FCFA more than our ledger."],
  ] as const)("says a %s night (%o, %s)", async (verdict, over, locale, sentence) => {
    api.view = view({ night: run({ verdict, ...over }) });
    const { container } = await show(MoneyPage, locale);
    expect(plain(container)).toContain(sentence);
  });

  /** A refund of 15 690 F by pieces: 5 000 paid, 4 999 under way, and 300 F of fees taken. */
  const feesBesideASending = { verdict: "FEES", soldeXaf: 5_391, paidNotBookedXaf: 5_000, inFlightOutXaf: 4_999, differenceXaf: -5_299 };

  it.each([
    [
      "fr",
      "Cette nuit, sans compter les envois en cours, MMGate avait 300 F de moins que nous. Ce sont sans doute ses frais, pas encore enregistrés.",
      "Envois alors en cours, comptés à part : 4 999 F. MMGate les avait peut-être déjà payés : ce ne sont pas des frais.",
      "5 299",
    ],
    [
      "en",
      "Last night, leaving aside the sendings under way, MMGate had 300 FCFA less than we do. These are probably its fees, not recorded yet.",
      "Sendings then under way, counted apart: 4,999 FCFA. MMGate may already have paid them: they are not fees.",
      "5,299",
    ],
  ] as const)("never calls money under way out fees (review 4, %s)", async (locale, sentence, apart, whole) => {
    api.view = view({ night: run(feesBesideASending) });
    const { container } = await show(MoneyPage, locale);
    expect(plain(container)).toContain(sentence);
    expect(plain(container)).toContain(apart);
    expect(plain(container)).not.toContain(whole);
  });

  it.each([
    ["fr", { differenceXaf: -7_000, inFlightOutXaf: 4_999 }, "Jusqu’à 4 999 F de cet écart peuvent venir d’envois alors en cours, que MMGate avait peut-être déjà payés : ne les comptez ni en frais ni en retrait."],
    ["en", { differenceXaf: -7_000, inFlightOutXaf: 4_999 }, "Up to 4,999 FCFA of this gap may come from sendings then under way, which MMGate may already have paid: do not record it as a fee or a withdrawal."],
    ["fr", { differenceXaf: 20_000, inFlightInXaf: 14_845 }, "Jusqu’à 14 845 F de cet écart peuvent venir de paiements alors en cours, que MMGate avait peut-être déjà reçus."],
    ["en", { differenceXaf: 20_000, inFlightInXaf: 14_845 }, "Up to 14,845 FCFA of this gap may come from payments then under way, which MMGate may already have received."],
  ] as const)("names the money under way a gap may hold (review 4, %s, %o)", async (locale, over, note) => {
    api.view = view({ night: run({ verdict: "DRIFT", ...over }) });
    const { container } = await show(MoneyPage, locale);
    expect(plain(container)).toContain(note);
  });

  it.each([
    ["money coming in beside a shortfall", { differenceXaf: -2_000, inFlightInXaf: 14_845 }],
    ["money going out beside a surplus", { differenceXaf: 2_000, inFlightOutXaf: 4_999 }],
  ])("names no money under way of the other side: %s (review 4)", async (_, over) => {
    api.view = view({ night: run({ verdict: "DRIFT", ...over }) });
    const { container } = await show(MoneyPage);
    expect(plain(container)).not.toContain("alors en cours");
  });

  it("says a night MMGate did not answer, with the last comparison, and none yet", async () => {
    api.view = view({ night: run({ verdict: null, failure: "UNREACHABLE", final: true, soldeXaf: null, differenceXaf: null }) });
    const first = await show(MoneyPage);
    expect(plain(first.container)).toContain("MMGate n’a pas répondu cette nuit. Dernière comparaison : ");
    expect(screen.queryByRole("button", { name: "Le détail" })).toBeNull();
    first.unmount();
    api.view = view({ night: null, lastComparedAt: null });
    const { container } = await show(MoneyPage);
    expect(plain(container)).toContain("Aucune comparaison pour l’instant.");
  });

  it.each([
    ["MOVING", "L’argent bougeait pendant la comparaison."],
    ["REFUSED", "MMGate a refusé notre accès : le jeton est à vérifier."],
    ["NOT_A_BALANCE", "MMGate n’a pas donné de solde."],
    ["UNREACHABLE", "MMGate n’a pas répondu cette nuit."],
  ])("says why a night has no verdict (%s)", async (failure, sentence) => {
    api.view = view({ night: run({ verdict: null, failure, final: true, soldeXaf: null, differenceXaf: null }) });
    const { container } = await show(MoneyPage);
    expect(plain(container)).toContain(sentence);
  });

  /** A night MMGate did not answer, after one that saw money missing. */
  const silentAfterGap = (over: Record<string, unknown> = {}) =>
    view({
      night: run({ at: "2027-01-03T07:00:00.000Z", verdict: null, failure: "UNREACHABLE", final: true, soldeXaf: null, differenceXaf: null }),
      answeredNight: run({ verdict: "DRIFT", differenceXaf: -2_000 }),
      ...over,
    });

  it.each([
    ["fr", "Dernier écart vu, le 2 janv.", "MMGate avait 2 000 F de moins que notre grand livre."],
    ["en", "Last gap seen, 2 Jan", "MMGate had 2,000 FCFA less than our ledger."],
  ] as const)("keeps the last night’s gap, dated, under a failed night (review 3, %s)", async (locale, date, gap) => {
    api.view = silentAfterGap();
    const { container } = await show(MoneyPage, locale);
    expect(plain(container)).toContain(date);
    expect(plain(container)).toContain(gap);
  });

  it("names the money under way of the kept gap too (review 4)", async () => {
    api.view = silentAfterGap({ answeredNight: run({ verdict: "DRIFT", differenceXaf: -7_000, inFlightOutXaf: 4_999 }) });
    const { container } = await show(MoneyPage);
    expect(plain(container)).toContain("Jusqu’à 4 999 F de cet écart peuvent venir d’envois alors en cours");
  });

  it.each([
    ["the last night that answered added up", { answeredNight: run() }],
    ["a comparison by hand has answered since", { byHand: run({ at: "2027-01-03T13:00:00.000Z" }) }],
  ])("keeps no gap under a failed night when %s", async (_, over) => {
    api.view = silentAfterGap(over);
    const { container } = await show(MoneyPage);
    expect(plain(container)).not.toContain("Dernier écart vu");
  });

  it("never says « Cette nuit » of a night comparison older than the last one due", async () => {
    api.view = view({ night: run({ stale: true }) });
    const { container } = await show(MoneyPage);
    expect(plain(container)).not.toContain("Cette nuit");
    expect(plain(container)).toContain("À cette comparaison, MMGate et notre grand livre disent la même chose : 15 690 F.");
    expect(plain(container)).toContain("La comparaison de la nuit n’a plus eu lieu depuis le ");
  });

  it("shows nothing of money no story writes yet, and the figures on tap", async () => {
    const { container } = await show(MoneyPage);
    const text = plain(container);
    for (const shown of ["Gardé pour des commandes", "Disponible pour les boutiques", "Nos frais de service gagnés", "À vous", "Aucune boutique n’a encore d’argent ici."]) expect(text).toContain(shown);
    for (const hidden of ["Mis de côté", "Dû par des boutiques", "En route vers des boutiques", "Remboursements", "Frais MMGate enregistrés", "Retiré", "en attente d’une décision", "à vérifier", "trop tard", "Solde simulé", "Chez MMGate"])
      expect(text).not.toContain(hidden);
    fireEvent.click(screen.getByRole("button", { name: "Le détail" }));
    expect(plain(container)).toContain("Chez MMGate15 690 F");
  });

  it("shows the gaps, the counts, the simulated balance and the shops, those that owe said so", async () => {
    api.view = view({
      simulated: true,
      night: run({ unbooked: 2 }),
      totals: { ...totals, owedByShopsXaf: 3_000, providerFeesXaf: 454 },
      counts: { sendingsWaiting: 1, operationsToCheck: 2, latePayments: 0 },
    });
    api.shops = { shops: [shop("Page 237", { owedXaf: 3_000 }), shop("Le Baobab", { heldXaf: 14_000 })], nextCursor: null };
    const { container } = await show(MoneyPage);
    const text = plain(container);
    for (const shown of ["Solde simulé", "2 paiements reçus sans écriture", "Dû par des boutiques", "Frais MMGate enregistrés", "1 envoi en attente d’une décision", "2 opérations à vérifier", "Page 237Doit 3 000 F", "Le BaobabGardé 14 000 F"])
      expect(text).toContain(shown);
  });

  it.each([
    ["fr", "Frais et retraits"],
    ["en", "Fees and withdrawals"],
  ] as const)("links to the fees and withdrawals page, which the tab does not open (08-16, %s)", async (locale, name) => {
    await show(MoneyPage, locale);
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe("/admin/money/entries");
  });

  it.each([
    ["fr", "Versements aux boutiques"],
    ["en", "Payouts to shops"],
  ] as const)("links to the payouts desk (08-19, %s)", async (locale, name) => {
    await show(MoneyPage, locale);
    expect(screen.getByRole("link", { name }).getAttribute("href")).toBe("/admin/money/payouts");
  });

  it("reads the next shops when asked", async () => {
    api.shops = { shops: [shop("Page 237", { availableXaf: 100 })], nextCursor: "100:abc" };
    const send = vi.fn(async () => answer(200, { shops: [shop("Le Baobab", { availableXaf: 50 })], nextCursor: null }));
    vi.stubGlobal("fetch", send);
    const { container } = await show(MoneyPage);
    fireEvent.click(screen.getByRole("button", { name: "Voir la suite" }));
    await waitFor(() => expect(plain(container)).toContain("Le Baobab"));
    expect(send).toHaveBeenCalledWith("/api/v1/admin/money/shops?after=100%3Aabc", expect.anything());
    expect(screen.queryByRole("button", { name: "Voir la suite" })).toBeNull();
  });

  it("compares now, then reads the page again; too soon, says when", async () => {
    const send = vi.fn(async () => answer(200));
    vi.stubGlobal("fetch", send);
    await show(MoneyPage);
    fireEvent.click(screen.getByRole("button", { name: "Comparer maintenant" }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    send.mockImplementation(async () => answer(429, { error: { code: "RECONCILIATION_TOO_SOON" } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Comparer maintenant" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Comparer maintenant" }));
    await waitFor(() => expect(screen.getByText("Une comparaison vient d’être faite. Réessayez dans une minute.")).toBeDefined());
  });

  it("shows nothing when the gate refuses", async () => {
    api.status = 404;
    const { container } = await show(MoneyPage);
    expect(plain(container)).toBe("");
  });
});

describe("« À traiter » and the money (story 08-09)", () => {
  const link = () => screen.queryAllByRole("link").filter((a) => a.getAttribute("href") === "/admin/money");

  it.each([
    ["a gap", { night: run({ verdict: "DRIFT", differenceXaf: -2_000 }) }, "L’argent de MMGate et le grand livre ne disent pas la même chose : 2 000 F d’écart."],
    ["fees", { night: run({ verdict: "FEES", differenceXaf: -5_314, inFlightOutXaf: 5_000 }) }, "Frais MMGate à enregistrer : environ 314 F."],
    ["silence", { night: run({ verdict: null, failure: "UNREACHABLE", final: true }) }, "MMGate ne répond plus depuis le "],
    ["entries", { night: run({ unbooked: 1, stray: 2 }) }, "3 écritures d’argent à comprendre."],
    ["a refused access", { night: run({ verdict: null, failure: "REFUSED", final: true }) }, "MMGate refuse notre accès : aucune comparaison depuis le "],
    ["no balance given", { night: run({ verdict: null, failure: "NOT_A_BALANCE", final: true }) }, "MMGate ne donne plus de solde depuis le "],
    ["money that never stops moving", { night: run({ verdict: null, failure: "MOVING", final: true }) }, "Pas de comparaison avec MMGate depuis le "],
    ["a job that stopped, though the last night added up", { night: run({ stale: true }) }, "La comparaison de la nuit ne se fait plus depuis le "],
  ])("says %s and links to « Argent »", async (_, over, sentence) => {
    api.view = view(over);
    await show(DeskPage);
    expect(link().map(plain).join()).toContain(sentence);
  });

  it("keeps saying the last night’s gap while MMGate is silent, dated from its last answer before", async () => {
    api.view = view({
      night: run({ at: "2027-01-03T07:00:00.000Z", verdict: null, failure: "UNREACHABLE", final: true }),
      answeredNight: run({ verdict: "DRIFT", differenceXaf: -2_000 }),
      silentSince: "2027-01-02T01:00:00.000Z",
      // A comparison by hand answered since: not the date of the silence.
      lastComparedAt: "2027-01-05T13:00:00.000Z",
    });
    await show(DeskPage);
    const said = link().map(plain);
    expect(said[0]).toContain("2 000 F d’écart");
    expect(said[1]).toContain("MMGate ne répond plus depuis le 2 janv.");
    expect(said).toHaveLength(2);
  });

  const silentSinceAGap = {
    night: run({ at: "2027-01-03T07:00:00.000Z", verdict: null, failure: "UNREACHABLE", final: true }),
    answeredNight: run({ verdict: "DRIFT", differenceXaf: -2_000 }),
    silentSince: "2027-01-02T01:00:00.000Z",
  };

  it.each([
    ["adds up", {}, []],
    ["sees another gap", { verdict: "DRIFT", differenceXaf: -500 }, ["L’argent de MMGate et le grand livre ne disent pas la même chose : 500 F d’écart."]],
    ["sees fees only", { verdict: "FEES", differenceXaf: -314 }, ["Frais MMGate à enregistrer : environ 314 F."]],
  ])("takes a comparison by hand since the silence, which %s (review 3)", async (_, over, sentences) => {
    api.view = view({ ...silentSinceAGap, byHand: run({ at: "2027-01-03T13:00:00.000Z", ...over }) });
    await show(DeskPage);
    expect(link().map(plain)).toEqual(sentences.map((sentence) => expect.stringContaining(sentence)));
  });

  it("keeps the gap and the silence when the comparison by hand got no answer either (review 3)", async () => {
    api.view = view({ ...silentSinceAGap, byHand: run({ verdict: null, failure: "UNREACHABLE", soldeXaf: null, differenceXaf: null }) });
    await show(DeskPage);
    expect(link()).toHaveLength(2);
  });

  it.each([
    ["a night that adds up", {}],
    ["a night not yet over", { night: run({ verdict: null, failure: "UNREACHABLE", final: false }) }],
    ["a simulated balance", { simulated: true, night: run({ verdict: "DRIFT", differenceXaf: -2_000 }) }],
  ])("says nothing of %s", async (_, over) => {
    api.view = view(over);
    await show(DeskPage);
    expect(link()).toEqual([]);
  });
});
