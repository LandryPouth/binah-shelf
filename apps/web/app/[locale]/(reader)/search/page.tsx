import type { SearchResults } from "@binah/openapi-client";
import { EmptyState, fullPageHeight } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "@/lib/locale";
import { SearchListings } from "@/components/catalog/search-listings";
import { SearchError } from "@/components/catalog/search-error";
import { RayonChips } from "@/components/search/rayon-chips";
import { FilterRailHead, SearchFilterColumn, SearchFilterDrawer, SortMenu } from "@/components/search/search-filters";
import { ClientMessages } from "@/components/shell/client-messages";
import { routes } from "@/lib/navigation";
import { visitorApi } from "@/lib/api";
import { SEARCH_RULES } from "@binah/shared";
import {
  hasSearchFilter,
  lastSearchPage,
  readSearchAddress,
  type PageLanguage,
  type SearchAddress,
  searchAddressHref,
  searchListings,
  searchPageHref,
  withoutFilters,
} from "@/lib/search";
import { SearchIdle } from "./idle";
import { Suspense } from "react";
import { DiscoverShelves } from "@/components/search/discover-shelves";
import { ShelvesLoading } from "@/components/search/shelves";
import { RecentShelves } from "@/components/search/recent-shelves";
import { getDiscover } from "@/lib/discover";
import type { Metadata } from "next";
import { pageAlternates } from "@/lib/seo";
import { LinkOrSearch } from "@/components/search/search-drawer-trigger";

