import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { MyBooks } from "@/components/seller/my-books";
import { visitorApi } from "@/lib/api";
import { readFilter } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { getMyListings } from "@/lib/seller-listings-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myBooks");
  return { title: t("title") };
}

/**
 * `/seller/books` (story 04-06): « Mes livres », the copies of the seller's approved shop, read
 * from `@Roles('SELLER')` with the visitor's cookies (the layout's gate is UX only, RULES.md).
 * A shop not approved → the state that leads to its application.
 */
export default async function MyBooksPage({ searchParams }: { searchParams: Promise<{ filtre?: string | string[] }> }) {
  const api = await visitorApi();
  const mine = await getMyListings(api);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerBooks} />;
  // An admin, or a reader: the layout shows « réservé » or the seller space without a shop.
  if (mine.kind === "forbidden") return null;
  if (mine.kind === "notApproved") {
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
  const { filtre } = await searchParams;
  return <MyBooks items={mine.items} filter={readFilter(filtre)} />;
}
