import { EmptyState } from "@binah/ui/components/states";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { use } from "react";
import { SearchError } from "@/components/catalog/search-error";
import type { DiscoverAnswer } from "@/lib/discover";
import { routes } from "@/lib/navigation";
import { searchAddressHref, NO_SEARCH_FILTERS } from "@/lib/search";
import { Shelf } from "./shelves";

/**
 * The server's shelves of the idle search page (story 16-03): « Les plus demandés », then one
 * shelf per rayon with books in stock, « Tout voir → » to its rayon. Waits for `answer` (under a
 * Suspense whose fallback is `ShelvesLoading`). The API down: the search's error block, whose
 * « Réessayer » asks again; nothing in stock: the honest empty state, never a made-up book.
 */
export function DiscoverShelves({ answer }: { answer: Promise<DiscoverAnswer> }) {
  const result = use(answer);
  const t = useTranslations("search.discover");
  const tFilters = useTranslations("search.filters");
  if (!result.ok) return <SearchError level={2} />;
  const { popular, rayons } = result.data;
  if (popular.length === 0) {
    return (
      <EmptyState
        linkAs={Link}
        level={2}
        label={t("empty.label")}
        title={t("empty.title")}
        description={t("empty.description")}
        actions={[{ href: routes.sell, label: t("empty.action"), variant: "accent" }]}
        className="mt-10"
      />
    );
  }
  return (
    <>
      <Shelf title={t("popular")} books={popular} />
      {rayons.map(({ rayon, books }) => (
        <Shelf key={rayon} title={tFilters(`rayonNames.${rayon}`)} books={books} more={searchAddressHref({ ...NO_SEARCH_FILTERS, q: null, rayon })} />
      ))}
    </>
  );
}
