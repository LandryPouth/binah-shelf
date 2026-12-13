import type { BookCard as Book, DiscoverBook } from "@binah/openapi-client";
import { buttonVariants } from "@binah/ui/components/button";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { Skeleton } from "@binah/ui/components/skeleton";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { BookCard } from "@/components/catalog/book-card";
import { routes } from "@/lib/navigation";

/** Books in one row of a shelf on a computer. */
export const SHELF_ROW = 6;

/** The columns the end tile spans to close a row on a computer (written out for Tailwind). */
const CLOSE_ROW: Record<number, string> = {
  1: "desktop:col-span-1",
  2: "desktop:col-span-2",
  3: "desktop:col-span-3",
  4: "desktop:col-span-4",
  5: "desktop:col-span-5",
};

/** A phone's card width (~140 px) in the sideways row; a computer's grid column. */
// `relative`: a card's screen-reader words (`sr-only`, absolute) stay inside the scrolled row.
const ITEM = "relative w-[140px] flex-none desktop:w-auto";

/** A card of a shelf: the book, and its badge's words when it has one (story 16-03). */
export type ShelfBook = Book & { badge?: DiscoverBook["badge"] };

/**
 * One shelf of the idle search page (story 16-03): its title and « Tout voir → » to its search,
 * then its books as the ordinary `BookCard`, each with at most one badge. On a phone the row
 * scrolls sideways (a ScrollArea, its bar at the edge); on a computer it is a grid of 6 per row.
 * A row not full ends with a tile in its rhythm: « Tout voir » to the shelf's search, or, for a
 * shelf with nothing behind it (« Les plus demandés »), the invitation to sell: never an empty slot.
 */
export function Shelf({ title, books, more }: { title: string; books: ShelfBook[]; more?: string }) {
  const t = useTranslations("search.discover");
  const heading = useId();
  const short = books.length % SHELF_ROW;
  // A badge's words: « Très demandé », « Nouveau », « Dans 3 boutiques ».
  const badgeText = ({ badge, shopsCount }: ShelfBook) => (badge === "MANY_SHOPS" ? t("badges.MANY_SHOPS", { count: shopsCount }) : badge ? t(`badges.${badge}`) : undefined);
  return (
    <section aria-labelledby={heading} data-slot="shelf" className="mt-10 desktop:mt-14">
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b-2 border-ink pb-2.5 desktop:mb-6">
        <h2 id={heading} className="min-w-0 truncate font-serif text-2xl leading-tight text-ink desktop:text-[32px]">
          {title}
        </h2>
        {more ? (
          <Link
            href={more}
            aria-label={t("seeAllOf", { shelf: title })}
            className={cn("inline-flex min-h-11 shrink-0 items-center text-sm font-medium whitespace-nowrap text-ink no-underline desktop:min-h-0", focusRing)}
          >
            {t("seeAll")} →
          </Link>
        ) : null}
      </div>
      <ShelfRow label={t("shelf", { shelf: title })}>
        {books.map((book) => (
          <li key={book.slug} className={ITEM}>
            <BookCard book={book} layout="tile" badge={badgeText(book)} />
          </li>
        ))}
        {short > 0 ? (
          // `--span`: the columns it closes; its outline keeps one column's width, a cover's size.
          <li data-slot="shelf-end" className={cn(ITEM, CLOSE_ROW[SHELF_ROW - short])} style={{ "--span": SHELF_ROW - short } as React.CSSProperties}>
            {more ? <SeeAllTile href={more} title={title} /> : <SellTile />}
          </li>
        ) : null}
      </ShelfRow>
    </section>
  );
}

/**
 * The row: sideways on a phone (the ScrollArea, its bar at the component's edge), a grid of 6 on
 * a computer, where the area dissolves (`contents`, the viewport's inner box too).
 */
function ShelfRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="-mx-[18px] desktop:mx-0">
      <ScrollArea orientation="horizontal" className="desktop:contents" viewportClassName="desktop:contents desktop:[&>div]:contents!">
        <ul aria-label={label} className="flex gap-4 px-[18px] pt-3 pb-2 desktop:grid desktop:grid-cols-6 desktop:gap-x-6 desktop:gap-y-10 desktop:px-0 desktop:pb-0">
          {children}
        </ul>
      </ScrollArea>
    </div>
  );
}

/** The end of a short row: the place of the next books, outlined as a cover, and « Tout voir ». */
function SeeAllTile({ href, title }: { href: string; title: string }) {
  const t = useTranslations("search.discover");
  return (
    <Link href={href} aria-label={t("seeAllOf", { shelf: title })} className={cn("group flex h-full flex-col rounded-sm no-underline", focusRing)}>
      <span aria-hidden="true" className="flex aspect-[2/3] w-full items-center desktop:w-[calc((100%-(var(--span)-1)*1.5rem)/var(--span))] justify-center rounded-r-cover border-[1.5px] border-dashed border-muted text-sm font-medium text-ink group-hover:border-ink">
        {t("seeAll")} →
      </span>
    </Link>
  );
}

/** The end of « Les plus demandés » when it is short: the catalogue is small, sellers are invited. */
function SellTile() {
  const t = useTranslations("search.discover.sellTile");
  return (
    <div className="flex h-full flex-col">
      <div aria-hidden="true" className="aspect-[2/3] w-full desktop:w-[calc((100%-(var(--span)-1)*1.5rem)/var(--span))] rounded-r-cover border-[1.5px] border-dashed border-muted" />
      <p className="mt-3 font-serif text-lg leading-tight text-ink">{t("title")}</p>
      <Link href={routes.sell} className={buttonVariants({ variant: "ink", className: "mt-3 h-11 w-fit px-4 text-[13.5px] no-underline" })}>
        {t("action")}
      </Link>
    </div>
  );
}

/** While shelves load: rows of the same heights, drawn as placeholders, the chips already usable. */
export function ShelvesLoading({ rows = 2 }: { rows?: number }) {
  const t = useTranslations("search.discover");
  return (
    <output data-slot="shelves-loading" className="block">
      <span className="sr-only">{t("loading")}</span>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} aria-hidden="true" className="mt-10 desktop:mt-14">
          <div className="mb-4 border-b-2 border-mist pb-2.5 desktop:mb-6">
            <Skeleton className="h-7 w-48 rounded-full desktop:h-9" />
          </div>
          <div className="-mx-[18px] flex gap-4 overflow-hidden px-[18px] desktop:mx-0 desktop:grid desktop:grid-cols-6 desktop:gap-x-6 desktop:px-0">
            {Array.from({ length: SHELF_ROW }, (_, index) => (
              <div key={index} data-slot="placeholder" className={ITEM}>
                <Skeleton className="aspect-[2/3] rounded-r-cover" />
                <Skeleton className="mt-3 h-4 w-4/5 rounded-full" />
                <Skeleton className="mt-2 h-3 w-3/5 rounded-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </output>
  );
}
