import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { sectionTitleClass } from "@/components/home/section-head";
import { SellerRequests } from "@/components/seller/requests/seller-requests";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { readSellerRequests } from "@/lib/requests-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sellerRequests");
  return { title: t("metaTitle") };
}

/**
 * `/seller/requests` (story 11-01): the open requests of the seller's approved shop's city, read from
 * `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only, RULES.md). No approved
 * shop → the way to its application; none open → an honest state.
 */
export default async function SellerRequestsPage() {
  const read = await readSellerRequests(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.sellerRequests} />;
  const t = await getTranslations("sellerRequests");
  if (read.kind === "forbidden")
    return <EmptyState linkAs={Link} level={1} label={t("forbidden.label")} title={t("forbidden.title")} description={t("forbidden.description")} />;
  if (read.kind === "notApproved")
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
  const tCity = await getTranslations("search.filters");
  const city = read.items[0]?.city;
  return (
    <ClientMessages segment="sellerRequests">
      <div data-slot="seller-requests" className="pb-16">
        <header className="pt-2 desktop:pt-6">
          <p className="text-[13px] font-medium tracking-[0.08em] text-muted uppercase">{city ? t("eyebrow", { city: tCity(`cities.${city}`) }) : t("eyebrowNoCity")}</p>
          <h1 className={`mt-2 text-ink ${sectionTitleClass}`}>{t("title")}</h1>
          <p className="mt-3 max-w-[560px] text-[16px] text-ink-2">{t("intro")}</p>
        </header>
        {read.items.length === 0 ? (
          <EmptyState linkAs={Link} level={2} art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description")} />
        ) : (
          <SellerRequests items={read.items} />
        )}
      </div>
    </ClientMessages>
  );
}
