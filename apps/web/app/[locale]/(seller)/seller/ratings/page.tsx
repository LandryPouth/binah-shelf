import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { ShopRatings } from "@/components/reputation/shop-ratings";
import { ClientMessages } from "@/components/shell/client-messages";
import { Link } from "@/i18n/navigation";
import { visitorApi } from "@/lib/api";
import { readSellerRatings } from "@/lib/ratings";
import { routes } from "@/lib/navigation";
import { getMySuspension } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ratings.seller");
  return { title: t("title") };
}

/**
 * `/seller/ratings` (story 18-04): the published ratings of the seller's own shop, approved or
 * suspended, from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX
 * only, RULES.md). A suspended shop reads them without « Répondre ».
 */
export default async function SellerRatingsPage() {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const client = await visitorApi();
  const [mine, suspension] = await Promise.all([readSellerRatings(client), getMySuspension(client)]);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerRatings} />;
  // Not a seller: the layout shows « réservé » in place of this page.
  if (mine.kind === "forbidden") return null;
  if (mine.kind === "notApproved") {
    const t = await getTranslations("storefront.none");
    return <EmptyState linkAs={Link} level={1} label={t("label")} title={t("title")} description={t("description")} actions={[{ href: routes.sellOnboarding, label: t("action"), variant: "ink" }]} />;
  }
  if (mine.kind === "failed") {
    const tRatings = await getTranslations("ratings");
    return (
      <p role="alert" className="mt-8 border-t border-line pt-6 text-[17px] text-ink">
        {tRatings("failed")}
      </p>
    );
  }
  return (
    <ClientMessages segment="sellerRatings">
      <ShopRatings initial={mine.ratings} readOnly={suspension !== null} now={new Date().toISOString()} />
    </ClientMessages>
  );
}
