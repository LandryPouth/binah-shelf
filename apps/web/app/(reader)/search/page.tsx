import type { SearchResults } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SearchListings } from "@/components/catalog/search-listings";
import { SearchError } from "@/components/catalog/search-error";
import { ClientMessages } from "@/components/shell/client-messages";
import { PlaceholderPage } from "@/components/shell/placeholder-page";
import { routes } from "@/lib/navigation";
import { visitorApi } from "@/lib/api";
import { searchListings, searchPageHref } from "@/lib/search";

type Props = { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> };

/** Same bounds as the API (`INVALID_QUERY`): out of them, the page stays the search's start. */
const QUERY_MAX_LENGTH = 100;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function SearchPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = (first(params.q) ?? "").trim().replace(/\s+/g, " ");
  if (query.length === 0 || query.length > QUERY_MAX_LENGTH) return <PlaceholderPage page="search" />;
  const page = Math.min(Math.max(Number.parseInt(first(params.page) ?? "1", 10) || 1, 1), 1000);

  let results: SearchResults;
  try {
    results = await searchListings(query, page, await visitorApi());
  } catch {
    return <SearchError />;
  }
  if (results.total === 0) return <NoResults query={results.query} />;
  if (results.items.length === 0) return <PastLastPage results={results} />;
  return <Results results={results} />;
}

/** A page number past the last one (an old link, a typed URL): say so and lead back to page 1. */
function PastLastPage({ results }: { results: SearchResults }) {
  const t = useTranslations("search.pastLast");
  const pages = Math.ceil(results.total / results.pageSize);
  return (
    <EmptyState
      linkAs={Link}
      level={1}
      label={t("label")}
      title={t("title", { pages, query: results.query })}
      description={t("description")}
      actions={[{ href: searchPageHref(results.query, 1), label: t("action"), variant: "ink" }]}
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

function Results({ results }: { results: SearchResults }) {
  const t = useTranslations("search");
  const { query, total, books, shops } = results;
  return (
    <section className="mx-auto w-full max-w-6xl">
      <header>
        <Link href={routes.search} className="text-sm text-muted hover:text-ink desktop:hidden">
          {t("back")}
        </Link>
        <p className="hidden text-xs font-medium tracking-[0.14em] text-muted uppercase desktop:block">{t("eyebrow")}</p>
        <h1 className="mt-3.5 font-serif text-4xl leading-tight tracking-[-0.012em] text-ink desktop:text-5xl">
          {t.rich("title", { query, q: (chunks) => <em className="text-accent">{chunks}</em> })}
        </h1>
        <div className="mt-2 flex items-baseline justify-between gap-4 text-sm text-muted desktop:mt-8">
          <p className="hidden desktop:block">
            {t.rich("count", { books, total, shops, strong: (chunks) => <strong className="font-medium text-ink">{chunks}</strong> })}
          </p>
          <p className="desktop:hidden">{t("countMobile", { total, shops })}</p>
          <p className="hidden desktop:block">{t("inStockOnly")}</p>
        </div>
      </header>
      {results.page > 1 ? (
        <Link href={searchPageHref(query, results.page - 1)} className="mt-4 inline-block text-sm text-muted hover:text-ink">
          {t("earlier")}
        </Link>
      ) : null}
      <ClientMessages segment="search">
        {/* Keyed: a link that changes only `q` or `page` keeps this page mounted, and the
            grid must start again from the new results, not keep the pages already loaded. */}
        <SearchListings key={`${query}|${results.page}`} initial={results} />
      </ClientMessages>
    </section>
  );
}
