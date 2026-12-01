import type { SearchResults } from "@binah/openapi-client";
import { EmptyState, fullPageHeight } from "@binah/ui/components/states";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SearchListings } from "@/components/catalog/search-listings";
import { SearchError } from "@/components/catalog/search-error";
import { RayonChips } from "@/components/search/rayon-chips";
import { ResultsHead } from "@/components/search/results-head";
import { ActiveFilterChips, SearchFilterColumn, SearchFilterDrawer, SortMenu } from "@/components/search/search-filters";
import { ClientMessages } from "@/components/shell/client-messages";
import { routes } from "@/lib/navigation";
import { visitorApi } from "@/lib/api";
import { SEARCH_RULES } from "@binah/shared";
import {
  hasSearchFilter,
  lastSearchPage,
  readSearchAddress,
  type SearchAddress,
  searchAddressHref,
  searchListings,
  searchPageHref,
  withoutFilters,
} from "@/lib/search";
import { SearchIdle } from "./idle";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams;
  // The API's bounds (`INVALID_QUERY`, `INVALID_FILTER`, page cap), shared: out of them, a value
  // is dropped; with neither words nor a filter left, the page stays the search's start.
  const address = readSearchAddress(params);
  if (address.q === null && !hasSearchFilter(address)) return <SearchIdle />;
  const page = Math.min(Math.max(Number.parseInt(first(params.page) ?? "1", 10) || 1, 1), SEARCH_RULES.maxPage);

  let results: SearchResults;
  try {
    results = await searchListings(address.q, page, await visitorApi(), { filters: address });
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
      linkAs={Link}
      level={1}
      label={t("label")}
      title={t("title", { query })}
      description={t("description")}
      actions={[{ href: routes.search, label: t("action"), variant: "ink" }]}
    />
  );
}

/**
 * The results (boards Recherche, Recherche-mobile). On a computer: the filters' column, which
 * scrolls on its own, beside a head (the title, the rayons, the counts, the order, the filters in
 * force) held under the nav while only the books scroll. On a phone: the title and the rayons,
 * the counts held under the nav, then the books, with the floating bar and its drawer. When the
 * filters leave nothing: the empty state that clears them, as tall as the screen.
 */
function Results({ results, address }: { results: SearchResults; address: SearchAddress }) {
  const t = useTranslations("search");
  const { total, books, shops } = results;
  const query = address.q;
  const title = query
    ? t.rich("title", { query, q: (chunks) => <em className="text-accent">{chunks}</em> })
    : address.rayon
      ? t(`filters.rayonNames.${address.rayon}`)
      : t("titleFiltered");
  const href = searchAddressHref(address);
  return (
    // On a phone, room at the end for the floating bar over the tab bar. On a computer the page's
    // top gutter is taken back: the column and the head start right under the nav, and hold there.
    // With nothing to show, the page is the screen's height (the formula of a page-level state), the empty state taking what is left.
    <section className={cn("mx-auto flex w-full max-w-6xl flex-col pb-[88px] desktop:-mt-12 desktop:pb-0", total === 0 && fullPageHeight)}>
      <ClientMessages segment="search">
        {/* A flex column on a phone, a grid on a computer: the column (its own scroll), then the
            results, whose head holds under the nav while only the books scroll. */}
        <div className="flex flex-1 flex-col desktop:grid desktop:grid-cols-[232px_minmax(0,1fr)] desktop:gap-x-10">
          {/* Keyed by the address: a new filter starts the column and the drawer again from it. */}
          <SearchFilterColumn key={`column|${href}`} address={address} facets={results.facets} />
          <SearchFilterDrawer key={`drawer|${href}`} address={address} total={total} facets={results.facets} />
          <div className="flex min-w-0 flex-1 flex-col desktop:pt-9">
            <ResultsHead
              head={
                <header>
                  <Link href={routes.search} className="text-sm text-muted hover:text-ink desktop:hidden">
                    {t("back")}
                  </Link>
                  <p className="hidden text-xs font-medium tracking-[0.14em] text-muted uppercase desktop:block">{t("eyebrow")}</p>
                  <h1 className="mt-3.5 font-serif text-4xl leading-tight tracking-[-0.012em] text-ink desktop:mt-2 desktop:text-5xl">{title}</h1>
                  <RayonChips address={address} counts={results.facets?.rayons ?? []} />
                </header>
              }
              bar={
                <>
                  <div className="flex min-h-9 items-center justify-between gap-4 text-sm text-muted desktop:mt-4">
                    <p className="hidden desktop:block">
                      {t.rich("count", { books, total, shops, strong: (chunks) => <strong className="font-medium text-ink">{chunks}</strong> })}
                    </p>
                    <p className="desktop:hidden">{t("countMobile", { total, shops })}</p>
                    <SortMenu address={address} />
                  </div>
                  <div className="hidden desktop:block">
                    <ActiveFilterChips address={address} facets={results.facets} />
                  </div>
                </>
              }
            />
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
