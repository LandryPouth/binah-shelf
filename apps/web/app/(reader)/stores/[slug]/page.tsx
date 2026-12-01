import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { ClientMessages } from "@/components/shell/client-messages";
import { StorePage as StoreView } from "@/components/stores/store-page";
import { visitorApi } from "@/lib/api";
import { NO_SEARCH_FILTERS, searchListings } from "@/lib/search";
import { cityNames, getStore } from "@/lib/shops";

/** Once per request: the metadata and the page both ask. */
const storeOf = cache((slug: string) => getStore(slug));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await storeOf((await params).slug);
  if (!store) return {};
  const t = await getTranslations("stores.page");
  const cityName = await cityNames();
  return {
    title: store.name,
    description: store.tagline ?? t("metaDescription", { name: store.name, place: `${store.district}, ${cityName(store.city)}` }),
  };
}

/**
 * A bookshop's page (stories 03-01, 03-05; boards Boutique and Boutique-mobile). Only an
 * approved shop answers; any other address is a real 404. Its copies come from the search's
 * shop filter: the first page is read here, the rest in the browser. A shop with none yet
 * still answers 200, with its empty shelf.
 */
export default async function StorePage({ params }: Props) {
  const store = await storeOf((await params).slug);
  if (!store) notFound();
  // No copies: no search to run. The search down: the page still shows the shop, its shelf says so.
  const shelf =
    store.inStock === 0
      ? "empty"
      : await searchListings(null, 1, await visitorApi(), { filters: { ...NO_SEARCH_FILTERS, store: store.slug } }).catch(() => null);
  const cityName = await cityNames();
  return (
    <ClientMessages segment="stores">
      <StoreView store={store} cityName={cityName(store.city)} shelf={shelf} />
    </ClientMessages>
  );
}
