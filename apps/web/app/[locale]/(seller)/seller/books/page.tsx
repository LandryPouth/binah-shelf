import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { TermsPending } from "@/components/legal/terms-pending";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { MyBooks } from "@/components/seller/my-books";
import { StockCorrectionProvider } from "@/components/seller/stock-correction";
import { StockHistoryProvider } from "@/components/seller/stock-history";
import { SuspendedNotice } from "@/components/seller/suspended-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { readFilter } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { getListingShop, getMyListings } from "@/lib/seller-listings-server";
import { getStockSummary } from "@/lib/seller-stock-server";
import { getDrafts } from "@/lib/seller-drafts-server";
import { getMySuspension } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myBooks");
  return { title: t("title") };
}

/**
 * `/seller/books` (story 04-06): « Mes livres », the copies of the seller's shop, read from
 * `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only, RULES.md). A shop
 * whose approval was taken away still lists its copies (review P3-2; its writes are refused); one
 * with no copy and no approval (pending, refused) → the state that leads to its application. A
 * suspended shop (story 10-03) reads its copies under the suspension's band, without any write
 * control (`readOnly`, outside the stock tools' providers).
 */
export default async function MyBooksPage({ searchParams }: { searchParams: Promise<{ filtre?: string | string[] }> }) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const api = await visitorApi();
  // The chips' stock counts (story 05-04) come with the list; without them the rows' own states count.
  const [mine, summary, drafts, suspension] = await Promise.all([getMyListings(api), getStockSummary(api), getDrafts(api), getMySuspension(api)]);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerBooks} />;
  // An admin, or a reader: the layout shows « réservé » or the seller space without a shop.
  if (mine.kind === "forbidden") return null;
  const { filtre } = await searchParams;
  // A suspended shop (story 10-03): its copies read-only, without its drafts (nothing may be published).
  if (suspension && mine.kind === "listings")
    return (
      <ClientMessages segment="myBooks">
        <SuspendedNotice since={suspension.since} reason={suspension.reason} />
        <MyBooks items={mine.items} filter={readFilter(filtre)} summary={summary} readOnly />
      </ClientMessages>
    );
  const unapproved = mine.kind === "notApproved" || (mine.kind === "listings" && mine.items.length === 0 && !drafts?.length && (await getListingShop(api)).kind === "notApproved");
  if (unapproved) {
    const t = await getTranslations("listingForm");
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
  }
  if (mine.kind !== "listings") return null;
  return (
    <ClientMessages segment="myBooks">
      {/* « Corriger un stock » (story 05-01): the rows' − / + and the panel share one staged change; its history (05-03) reads again after each. */}
      <StockCorrectionProvider>
        <StockHistoryProvider listings={mine.items}>
          <MyBooks items={mine.items} filter={readFilter(filtre)} summary={summary} drafts={drafts ?? []} draftsFailed={drafts === null} />
        </StockHistoryProvider>
      </StockCorrectionProvider>
    </ClientMessages>
  );
}
