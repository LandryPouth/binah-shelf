import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { RemovedState } from "@/components/seller/removed-state";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { ClientMessages } from "@/components/shell/client-messages";
import { visitorApi } from "@/lib/api";
import { type Locale, withLocale } from "@/lib/locale";
import { routes, studioHref } from "@/lib/navigation";
import { openListingDraft } from "@/lib/seller-drafts-server";
import { getMyListing } from "@/lib/seller-listings-server";
import { awaitsTerms } from "@/lib/terms-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studio");
  return { title: t("titleChange") };
}

/**
 * `/seller/books/{id}` (story 04-06), « Modifier », now the studio's entry for a copy (story 15-06):
 * its open draft, or a new one filled with the copy (`POST /v1/seller/listings/{id}/draft`), then
 * the studio. Another shop's copy is « introuvable » (the API answers 404). A copy the owner removed
 * (story 10-04) never opens the studio (409 `LISTING_REMOVED`): it shows why, with « Nous contacter ».
 */
export default async function EditBookPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const { id, locale } = await params;
  const api = await visitorApi();
  const read = await openListingDraft(api, id);
  if (read.kind === "signedOut") return <SessionRefresh next={`${routes.sellerBooks}/${id}`} />;
  if (read.kind === "removed") {
    const copy = await getMyListing(api, id);
    if (copy.kind === "listing")
      return (
        <ClientMessages segment="listingForm">
          <RemovedState title={copy.listing.book.title} removal={copy.listing.removal} />
        </ClientMessages>
      );
    if (copy.kind === "signedOut") return <SessionRefresh next={`${routes.sellerBooks}/${id}`} />;
    return <DraftUnavailable kind={copy.kind} />;
  }
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  redirect(withLocale(studioHref(read.draft.id), locale as Locale));
}