type Props = { params?: Promise<{ locale?: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

/** The page's language, sent to the search (story 15-03): at an equal match, its books first. */
const pageLanguage = (locale: string | undefined): PageLanguage => (isLocale(locale) ? locale : DEFAULT_LOCALE);

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Canonical and hreflang alternates (story 12-03); the title is the layout's. */
export function generateMetadata(): Promise<Metadata> {
  return pageAlternates(routes.search);
}

export default async function SearchPage({ params: route, searchParams }: Props) {
  const params = await searchParams;
  // The API's bounds (`INVALID_QUERY`, `INVALID_FILTER`, page cap), shared: out of them, a value
  // is dropped; with neither words nor a filter left, the page stays the search's start.
  const address = readSearchAddress(params);
  if (address.q === null && !hasSearchFilter(address)) {
    const lang = pageLanguage((await route)?.locale);
    // Under the chips (story 16-03): the shelves of this browser's recent searches, drawn in the
    // browser with the search's words, then the server's, streamed in: the page does not wait.
    return (
      <SearchIdle
        shelves={
          <>
            <ClientMessages segment="search">
              <RecentShelves />
            </ClientMessages>
            <Suspense fallback={<ShelvesLoading />}>
              <DiscoverShelves answer={getDiscover(lang)} />
            </Suspense>
          </>
        }
      />
    );
  }
  const page = Math.min(Math.max(Number.parseInt(first(params.page) ?? "1", 10) || 1, 1), SEARCH_RULES.maxPage);

  let results: SearchResults;
  try {
    results = await searchListings(address.q, page, await visitorApi(), { filters: address, lang: pageLanguage((await route)?.locale) });
  } catch {
    return <SearchError />;
  }
  if (results.total === 0 && address.q !== null && !hasSearchFilter(address)) return <NoResults query={address.q} />;
  if (results.total > 0 && results.items.length === 0) return <PastLastPage results={results} address={address} />;
  return <Results results={results} address={address} />;
}

/** A page number past the last one (an old link, a typed URL): say so and lead back to page 1. */
function PastLastPage({ results, address }: { results: SearchResults; address: SearchAddress }) {
  const t = useTranslations("search");
  const pages = lastSearchPage(results);
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      label={t("pastLast.label")}
      title={t("pastLast.title", { pages, query: address.q ?? t("titleFiltered") })}
      description={t("pastLast.description")}
      actions={[{ href: searchPageHref(address, 1), label: t("pastLast.action"), variant: "ink" }]}
    />
  );
}

function NoResults({ query }: { query: string }) {
  const t = useTranslations("search.empty");
  return (
    <EmptyState
      linkAs={LinkOrSearch}
      level={1}
      label={t("label")}
      title={t("title", { query })}
      description={t("description")}
      actions={[{ href: routes.search, label: t("action"), variant: "ink" }]}
    />
  );
}

/**
 * The results (approved design « Le relevé du rayon », story 06-02). On a computer: the nav and
 * one band — the filters' head (count, « Tout effacer », the filters in force) beside the
 * results' head (title, count, order, rayons) — read as one surface, bare at rest and one glass
 * once scrolled (`html[data-scrolled]`); under it the filters' column in its own scroll, then the
 * books. Going down, the nav steps aside and the band and column slide up with it
 * (`html[data-bars-hidden]`, the shell's `useBars`). On a phone: the title scrolls away, the
 * rayons hold, and the dock's « Filtres » pill opens the drawer. When the filters leave nothing:
 * the empty state that clears them, as tall as the screen.
 */
function Results({ results, address }: { results: SearchResults; address: SearchAddress }) {
  const t = useTranslations("search");
  const { total, shops } = results;
  const query = address.q;
  const title = query
    ? t.rich("title", { query, q: (chunks) => <em className="text-ink italic">{chunks}</em> })
    : address.rayon
      ? t(`filters.rayonNames.${address.rayon}`)
      : t("titleFiltered");
  const href = searchAddressHref(address);
  return (
    // On a phone, room at the end for the dock over the tab bar. With nothing to show, the page is
    // the screen's height (the formula of a page-level state), the empty state taking what is left.
    <section className={cn("flex w-full flex-col pb-[88px] desktop:pb-0", total === 0 && fullPageHeight)}>
      <ClientMessages segment="search">
        {/* A phone's head: it scrolls away, the rayons below hold. */}
        <header data-slot="search-phone-head" className="pb-1 desktop:hidden">
          <Link href={routes.search} className="text-sm text-muted hover:text-ink">
            {t("back")}
          </Link>
          <h1 className="mt-2.5 font-serif text-[32px] leading-[1.05] tracking-[-0.012em] text-ink">{title}</h1>
          <p className="mt-1.5 text-[13.5px] text-muted">{t("countMobile", { total, shops })}</p>
        </header>
        {/* The band: full width (its fill and border drawn by `before:` from edge to edge), held under
            the nav and slid up with it by the same translate on the same curve, never by `top`. */}
        <div
          data-slot="search-band"
          className={cn(
            "sticky top-15 z-40 transition-[translate] duration-300 ease-out motion-reduce:transition-none desktop:top-[70px]",
            // The nav back on a focus inside it: the band stays under it, not behind it.
            "[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:-translate-y-[60px] desktop:[html[data-bars-hidden]:not(:has([data-slot=top-nav]:focus-within))_&]:-translate-y-[70px]",
            "before:absolute before:inset-y-0 before:left-[calc(50%-50vw)] before:w-screen before:border-b before:border-line before:bg-paper before:transition-[background-color,box-shadow] before:duration-300",
            "[html[data-scrolled]_&]:before:border-transparent [html[data-scrolled]_&]:before:glass-bar",
          )}
        >
          {/* `z-1`: the current rayon's line paints over the band's border, which it lies on. */}
          <div className="relative z-1 mx-auto max-w-6xl desktop:grid desktop:h-[calc(7rem+1px)] desktop:grid-cols-[240px_minmax(0,1fr)]">
            <FilterRailHead address={address} facets={results.facets} />
            <div className="flex min-w-0 flex-col justify-end desktop:pl-9">
              <div className="hidden min-w-0 items-baseline gap-5 desktop:flex">
                <h1 className="min-w-0 truncate font-serif text-4xl leading-[1.05] tracking-[-0.012em] text-ink">{title}</h1>
                <p className="ml-auto text-[13px] whitespace-nowrap text-muted">
                  {t.rich("count", { total, shops, strong: (chunks) => <strong className="font-medium text-ink">{chunks}</strong> })}
                </p>
                <SortMenu address={address} />
              </div>
              <div className="desktop:mt-3">
                <RayonChips address={address} counts={results.facets?.rayons ?? []} />
              </div>
            </div>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col desktop:grid desktop:grid-cols-[240px_minmax(0,1fr)]">
          {/* Keyed by the address: a new filter starts the column and the drawer again from it. */}
          <SearchFilterColumn key={`column|${href}`} address={address} facets={results.facets} />
          <SearchFilterDrawer key={`drawer|${href}`} address={address} total={total} facets={results.facets} />
          <div className="flex min-w-0 flex-1 flex-col desktop:pt-2 desktop:pl-9">
            {total === 0 ? (
              <FilteredEmpty address={address} />
            ) : (
              <>
                {results.page > 1 ? (
                  <Link href={searchPageHref(address, results.page - 1)} className="mt-4 inline-block text-sm text-muted hover:text-ink">
                    {t("earlier")}
                  </Link>
                ) : null}
                {/* Keyed: a link that changes only the words, a filter or `page` keeps this page
                    mounted, and the grid must start again from the new results, not keep the pages already loaded. */}
                <SearchListings key={`${href}|${results.page}`} initial={results} address={address} />
              </>
            )}
          </div>
        </div>
      </ClientMessages>
    </section>
  );
}

/**
 * The filters leave nothing: say so, and clear them back to the query's own results. It fills
 * the rest of the screen (the section is the screen's height), its words at the foot, as a
 * page-level state does.
 */
function FilteredEmpty({ address }: { address: SearchAddress }) {
  const t = useTranslations("search.filters.empty");
  return (
    <div data-slot="search-filtered-empty" className="mt-6 flex flex-1 flex-col">
      <EmptyState
        linkAs={Link}
        className="flex flex-1 flex-col justify-end"
        label={t("label")}
        title={t("title")}
        description={t("description")}
        actions={[{ href: searchAddressHref(withoutFilters(address)), label: t("action"), variant: "ink" }]}
      />
    </div>
  );
}
