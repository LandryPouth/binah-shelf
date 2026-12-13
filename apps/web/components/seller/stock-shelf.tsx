import type { MyListing, StockSummary } from "@binah/openapi-client";

import { Badge } from "@binah/ui/components/badge";
import { coverStyle } from "@binah/ui/components/book-cover";
import { ScrollArea } from "@binah/ui/components/scroll-area";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { eyebrowClass } from "@/components/home/section-head";
import { useFormat } from "@/lib/format";

/** The id of a copy's row in « Mes livres »: the target of its spine (story 05-05). */
export const bookRowId = (listingId: string) => `livre-${listingId}`;

/**
 * The spine's height, as the board draws it (`150 + (i × 31) % 60` px on a 230 px shelf): a share of
 * the shelf's room above the plank, so the 170 px phone shelf keeps the same rhythm. `index` is the
 * book's place in the whole list, so a book keeps its height whatever the filter.
 */
const spineHeight = (index: number) => `${Math.round(((150 + ((index * 31) % 60)) / 210) * 100)}%`;

/**
 * The eyebrow of « Mes livres » (board Vendeur-stock): « 412 exemplaires · 186 titres · valeur
 * 1 984 000 F », the published copies counted by the API (`GET /v1/seller/stock/summary`). Nothing
 * when the summary did not come: no total is computed here.
 */
export function StockTotals({ summary }: { summary: StockSummary | null }) {
  const format = useFormat();
  const t = useTranslations("stockShelf");
  if (!summary) return null;
  return (
    <p data-slot="stock-totals" className={cn(eyebrowClass, "mb-3")}>
      {t("totals", { copies: summary.copies, titles: summary.titles, value: format.price(summary.valueXaf) })}
    </p>
  );
}

/**
 * A spine's name for a screen reader: the book's title, and when another spine of the shelf bears
 * the same title, its condition — then its edition too, when the condition is shared (review P3-6).
 */
function useSpineName(shown: MyListing[]) {
  const tBook = useTranslations("book");
  const t = useTranslations("stockShelf");
  return (listing: MyListing) => {
    const same = shown.filter((other) => other.book.title === listing.book.title);
    if (same.length < 2) return listing.book.title;
    const condition = tBook(`conditions.${listing.condition}`);
    const edition = [listing.edition.publisher, listing.edition.publishedYear].filter(Boolean).join(" ");
    const sameCondition = same.filter((other) => other.condition === listing.condition).length > 1;
    return t("spineDetail", { title: listing.book.title, detail: sameCondition && edition ? `${condition}, ${edition}` : condition });
  };
}

/**
 * « Vos livres vus de profil » (story 05-05, board Vendeur-stock `.shelfview`): one spine per book
 * of the current filter, in list order, in its generated cover's colour (`coverStyle`), its
 * quantity on a glass badge — in the accent when « Stock bas », the spine dashed and dimmed when
 * « Épuisé », both read from the API's `stockState`. A spine links to its row. The shelf scrolls
 * sideways in its own `ScrollArea`; the page never does.
 *
 * The spine's look (colour, edge, the dimming of « Épuisé ») lives on an inner layer, so the badge
 * and the keyboard focus ring of the link stay at full strength (review P2-3).
 */
export function StockShelf({ items, shown }: { items: MyListing[]; shown: MyListing[] }) {
  const t = useTranslations("stockShelf");
  const spineName = useSpineName(shown);
  if (shown.length === 0) return null;
  const place = new Map(items.map((item, index) => [item.id, index]));
  return (
    <ScrollArea orientation="horizontal" className="mb-8 w-full">
      <ul
        data-slot="stock-shelf"
        aria-label={t("label")}
        className="flex h-[170px] w-max min-w-full items-end gap-1.25 border-b-12 border-ink px-3 pt-8 desktop:h-[230px]"
      >
        {shown.map((listing) => {
          const low = listing.stockState === "LOW";
          const out = listing.stockState === "SOLD_OUT";
          return (
            <li key={listing.id} className="flex h-full items-end">
              <Link
                href={`#${bookRowId(listing.id)}`}
                data-slot="shelf-spine"
                data-stock-state={listing.stockState}
                aria-label={t("spine", { title: spineName(listing), count: listing.quantity })}
                style={{ height: spineHeight(place.get(listing.id) ?? 0) }}
                className={cn("group/spine relative flex w-7.5 flex-none justify-center rounded-t-check no-underline desktop:w-10.5", focusRing)}
              >
                <span
                  aria-hidden="true"
                  data-slot="shelf-spine-body"
                  className={cn(
                    "absolute inset-0 rounded-t-check ring-[1.5px] ring-ink/50 ring-inset transition-shadow group-hover/spine:ring-2 group-hover/spine:ring-ink",
                    out ? "border-[1.5px] border-dashed border-muted bg-transparent opacity-35" : coverStyle(listing.book.title).surface,
                  )}
                />
                <Badge
                  aria-hidden="true"
                  data-slot="shelf-badge"
                  variant={low ? "default" : "glass"}
                  className={cn(
                    "absolute -top-7.5 h-6 min-w-6 rounded-full px-1.5 font-mono text-[11.5px] font-medium",
                    low && "bg-accent text-surface",
                  )}
                >
                  {listing.quantity}
                </Badge>
              </Link>
            </li>
          );
        })}
      </ul>
    </ScrollArea>
  );
}
