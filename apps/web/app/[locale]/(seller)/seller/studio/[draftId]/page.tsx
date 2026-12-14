import type { Metadata } from "next";
import { cache } from "react";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { ListingStudio } from "@/components/seller/studio/listing-studio";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { studioHref } from "@/lib/navigation";
import { getDraft } from "@/lib/seller-drafts-server";
import { getListingShop, getPhotosAvailable } from "@/lib/seller-listings-server";
import { getMySuspension } from "@/lib/shops";

/** One read per request, shared by the title and the page. */
const readDraft = cache(async (draftId: string) => getDraft(await visitorApi(), draftId));

/** « Modifier le livre » for a change of a copy, « Ajouter un livre » otherwise (review P3-5). */
export async function generateMetadata({ params }: { params: Promise<{ draftId: string }> }): Promise<Metadata> {
  const { draftId } = await params;
  const [t, read] = await Promise.all([getTranslations("studio"), readDraft(draftId)]);
  return { title: read.kind === "draft" && read.draft.listingId ? t("titleChange") : t("titleNew") };
}

/**
 * `/seller/studio/{draftId}` (story 15-06): the one studio, for a new copy or a change, read from
 * `@Roles('SELLER')` with the visitor's cookies: another shop's draft is « introuvable » (404). A
 * suspended shop still reads its draft, under 10-03's band (since when, why); its writes are refused.
 */
export default async function StudioPage({ params }: { params: Promise<{ draftId: string }> }) {
  const { draftId } = await params;
  const read = await readDraft(draftId);
  if (read.kind === "signedOut") return <SessionRefresh next={studioHref(draftId)} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  const api = await visitorApi();
  const [shop, photosAvailable, suspension] = await Promise.all([getListingShop(api), getPhotosAvailable(api), getMySuspension(api)]);
  return (
    <ClientMessages segment="listingForm">
      <ListingStudio key={read.draft.id} draft={read.draft} shopName={shop.kind === "shop" ? shop.shop.name : ""} photosAvailable={photosAvailable} suspension={suspension} />
    </ClientMessages>
  );
}
