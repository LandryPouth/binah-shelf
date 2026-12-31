import { doualaWeekday } from "@binah/shared";
import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { Parcels } from "@/components/seller/parcels/parcels";
import { SuspendedNotice } from "@/components/seller/suspended-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getMyParcels } from "@/lib/seller-orders-server";
import { getMySuspension } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sellerParcels");
  return { title: t("title") };
}

/**
 * `/seller/orders` (story 07-06): « Vos colis », the seller's approved shop's paid orders, read
 * from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only, RULES.md).
 * No approved shop → the way to its application. A suspended shop (story 10-03) still reads its
 * orders, under the suspension's band and without « Accepter » nor « Préparer ».
 */
export default async function SellerOrdersPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const client = await visitorApi();
  const [mine, suspension] = await Promise.all([getMyParcels(client), getMySuspension(client)]);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerOrders} />;
  const t = await getTranslations("sellerParcels");
  // An admin (the layout lets one in, the API's @Roles('SELLER') does not): an honest state, never a blank page.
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
  const now = new Date();
  const today = doualaWeekday(now, await getLocale());
  const { toAccept, toPrepare, toHandOver, handedOver } = mine.orders.counts;
  return (
    <ClientMessages segment="sellerParcels">
      {suspension ? <SuspendedNotice since={suspension.since} reason={suspension.reason} /> : null}
      <Parcels orders={mine.orders} today={today} now={now} readOnly={suspension !== null} />
      {toAccept + toPrepare + toHandOver + handedOver === 0 ? (
        <EmptyState linkAs={Link} level={2} art="empty" label={t("empty.label")} title={t("empty.title")} description={t("empty.description", { hours: mine.orders.acceptHours })} />
      ) : null}
    </ClientMessages>
  );
}
