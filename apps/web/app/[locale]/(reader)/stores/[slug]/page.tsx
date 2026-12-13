import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { JsonLd } from "@/components/seo/json-ld";
import { ClientMessages } from "@/components/shell/client-messages";
import { StorePage as StoreView } from "@/components/stores/store-page";
import { visitorApi } from "@/lib/api";
import { NO_SEARCH_FILTERS, shopCopies } from "@/lib/search";
import { DEFAULT_LOCALE, isLocale, type Locale } from "@/lib/locale";
import { localeAlternates, localeUrl, plainDescription, storeJsonLd } from "@/lib/seo";
import { cityNames, getStore } from "@/lib/shops";
import { storeHref } from "@/lib/stores";

/** Once per request: the metadata and the page both ask, in the page's language (story 12-06: the shop's words translated). */
const storeOf = cache((slug: string, locale: Locale) => getStore(slug, undefined, locale));

type Props = { params: Promise<{ slug: string; locale?: string }> };

const localeOf = (locale: string | undefined): Locale => (isLocale(locale) ? locale : DEFAULT_LOCALE);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale: segment } = await params;
  const locale = localeOf(segment);
  const store = await storeOf(slug, locale);
  if (!store) return {};
  const t = await getTranslations("stores.page");
  const cityName = await cityNames();
  const description = plainDescription(store.tagline?.value ?? t("metaDescription", { name: store.name, place: `${store.district}, ${cityName(store.city)}` }));
  // Story 14-06: the page in each language; no picture of its own to preview (a shop has no banner yet).
  return {
    title: store.name,
    description,
    alternates: localeAlternates(storeHref(store.slug), locale),
    openGraph: { type: "website", title: store.name, description, url: localeUrl(storeHref(store.slug), locale) },
  };
}

/**
 * A bookshop's page (stories 03-01, 03-05; boards Boutique and Boutique-mobile). Only an
 * approved shop answers; any other address is a real 404. Its copies come from the search's
 * shop filter: the first page is read here, the rest in the browser. A shop with none yet
 * still answers 200, with its empty shelf.
 */
export default async function StorePage({ params }: Props) {
  const { slug, locale } = await params;
  const store = await storeOf(slug, localeOf(locale));
  if (!store) notFound();
  // No copies: no search to run. The search down: the page still shows the shop, its shelf says so.
  const shelf =
    store.inStock === 0
      ? "empty"
      : await shopCopies(null, 1, await visitorApi(), { filters: { ...NO_SEARCH_FILTERS, store: store.slug } }).catch(() => null);
  const cityName = await cityNames();
  return (
    <ClientMessages segment="stores">
      {/* Structured data: a BookStore with what the page shows (story 14-06). */}
      <JsonLd data={storeJsonLd(store, localeUrl(storeHref(store.slug), localeOf(locale)), cityName(store.city))} />
      <StoreView store={store} cityName={cityName(store.city)} shelf={shelf} />
    </ClientMessages>
  );
}
