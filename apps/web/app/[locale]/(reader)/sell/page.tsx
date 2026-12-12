import { COMMISSION_RATE_PERCENT } from "@binah/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SellPage } from "@/components/sell/sell-page";
import { pageAlternates } from "@/lib/seo";
import { routes } from "@/lib/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sell");
  return { ...(await pageAlternates(routes.sell)), title: t("metaTitle"), description: t("metaDescription", { rate: COMMISSION_RATE_PERCENT }) };
}

/** « Vendre » (story 03-05): public, for anyone wondering whether to open a shop. */
export default function SellRoute() {
  return <SellPage />;
}
