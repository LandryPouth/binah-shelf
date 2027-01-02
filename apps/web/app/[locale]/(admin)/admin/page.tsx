import { doualaMinutes, SHOP_RULES } from "@binah/shared";
import { getTranslations } from "next-intl/server";
import { Desk } from "@/components/admin/desk";
import { AllShops } from "@/components/admin/shops/all-shops";
import { eyebrowClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { getOwnerDisputeCount } from "@/lib/admin-disputes";
import { getDeskMoney } from "@/lib/admin-money";
import { getOwnerPayoutNumbers } from "@/lib/admin-payouts";
import { visitorApi } from "@/lib/api";
import { getLateOrderCount } from "@/lib/escrow";
import type { Format } from "@/lib/format";
import { getFormat } from "@/lib/format-server";
import { routes } from "@/lib/navigation";
import { getDeskPayoutNews } from "@/lib/payout-desk";
import { getReportedCopies } from "@/lib/reports";
import { cityNames, getCallbackRequests, getFactsReports, getPendingShops } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

/**
 * The guichet (story 03-01: the shops waiting; story 03-04: boards Admin-guichet and
 * Admin-guichet-mobile, limited to what exists — the shops to verify and the callbacks
 * requested; story 04-11: storefront changes go online at once, and story 04-08: book sheets are
 * not reviewed, so neither waits here). Everything on it comes from `@Roles('ADMIN')` routes
 * fetched with the visitor's cookies: the layout's gate is UX only (RULES.md). The filter is the
 * URL's `?kind=shops` (the bar's « Boutiques »), read by the queue itself; under it, story 10-03's
 * « Toutes les boutiques » (suspend, reinstate).
 */
export default async function AdminPage() {
  if (await awaitsTerms("admin")) return <TermsPending />;
  const client = await visitorApi();
  const pending = await getPendingShops(client);
  // Refused: the layout shows the 404 or the code screen in place of this page (story 10-07).
  if (pending.kind === "refused") return null;
  const callbacks = (await getCallbackRequests(client)) ?? [];
  // Story 15-07: « Fiche à corriger », the facts shops reported wrong.
  const sheets = (await getFactsReports(client)) ?? [];
  // Story 10-05: « Signalement », the copies readers reported.
  const reported = await getReportedCopies(client);
  const reports = reported.kind === "ready" ? reported.list.items : [];
  // Every copy with open reports, past the 200 rows the list carries.
  const reportCount = reported.kind === "ready" ? reported.list.total : 0;
  // Story 09-05: « N litiges à trancher », linked to « Litiges ».
  const disputeCount = (await getOwnerDisputeCount(client)) ?? 0;
  // Story 08-13: « N commandes payées, pas encore remises après 7 jours », linked to « Commandes ».
  const lateCount = (await getLateOrderCount(client)) ?? 0;
  // Story 08-09: what the night's comparison with MMGate wants of the owner, linked to « Argent ».
  const money = await getDeskMoney(client);
  // Story 08-05: the payout numbers a shop could not confirm alone.
  const payouts = await getOwnerPayoutNumbers(client);
  // Story 08-19: money going out stopped, and the payouts that wait for a decision.
  const moneyOut = await getDeskPayoutNews(client);
  const { shops } = pending;
  const t = await getTranslations("adminDesk");
  const format = await getFormat();
  const cityName = await cityNames();
  const cities = Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]));
  const now = new Date();
  const queueLink = (chunks: React.ReactNode) => (
    <a href="#queue" className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
      {chunks}
    </a>
  );

  const brief = { count: shops.length, link: queueLink };

  return (
    <section aria-labelledby="desk-title" className="flex flex-col">
      <div className="pb-7.5 desktop:pb-10">
        <p className={eyebrowClass}>{deskDate(now, format)}</p>
        <h1 id="desk-title" tabIndex={-1} className="mt-4 max-w-[1150px] font-serif text-[clamp(32px,4vw,54px)] leading-[1.08] font-normal text-ink">
          {isMorning(now) ? t.rich("brief.morning", brief) : t.rich("brief.today", brief)}
        </h1>
        {callbacks.length ? <p className="mt-4 text-muted">{t("brief.callbacks", { count: callbacks.length })}</p> : null}
        {sheets.length ? <p className="mt-1 text-muted">{t("brief.sheets", { count: sheets.length })}</p> : null}
        {reportCount ? <p className="mt-1 text-muted">{t("brief.reports", { count: reportCount })}</p> : null}
        {payouts.length ? <p className="mt-1 text-muted">{t("brief.payouts", { count: payouts.length })}</p> : null}
        {lateCount ? (
          <p className="mt-1 text-muted">
            <Link href={routes.adminOrders} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
              {t("brief.late", { count: lateCount })}
            </Link>
          </p>
        ) : null}
        {money.map((said) => (
          <p key={said.kind} className="mt-1 text-muted">
            <Link href={routes.adminMoney} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
              {said.kind === "silent"
                ? t("brief.moneySilent", { failure: said.failure, date: format.dateTime(said.since) })
                : said.kind === "stopped"
                  ? t("brief.moneyStopped", { date: format.dateTime(said.since) })
                : said.kind === "gaps"
                  ? t("brief.moneyGaps", { count: said.count })
                  : said.kind === "drift"
                    ? t("brief.moneyDrift", { amount: format.price(said.amountXaf) })
                    : t("brief.moneyFees", { amount: format.price(said.amountXaf) })}
            </Link>
          </p>
        ))}
        {disputeCount ? (
          <p className="mt-1 text-muted">
            <Link href={routes.adminDisputes} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
              {t("brief.disputes", { count: disputeCount })}
            </Link>
          </p>
        ) : null}
        {moneyOut.stopped ? (
          <p className="mt-1 text-muted">
            <Link href={routes.adminMoneyPayouts} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
              {t("brief.moneyOutStopped")}
            </Link>
          </p>
        ) : null}
        {moneyOut.waiting ? (
          <p className="mt-1 text-muted">
            <Link href={routes.adminMoneyPayouts} className="text-accent-strong underline decoration-2 underline-offset-[6px] hover:text-accent-deep">
              {t("brief.heldPayouts", { count: moneyOut.waiting })}
            </Link>
          </p>
        ) : null}
      </div>
      <ClientMessages segment="admin">
        <Desk shops={shops} callbacks={callbacks} sheets={sheets} reports={reports} reportCount={reportCount} payouts={payouts} now={now.toISOString()} cityNames={cities} />
        {/* Story 10-03: under the queue of « Boutiques », every approved or suspended shop (read by itself on `?kind=shops`). */}
        <AllShops cityNames={cities} />
      </ClientMessages>
    </section>
  );
}

/** Before noon in Douala the board's « Ce matin : … »; from noon, « Aujourd’hui : … ». */
function isMorning(now: Date): boolean {
  return doualaMinutes(now) < 12 * 60;
}

/** « Mercredi 2 décembre · 11 h 05 » on /fr, « Wednesday 2 December · 11:05 » on /en: the board's eyebrow. */
function deskDate(now: Date, format: Format): string {
  return `${format.weekdayDate(now)} · ${format.clockAt(now)}`;
}
