import type { DraftSummary, MyListing, StockSummary } from "@binah/openapi-client";
import { EmptyState } from "@binah/ui/components/states";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { sectionTitleClass } from "@/components/home/section-head";
import { type BookFilter, chipsOf, filterHref, keeps } from "@/lib/my-books";
import { routes } from "@/lib/navigation";
import { BookRow, BookRowsHead } from "./book-row";
import { DraftsPanel } from "./drafts-panel";
import { StockCorrectionAside, StockCorrectionOverlay } from "./stock-correction";
import { LatestMovements, LatestMovementsLink } from "./stock-history";
import { StockShelf, StockTotals } from "./stock-shelf";

/** A chip of the board (`.chip`, `.chip.on`): a link here, the filter lives in the URL. */
const chip = cn(
  "inline-flex h-11 items-center rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap text-ink-2 no-underline ring-1 ring-line-strong ring-inset hover:bg-surface",
  "aria-[current=page]:bg-ink aria-[current=page]:text-paper aria-[current=page]:ring-0",
  focusRing,
);

/**
 * « Mes livres » (story 04-06; boards Vendeur-stock and Vendeur-stock-mobile, decided by the human
 * on 05/12): the head with « Ajouter un livre », the chips (the filter is `?filtre=`), the table of
 * the shop's copies, newest first (« Stock bas », « Épuisés », « Réservés » count from the shop's
 * `summary`, story 05-04), and the board's `lay2` right column (`data-slot="stock-panel"`):
 * « Corriger un stock » (story 05-01, inside the page's `StockCorrectionProvider`; over the page
 * below the wide layout), then « Derniers mouvements » (05-03: in the panel, or a link above the
 * table where the panel is hidden); the eyebrow's totals over the title and the shelf view under
 * the head (05-05: one spine per copy of the filter, each a link to its row). « Scanner » is Phase 2.
 * `readOnly` (a suspended shop, story 10-03): no « Ajouter un livre », no stock panel; rendered
 * outside the stock providers, the rows show their stock and title as plain text.
 */
export function MyBooks({
  items,
  filter,
  summary = null,
  drafts = [],
  draftsFailed = false,
  readOnly = false,
}: {
  items: MyListing[];
  filter: BookFilter;
  summary?: StockSummary | null;
  drafts?: DraftSummary[];
  /** The drafts could not be read: said under the head, never shown as « none » (review P3-6). */
  draftsFailed?: boolean;
  readOnly?: boolean;
}) {
  const t = useTranslations("myBooks");
  const shown = items.filter((item) => keeps(filter, item));
  // Story 15-06: the drafts of new copies go to « À compléter »; a change's draft marks its copy's row.
  const newDrafts = drafts.filter((draft) => draft.listingId === null);
  const changes = new Map(drafts.flatMap((draft) => (draft.listingId ? [[draft.listingId, draft.id] as const] : [])));
  const head = (
    <header className="flex flex-wrap items-end justify-between gap-5 pt-2 pb-7 desktop:pt-6">
      <div>
        <StockTotals summary={summary} />
        <h1 className={cn("text-ink", sectionTitleClass)}>{t("title")}</h1>
      </div>
      {readOnly ? null : (
        <Link
          href={routes.sellerBookNew}
          className={cn("inline-flex h-12 items-center rounded-full bg-accent px-6 text-[15px] font-medium text-paper no-underline hover:bg-accent-strong", focusRing)}
        >
          {t("add")}
        </Link>
      )}
    </header>
  );
  const draftsNotice = draftsFailed ? (
    <p role="status" data-slot="drafts-failed" className="mb-6 text-[13.5px] text-accent-strong">
      {t("drafts.failed")}
    </p>
  ) : null;
  // No copy yet: the head stays (« Mes livres », « Ajouter un livre »), the empty state under it (review P3-8).
  if (items.length === 0)
    return (
      <div data-slot="my-books">
        {head}
        {draftsNotice}
        {newDrafts.length ? <DraftsPanel drafts={newDrafts} /> : <EmptyState
          linkAs={Link}
          level={2}
          art="empty"
          label={t("empty.label")}
          title={t("empty.title")}
          description={t("empty.description")}
          actions={readOnly ? [] : [{ href: routes.sellerBookNew, label: t("empty.action"), variant: "ink" }]}
        />}
      </div>
    );
  return (
    <div data-slot="my-books">
      {head}
      {draftsNotice}
      <DraftsPanel drafts={newDrafts} />
      <StockShelf items={items} shown={shown} />
      <div className={cn("grid grid-cols-1 items-start gap-7 pb-16", !readOnly && "wide:grid-cols-[minmax(0,1.45fr)_minmax(0,0.95fr)] wide:gap-12")}>
        <section aria-label={t("tableLabel")} className="min-w-0">
          <nav aria-label={t("filtersLabel")} className="mb-4.5 flex flex-wrap gap-2">
            {chipsOf(items, filter, summary, newDrafts.length).map(({ filter: key, count }) => (
              <Link key={key} href={filterHref(routes.sellerBooks, key)} aria-current={key === filter ? "page" : undefined} className={chip}>
                {t(`filters.${key}`, { count })}
              </Link>
            ))}
          </nav>
          {readOnly ? null : <LatestMovementsLink />}
          <BookRowsHead />
          {shown.length ? (
            <ul aria-label={t("tableLabel")}>
              {shown.map((listing) => (
                <BookRow key={listing.id} listing={listing} pendingDraftId={changes.get(listing.id) ?? null} />
              ))}
            </ul>
          ) : filter === "brouillons" && newDrafts.length ? null : (
            <p className="py-8 text-[14.5px] text-ink-2">
              {t("emptyFilter")}{" "}
              <Link href={routes.sellerBooks} className={cn("rounded-sm text-accent underline-offset-4 hover:underline", focusRing)}>
                {t("showAll")}
              </Link>
            </p>
          )}
        </section>
        {/* The board's right column (`.aside.side`): « Corriger un stock » (05-01), then the movements (05-03). */}
        {readOnly ? null : (
          <aside data-slot="stock-panel" className="hidden self-stretch wide:block">
            <StockCorrectionAside>
              <LatestMovements />
            </StockCorrectionAside>
          </aside>
        )}
      </div>
      {readOnly ? null : <StockCorrectionOverlay />}
    </div>
  );
}
