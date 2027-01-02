import { SHOP_RULES } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { TermsPending } from "@/components/legal/terms-pending";
import { Link } from "@/i18n/navigation";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ReliabilityLine } from "@/components/reputation/reliability-entry";
import { PayoutNotice } from "@/components/seller/payout-notice";
import { StockToday, StockTodayLoading } from "@/components/seller/stock-today";
import { SuspendedState } from "@/components/seller/suspended-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { StorefrontEditor } from "@/components/storefront/storefront-editor";
import { visitorApi } from "@/lib/api";
import { getFormat } from "@/lib/format-server";
import { routes } from "@/lib/navigation";
import { getMyPayoutNumber } from "@/lib/payout-number-server";
import { getSessionUser } from "@/lib/session";
import { cityNames, getMySuspension, getMyStorefront } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("storefront");
  return { title: t("title") };
}

/**
 * « Ma vitrine » (stories 03-07, 04-11): the seller's approved shop from `@Roles('SELLER', 'ADMIN')` with the
 * visitor's cookies (the layout's gate is UX only, RULES.md). No approved shop (none yet, or one
 * still under review: décision humaine du 02/12/2026) → « Vous n'avez pas encore de boutique »,
 * which leads to `/sell/onboarding`, where an application shows where it stands. A suspended shop
 * (story 10-03) shows its suspension instead.
 */
export default async function SellerStorefrontPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const client = await visitorApi();
  const mine = await getMyStorefront(client);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.seller} />;
  // Not a seller: the layout shows « réservé » in place of this page.
  if (mine.kind === "forbidden") return null;
  const t = await getTranslations("storefront");
  // A payout number approved lately is said here too (story 08-05); the page stands without it.
  const payout = await getMyPayoutNumber(client).catch(() => null);
  const notice = payout?.kind === "payout" && payout.payout.notice ? <div className="pt-6"><PayoutNotice notice={payout.payout.notice} toSettings unpaid={!payout.payout.canEdit} /></div> : null;
  if (mine.kind === "none") {
    // Story 10-03: a suspended shop says since when and why, and how to reach the team.
    const suspension = await getMySuspension(client);
    if (suspension)
      return (
        <>
          {notice}
          <ClientMessages segment="storefront">
            <SuspendedState since={suspension.since} reason={suspension.reason} />
          </ClientMessages>
          {/* Story 18-01: a suspended shop still reads its reliability, and this is its way there. */}
          <div className="pb-10">
            <Suspense>
              <ReliabilityLine />
            </Suspense>
          </div>
        </>
      );
  }
  if (mine.kind === "none")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("none.label")}
        title={t("none.title")}
        description={t("none.description")}
        actions={[{ href: routes.sellOnboarding, label: t("none.action"), variant: "ink" }]}
      />
    );

  const { store } = mine;
  const user = await getSessionUser();
  const format = await getFormat();
  const cityName = await cityNames();
  const ratings = await getTranslations("ratings.seller");
  // « Vendredi 27 novembre » on /fr, « Friday 27 November » on /en (story 12-03).
  const date = format.weekdayDate(new Date());
  const firstName = user?.name.trim().split(/\s+/)[0] ?? "";
  return (
    <ClientMessages segment="storefront">
      {notice}
      <StorefrontEditor
        store={store}
        greeting={firstName ? t("greeting", { date, name: firstName }) : t("greetingNoName", { date })}
        cityNames={Object.fromEntries(SHOP_RULES.cities.map((city) => [city, cityName(city)]))}
        today={
          // « Aujourd'hui, N livres sont presque épuisés. » (story 05-04): streamed, the page does not wait for it.
          <>
            <Suspense fallback={<StockTodayLoading />}>
              <StockToday />
            </Suspense>
            {/* Story 18-01: one line, absent when it cannot be read. */}
            <Suspense>
              <ReliabilityLine />
            </Suspense>
            {/* Story 18-04: the way to what readers say. */}
            <p>
              <Link href={routes.sellerRatings} className="inline-flex min-h-11 items-center text-[14px] font-medium text-ink underline underline-offset-3 hover:text-accent-strong">
                {ratings("storefrontLine")}
              </Link>
            </p>
          </>
        }
      />
    </ClientMessages>
  );
}
