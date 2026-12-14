import { EmptyState } from "@binah/ui/components/states";
import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { ListingForm } from "@/components/seller/listing-form";
import { SuspendedState } from "@/components/seller/suspended-state";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { routes } from "@/lib/navigation";
import { putOnSalePrefill } from "@/lib/requests";
import { getListingShop, getPhotosAvailable } from "@/lib/seller-listings-server";
import { getMySuspension } from "@/lib/shops";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("listingForm");
  return { title: t("title") };
}

/**
 * `/seller/books/new` (story 04-02): « Ajouter un livre », for a seller of an approved shop only,
 * read from `@Roles('SELLER')` with the visitor's cookies. A shop not approved (none yet, or
 * under review) → the state that leads to its application; a suspended one (story 10-03) → its
 * suspension, never an offer to apply again.
 * Story 11-05: « Mettre en vente » opens it prefilled (`putOnSalePrefill`).
 */
export default async function NewBookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const prefill = putOnSalePrefill(await searchParams);
  const api = await visitorApi();
  const mine = await getListingShop(api);
  if (mine.kind === "signedOut") return <SessionRefresh next={routes.sellerBookNew} />;
  // An admin, or a reader: the layout shows « réservé » or the seller space without a shop.
  const t = await getTranslations("listingForm");
  if (mine.kind === "notApproved") {
    const suspension = await getMySuspension(api);
    if (suspension)
      return (
        <ClientMessages segment="myBooks">
          <SuspendedState since={suspension.since} reason={suspension.reason} />
        </ClientMessages>
      );
  }
  if (mine.kind === "forbidden" || mine.kind === "notApproved")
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
  // Story 04-03: without Cloudinary on the API, the photo section says photos are unavailable.
  const photosAvailable = await getPhotosAvailable(api);
  return (
    <ClientMessages segment="listingForm">
      <ListingForm shopName={mine.shop.name} photosAvailable={photosAvailable} prefill={prefill} />
    </ClientMessages>
  );
}
