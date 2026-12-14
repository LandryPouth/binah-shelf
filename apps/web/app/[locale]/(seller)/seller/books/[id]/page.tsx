import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { visitorApi } from "@/lib/api";
import { type Locale, withLocale } from "@/lib/locale";
import { routes, studioHref } from "@/lib/navigation";
import { openListingDraft } from "@/lib/seller-drafts-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studio");
  return { title: t("titleChange") };
}

/**
 * `/seller/books/{id}` (story 04-06), « Modifier », now the studio's entry for a copy (story 15-06):
 * its open draft, or a new one filled with the copy (`POST /v1/seller/listings/{id}/draft`), then
 * the studio. Another shop's copy is « introuvable » (the API answers 404).
 */
export default async function EditBookPage({ params }: { params: Promise<{ id: string; locale: string }> }) {
  const { id, locale } = await params;
  const read = await openListingDraft(await visitorApi(), id);
  if (read.kind === "signedOut") return <SessionRefresh next={`${routes.sellerBooks}/${id}`} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  redirect(withLocale(studioHref(read.draft.id), locale as Locale));
}
