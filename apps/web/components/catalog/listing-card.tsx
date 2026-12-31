import type { BookCondition, SearchItem } from "@binah/openapi-client";

import { Badge } from "@binah/ui/components/badge";
import { BookCover } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { listingHref } from "@/lib/search";
import { useFormat } from "@/lib/format";
import { CopyLanguage } from "./copy-language";

/** `ok` is reserved to the positive status « Neuf » (tokens.md); other conditions stay neutral. */
export const conditionTone = (condition: BookCondition) => (condition === "NEW" ? "bg-ok-soft text-ok" : "bg-mist text-ink-2");

/** The classes of each layout, written out in full so Tailwind sees them. */
const LAYOUT = {
  responsive: {
    link: "grid-cols-[58px_minmax(0,1fr)_auto] items-center gap-3.5 py-3 desktop:grid-cols-1 desktop:items-start desktop:gap-3 desktop:py-0",
    title: "text-xl desktop:text-lg",
    rowOnly: "desktop:hidden",
    tileOnly: "hidden desktop:inline-block",
    tileFlex: "hidden desktop:flex",
  },
  tile: { link: "grid-cols-1 items-start gap-3", title: "text-lg", rowOnly: "hidden", tileOnly: "inline-block", tileFlex: "flex" },
} as const;

/** A copy of a shop's shelf, or a kept copy whose shop may be withheld (`store: null`). */
type CardItem = Omit<SearchItem, "store"> & { store: SearchItem["store"] | null };

/**
 * One copy in stock, naming its own shop and where it is (rule P5; « shop · district », story
 * 06-02). A shop's page and « Mon étagère » only: the search, the home and « Du même rayon »
 * show one card per book (`BookCard`, story 04-10). Desktop: a tile of the `Recherche` grid (cover, title, author, the place, then the
 * price). Mobile: a row of `Recherche-resultats-mobile` (cover | title, author, the place,
 * condition | price). One element, two layouts.
 *
 * The picture is the seller's photo of this copy when there is one (« Photo de
 * l'exemplaire », as on the board), else the edition's cover its seller kept (story 15-01: named
 * « Couverture de « titre » », never « Photo de l'exemplaire »), else the generated cover.
 * On the desktop tile only a new copy carries a condition tag (« Neuf », board), beside
 * its price rather than over the cover, where it hid the generated cover's title.
 * On the mobile row the 58 px picture has no room for the photo label: a short « Photo »
 * chip sits beside the condition instead.
 *
 * `tile`: the desktop tile at every width, for a rail, where a row
 * has no room.
 *
 * `soldOut` (a kept copy on « Mon étagère », story 06-06): the picture greyed and dimmed as on
 * board Favoris (`.out`), « Plus en stock » over it (desktop) or in place of the condition
 * (mobile); it still opens its page. `actionSpace`: the mobile row leaves room on its right for
 * a button laid over the card (the shelf's heart), which a link cannot hold. A kept copy whose
 * shop is no longer approved (story 03-01) comes with no shop: the card then names none.
 * `withdrawn` (story 04-06, decided by the human on 02/12/2026): its shop withdrew it; dimmed the
 * same way with « Plus disponible », and no link: there is no page to buy it from.
 * `droppedFromXaf` (a kept copy whose price dropped, story 11-06): its old price struck through
 * beside the new one, and « Prix en baisse » (over the picture on a tile, as on board Favoris,
 * « Prix en baisse · −1 000 F »; a badge in place of the condition on a phone's row). Ignored
 * on a copy sold out or withdrawn, or when the price is no longer below it.
 * `language` (a kept copy, story 15-15): said under the author, only when it is not the page's.
 */
