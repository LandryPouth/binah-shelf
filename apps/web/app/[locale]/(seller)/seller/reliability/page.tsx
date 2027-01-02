import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ReliabilityError } from "@/components/reputation/reliability-error";
import { ReliabilityView } from "@/components/reputation/reliability-view";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getShopReliability } from "@/lib/reliability";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reliability");
  return { title: t("shopTitle") };
}

/**
 * `/seller/reliability`, « Fiabilité de la boutique » (story 18-01): the seller's own shop, approved
 * or suspended, read from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only,
 * RULES.md). No shop → the way to its application.
 */
export default async function SellerReliabilityPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const read = await getShopReliability(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.sellerReliability} />;
  if (read.kind === "ready") return <ReliabilityView reliability={read.reliability} side="shop" />;
  // An admin (the layout lets one in, the API's @Roles('SELLER') does not): an honest state, never a blank page.
  if (read.kind === "forbidden") {
    const refused = await getTranslations("reliability.forbidden");
    return <EmptyState linkAs={Link} level={1} label={refused("label")} title={refused("title")} description={refused("description")} />;
  }
  if (read.kind === "notApproved") {
    const none = await getTranslations("storefront.none");
    return <EmptyState linkAs={Link} level={1} title={none("title")} description={none("description")} actions={[{ href: routes.sellOnboarding, label: none("action"), variant: "ink" }]} />;
  }
  const t = await getTranslations("reliability");
  const states = await getTranslations("states.error");
  return <ReliabilityError title={t("error")} retry={states("retry")} />;
}
