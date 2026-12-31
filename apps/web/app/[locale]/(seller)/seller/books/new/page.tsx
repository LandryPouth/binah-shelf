import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SessionRefresh } from "@/components/auth/session-refresh";
import { TermsPending } from "@/components/legal/terms-pending";
import { DraftUnavailable } from "@/components/seller/studio/draft-unavailable";
import { visitorApi } from "@/lib/api";
import { type Locale, withLocale } from "@/lib/locale";
import { routes, studioHref } from "@/lib/navigation";
import { putOnSalePrefill } from "@/lib/requests";
import { prefillDraft, startDraft } from "@/lib/seller-drafts-server";
import { awaitsTerms } from "@/lib/terms-page";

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
 * Stories 11-05, 11-09: « Je l'ai » of a request opens it filled with the book, a price and a
 * condition, and the request it answers (`?request=&title=&author=&price=&condition=`,
 * `putOnSalePrefill`): saved into the new draft; its publish answers the request.
 */
export default async function NewBookPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await awaitsTerms("seller")) return <TermsPending />;
  const { locale } = await params;
  const prefill = putOnSalePrefill(await searchParams);
  const api = await visitorApi();
  const read = await startDraft(api);
  if (read.kind === "signedOut") return <SessionRefresh next={routes.sellerBookNew} />;
  if (read.kind !== "draft") return <DraftUnavailable kind={read.kind} />;
  const draft = prefill ? await prefillDraft(api, read.draft, prefill) : read.draft;
  redirect(withLocale(studioHref(draft.id), locale as Locale));
}