export function ListingCard({
  item,
  layout = "responsive",
  soldOut: outOfStock = false,
  withdrawn = false,
  actionSpace = false,
  droppedFromXaf = null,
  language,
}: {
  item: CardItem;
  layout?: keyof typeof LAYOUT;
  soldOut?: boolean;
  withdrawn?: boolean;
  actionSpace?: boolean;
  droppedFromXaf?: number | null;
  language?: string | null;
}) {
  const format = useFormat();
  const soldOut = outOfStock || withdrawn;
  const l = LAYOUT[layout];
  const t = useTranslations("book");
  const tCard = useTranslations("search.card");
  const condition = t(`conditions.${item.condition satisfies BookCondition}`);
  const photo = item.photoUrl ? { src: item.photoUrl, alt: item.photoIsCover ? tCard("coverAlt", { title: item.book.title }) : tCard("photoAlt") } : undefined;
  // The edition's cover a seller kept (story 15-01, review P2-4) shows the book, not this copy: never « Photo de l’exemplaire ».
  const copyPhoto = photo !== undefined && !item.photoIsCover;
  const outLabel = withdrawn ? tCard("unavailable") : tCard("soldOut");
  const droppedFrom = !soldOut && droppedFromXaf !== null && droppedFromXaf > item.priceXaf ? droppedFromXaf : null;
  /** The old price struck through, said as « au lieu de 9 000 F » (a strike is not read aloud). */
  const struck =
    droppedFrom === null ? null : (
      <s data-slot="dropped-from" className="font-mono text-xs whitespace-nowrap text-muted">
        <span className="sr-only">{tCard("was")} </span>
        {format.price(droppedFrom)}
      </s>
    );
  const body = (
    <>
      <div className="relative">
        <BookCover
          title={item.book.title}
          // A tag over the cover's foot (« Plus en stock », « Prix en baisse ») hides the drawn
          // cover's author line, named right under the cover anyway: no half-covered letters.
          author={soldOut || droppedFrom !== null ? undefined : item.book.author}
          photo={photo}
          className={cn("transition-transform duration-200 group-hover:-translate-y-0.5", soldOut && "opacity-55 grayscale")}
        />
        {soldOut ? (
          <span
            data-slot="sold-out-tag"
            className={`absolute inset-x-2 bottom-2 z-10 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-paper glass-dark ${l.tileOnly}`}
          >
            {outLabel}
          </span>
        ) : droppedFrom !== null ? (
          <span
            data-slot="price-drop-tag"
            className={`absolute inset-x-2 bottom-2 z-10 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-ink glass-panel ${l.tileOnly}`}
          >
            {tCard("priceDropBy", { amount: format.price(droppedFrom - item.priceXaf) })}
          </span>
        ) : copyPhoto ? (
          <span
            data-slot="photo-tag"
            className={`absolute bottom-2 left-2 z-10 rounded-full px-2.5 py-0.5 text-xs text-paper glass-dark ${l.tileOnly}`}
          >
            {tCard("photoTag")}
          </span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className={`truncate font-serif leading-tight text-ink ${l.title}`}>{item.book.title}</p>
        <p className="mt-0.5 truncate text-sm text-muted">{item.book.author}</p>
        {language && language !== format.locale ? <CopyLanguage language={language} className="mt-0.5 block truncate text-[13px] text-ink-2" /> : null}
        {/* The place: one line on a tile, wrapping on a phone's row rather than cut. */}
        {item.store ? (
          <p data-slot="listing-place" className={`mt-0.5 text-[13px] text-ink-2 ${layout === "tile" ? "truncate" : "desktop:truncate"}`}>
            {item.store.name} · {item.store.district}
          </p>
        ) : null}
        <p className={`mt-1.5 flex gap-1.5 ${l.rowOnly}`}>
          {soldOut ? (
            <span data-slot="sold-out-chip" className="rounded-full bg-ink px-2.5 py-0.5 text-xs text-paper">
              {outLabel}
            </span>
          ) : droppedFrom !== null ? (
            <Badge data-slot="price-drop-chip" variant="outline" className="h-auto rounded-full px-2.5 py-0.5 text-ink">
              {tCard("priceDrop")}
            </Badge>
          ) : (
            <span className={`rounded-full px-2.5 py-0.5 text-xs ${conditionTone(item.condition)}`}>{condition}</span>
          )}
          {copyPhoto ? (
            <span data-slot="photo-chip" className="rounded-full bg-mist px-2.5 py-0.5 text-xs text-ink-2">
              {tCard("photoChip")}
            </span>
          ) : null}
        </p>
        <p className={`mt-1.5 items-baseline gap-2 ${l.tileFlex}`}>
          <span className={cn("shrink-0 font-mono text-sm whitespace-nowrap", soldOut ? "text-muted" : "text-ink")}>{format.price(item.priceXaf)}</span>
          {struck}
          {item.condition === "NEW" && !soldOut ? (
            <span data-slot="new-tag" className={`rounded-full px-2 py-px text-xs ${conditionTone(item.condition)}`}>
              {condition}
            </span>
          ) : null}
        </p>
      </div>
      {struck === null ? (
        <span className={cn("font-mono text-sm whitespace-nowrap", soldOut ? "text-muted" : "text-ink", l.rowOnly)}>{format.price(item.priceXaf)}</span>
      ) : (
        <span className={cn("flex flex-col items-end gap-0.5", l.rowOnly)}>
          <span className="font-mono text-sm whitespace-nowrap text-ink">{format.price(item.priceXaf)}</span>
          {struck}
        </span>
      )}
    </>
  );
  const className = cn("group grid rounded-sm", l.link, actionSpace && "pr-12 desktop:pr-0");
  if (withdrawn)
    return (
      <div data-sold-out data-withdrawn className={className}>
        {body}
      </div>
    );
  return (
    <Link href={listingHref(item.book.slug, item.listingId)} data-sold-out={soldOut || undefined} className={cn(className, focusRing)}>
      {body}
    </Link>
  );
}
