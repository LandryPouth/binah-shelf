import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SellPage } from "@/components/sell/sell-page";
import { getShopRateBps } from "@/lib/pricing-server";
import { pageAlternates } from "@/lib/seo";
import { routes } from "@/lib/navigation";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("sell");
  return { ...(await pageAlternates(routes.sell)), title: t("metaTitle"), description: t("metaDescription") };
}

/** « Vendre » (story 03-05): public, for anyone wondering whether to open a shop. */
export default async function SellRoute() {
  return <SellPage shopRateBps={await getShopRateBps()} />;
}
