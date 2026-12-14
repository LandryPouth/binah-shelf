import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { visitorApi } from "@/lib/api";
import { type Locale, withLocale } from "@/lib/locale";
import { routes, studioHref } from "@/lib/navigation";
import { startDraft } from "@/lib/seller-drafts-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studio");
  return { title: t("titleNew") };
}

/**
 * `/seller/books/new` (story 04-02), « Ajouter un livre », now the studio's entry (story 15-06): a
 * draft is made on the server (`POST /v1/seller/drafts` with the visitor's cookies; the seller's
 * empty one, never typed in, is given again), then the page is the studio's. A shop not approved
 * leads to its application, as before. A suspended shop (story 10-03) reads its
 * suspension, never an offer to apply again (in `DraftUnavailable`).
 */
export default async function NewBookPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const read = await startDraft(await visitorApi());
  if (read.kind === "signedOut") return <SessionRefresh next={routes.sellerBookNew} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  redirect(withLocale(studioHref(read.draft.id), locale as Locale));
}
