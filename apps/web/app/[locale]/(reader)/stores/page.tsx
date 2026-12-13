import type { PublicStoreList } from "@binah/openapi-client";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SearchError } from "@/components/catalog/search-error";
import { StoresView } from "@/components/stores/stores-list";
import { visitorApi } from "@/lib/api";
import { DEFAULT_LOCALE, isLocale } from "@/lib/locale";
import { getStores, readStoresFilters } from "@/lib/stores";
import { pageAlternates } from "@/lib/seo";
import { routes } from "@/lib/navigation";

type Props = { params?: Promise<{ locale?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("stores.list");
  return { ...(await pageAlternates(routes.stores)), title: t("metaTitle"), description: t("metaDescription") };
}

/**
 * `/stores` (story 03-05): the approved shops, narrowed by the address's filters. A value the
 * API would refuse is dropped from an edited link, never sent. The API down: the error state,
 * whose retry asks again.
 */
export default async function StoresPage({ params, searchParams }: Props) {
  const filters = readStoresFilters(await searchParams);
  const locale = (await params)?.locale;
  let data: PublicStoreList;
  try {
    data = await getStores(filters, await visitorApi(), isLocale(locale) ? locale : DEFAULT_LOCALE);
  } catch {
    return <SearchError />;
  }
  return <StoresView filters={filters} data={data} />;
}
