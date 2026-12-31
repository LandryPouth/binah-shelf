import type { Metadata } from "next";
import { cache } from "react";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { RemovedState } from "@/components/seller/removed-state";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { ListingStudio } from "@/components/seller/studio/listing-studio";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { studioHref } from "@/lib/navigation";
import { getShopRateBps } from "@/lib/pricing-server";
import { getDraft } from "@/lib/seller-drafts-server";
import { getListingShop, getMyListing, getPhotosAvailable } from "@/lib/seller-listings-server";
import { getMySuspension } from "@/lib/shops";
import { awaitsTerms } from "@/lib/terms-page";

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
 * A change of a copy the owner removed (story 10-04: a studio left open, a bookmark, « Retour ») never
 * shows the form: « Retiré par Binah Shelf », with the reason, as `/seller/books/{id}` does.
 */
export default async function StudioPage({ params }: { params: Promise<{ draftId: string }> }) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const { draftId } = await params;
  const read = await readDraft(draftId);
  if (read.kind === "signedOut") return <SessionRefresh next={studioHref(draftId)} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  const api = await visitorApi();
  if (read.draft.listingId && read.draft.listingStatus === "REMOVED") {
    const copy = await getMyListing(api, read.draft.listingId);
    if (copy.kind === "listing")
      return (
        <ClientMessages segment="listingForm">
          <RemovedState title={copy.listing.book.title} removal={copy.listing.removal} />
        </ClientMessages>
      );
    if (copy.kind === "signedOut") return <SessionRefresh next={studioHref(draftId)} />;
    // The copy cannot be read: still never the form, the removal said without its reason.
    return <DraftUnavailable kind="removed" />;
  }
  const [shop, photosAvailable, suspension, shopRateBps] = await Promise.all([getListingShop(api), getPhotosAvailable(api), getMySuspension(api), getShopRateBps()]);
  return (
    <ClientMessages segment="listingForm">
      <ListingStudio key={read.draft.id} draft={read.draft} shopName={shop.kind === "shop" ? shop.shop.name : ""} photosAvailable={photosAvailable} suspension={suspension} shopRateBps={shopRateBps} />
    </ClientMessages>
  );
}
