import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { isLegalDocument } from "@/components/legal/documents";
import { LegalPage } from "@/components/legal/legal-page";
import { pageAlternates } from "@/lib/seo";

type Params = { params: Promise<{ document: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { document } = await params;
  if (!isLegalDocument(document)) return {};
  const t = await getTranslations("legal");
  return {
    // check-messages-ignore: LegalDocument names the four groups of `legal` (documents.ts)
    title: `${t(`${document}.title`)} · Binah Shelf`,
    // check-messages-ignore: LegalDocument names the four groups of `legal` (documents.ts)
    description: t(`${document}.lead`),
    ...(await pageAlternates(`/legal/${document}`)),
  };
}

/** `/legal/terms`, `/legal/privacy`, `/legal/notice`, `/legal/cookies` (story 13-03): public and indexed. */
export default async function LegalRoute({ params }: Params) {
  const { document } = await params;
  if (!isLegalDocument(document)) notFound();
  return <LegalPage document={document} />;
}
