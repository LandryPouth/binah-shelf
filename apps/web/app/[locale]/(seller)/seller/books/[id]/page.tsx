import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ListingEditor } from "@/components/seller/listing-editor";
import { RemovedState } from "@/components/seller/removed-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { getListingShop, getMyListing, getPhotosAvailable } from "@/lib/seller-listings-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("myBooks");
  return { title: t("title") };
}

/**
 * `/seller/books/{id}` (story 04-06): one copy of the seller's approved shop in its edit view,
 * read from `@Roles('SELLER')` with the visitor's cookies; another shop's copy is « introuvable »
 * (the API answers 404). A copy the owner removed (story 10-04) shows why instead of its form.
 */
export default async function EditBookPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const api = await visitorApi();
  const read = await getMyListing(api, id);
  if (read.kind === "signedOut") return <SessionRefresh next={`${routes.sellerBooks}/${id}`} />;
  if (read.kind === "forbidden") return null;
  if (read.kind === "notApproved") {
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
  if (read.kind === "notFound") {
    const tGone = await getTranslations("myBooks.editor.notFound");
    return (
      <EmptyState
        linkAs={Link}
        level={1}
        label={tGone("label")}
        title={tGone("title")}
        description={tGone("description")}
        actions={[{ href: routes.sellerBooks, label: tGone("action"), variant: "ink" }]}
      />
    );
  }
  // Removed by the owner (story 10-04): why, and « Nous contacter »; nothing to edit.
  if (read.listing.state === "REMOVED")
    return (
      <ClientMessages segment="listingForm">
        <RemovedState title={read.listing.book.title} removal={read.listing.removal} />
      </ClientMessages>
    );
  const [mine, photosAvailable] = await Promise.all([getListingShop(api), getPhotosAvailable(api)]);
  return (
    <ClientMessages segment="listingForm">
      <ListingEditor listing={read.listing} shopName={mine.kind === "shop" ? mine.shop.name : ""} photosAvailable={photosAvailable} />
    </ClientMessages>
  );
}
