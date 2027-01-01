import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { sectionTitleClass } from "@/components/home/section-head";
import { TermsPending } from "@/components/legal/terms-pending";
import { NextPayout } from "@/components/seller/money/next-payout";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getMyNextPayout } from "@/lib/seller-money-server";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sellerMoney");
  return { title: t("title") };
}

/**
 * `/seller/money` (story 08-06): « Prochain versement » of the seller's own shop, approved or
 * suspended, read with the visitor's cookies. No shop → the way to its application. The list of
 * payouts and the statements come with 08-19 and 08-10.
 */
export default async function SellerMoneyPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const mine = await getMyNextPayout(await visitorApi());
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerMoney} />;
  const t = await getTranslations("sellerMoney");
  if (mine.kind === "forbidden")
    return <EmptyState linkAs={Link} level={1} label={t("forbidden.label")} title={t("forbidden.title")} description={t("forbidden.description")} />;
  if (mine.kind === "notApproved")
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={t("notApproved.label")}
        title={t("notApproved.title")}
        description={t("notApproved.description")}
        actions={[{ href: routes.sellOnboarding, label: t("notApproved.action"), variant: "ink" }]}
      />
    );
  return (
    <div data-slot="seller-money" className="pb-16">
      <header className="pt-2 desktop:pt-6">
        <h1 className={`mt-2 text-ink ${sectionTitleClass}`}>{t("title")}</h1>
      </header>
      {mine.kind === "failed" ? (
        <p role="alert" className="mt-8 border-t border-line pt-6 text-[17px] text-ink">
          {t("failed")}
        </p>
      ) : (
        <NextPayout payout={mine.payout} now={new Date()} />
      )}
    </div>
  );
}
