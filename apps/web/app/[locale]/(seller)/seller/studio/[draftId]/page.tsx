import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { ListingStudio } from "@/components/seller/studio/listing-studio";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { studioHref } from "@/lib/navigation";
import { getDraft } from "@/lib/seller-drafts-server";
import { getListingShop, getPhotosAvailable } from "@/lib/seller-listings-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studio");
  return { title: t("titleNew") };
}

/**
 * `/seller/studio/{draftId}` (story 15-06): the one studio, for a new copy or a change, read from
 * `@Roles('SELLER')` with the visitor's cookies: another shop's draft is « introuvable » (404).
 */
export default async function StudioPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  const api = await visitorApi();
  const read = await getDraft(api, draftId);
  if (read.kind === "signedOut") return <SessionRefresh next={studioHref(draftId)} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  const [shop, photosAvailable] = await Promise.all([getListingShop(api), getPhotosAvailable(api)]);
  return (
    <ClientMessages segment="listingForm">
      <ListingStudio key={read.draft.id} draft={read.draft} shopName={shop.kind === "shop" ? shop.shop.name : ""} photosAvailable={photosAvailable} />
    </ClientMessages>
  );
}
