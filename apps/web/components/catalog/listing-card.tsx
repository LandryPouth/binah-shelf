import type { BookCondition, SearchItem } from "@binah/openapi-client";
import { formatXaf } from "@binah/shared";
import { BookCover } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { listingHref } from "@/lib/search";

/** `ok` is reserved to the positive status « Neuf » (tokens.md); other conditions stay neutral. */
const conditionTone = (condition: BookCondition) => (condition === "NEW" ? "bg-ok-soft text-ok" : "bg-mist text-ink-2");

/**
 * One copy in stock, naming its own shop (rule P5). Desktop: a tile of the `Recherche`
 * grid (cover, title, author, price and shop). Mobile: a row of `Recherche-resultats-mobile`
 * (cover | title, « author · shop », condition | price). One element, two layouts.
 *
 * The picture is the seller's photo of this copy when there is one (« Photo de
 * l'exemplaire », as on the board), else the generated cover: results mix both.
 * On the desktop tile only a new copy carries a condition tag (« Neuf », board), beside
 * its price rather than over the cover, where it hid the generated cover's title.
 * On the mobile row the 58 px picture has no room for the photo label: a short « Photo »
 * chip sits beside the condition instead.
 */
export function ListingCard({ item }: { item: SearchItem }) {
  const t = useTranslations("book");
  const tCard = useTranslations("search.card");
  const condition = t(`conditions.${item.condition satisfies BookCondition}`);
  const photo = item.photoUrl ? { src: item.photoUrl, alt: tCard("photoAlt") } : undefined;
  return (
    <Link
      href={listingHref(item.book.slug, item.listingId)}
      className={`group grid grid-cols-[58px_minmax(0,1fr)_auto] items-center gap-3.5 rounded-sm py-3 desktop:grid-cols-1 desktop:items-start desktop:gap-3 desktop:py-0 ${focusRing}`}
    >
      <div className="relative">
        <BookCover
          title={item.book.title}
          author={item.book.author}
          photo={photo}
          className="transition-transform duration-200 group-hover:-translate-y-0.5"
        />
        {photo ? (
          <span
            data-slot="photo-tag"
            className="absolute bottom-2 left-2 hidden rounded-full px-2.5 py-0.5 text-xs text-paper glass-dark desktop:inline-block"
          >
            {tCard("photoTag")}
          </span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className="truncate font-serif text-xl leading-tight text-ink desktop:text-lg">{item.book.title}</p>
        <p className="mt-0.5 truncate text-sm text-muted">
          {item.book.author}
          <span className="desktop:hidden"> · {item.store.name}</span>
        </p>
        <p className="mt-1.5 flex gap-1.5 desktop:hidden">
          <span className={`rounded-full px-2.5 py-0.5 text-xs ${conditionTone(item.condition)}`}>{condition}</span>
          {photo ? (
            <span data-slot="photo-chip" className="rounded-full bg-mist px-2.5 py-0.5 text-xs text-ink-2">
              {tCard("photoChip")}
            </span>
          ) : null}
        </p>
        <p className="mt-1.5 hidden items-baseline justify-between gap-2 desktop:flex">
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-sm text-ink">{formatXaf(item.priceXaf)}</span>
            {item.condition === "NEW" ? (
              <span data-slot="new-tag" className={`rounded-full px-2 py-px text-xs ${conditionTone(item.condition)}`}>
                {condition}
              </span>
            ) : null}
          </span>
          <span className="truncate text-xs text-muted">{item.store.name}</span>
        </p>
      </div>
      <span className="font-mono text-sm text-ink desktop:hidden">{formatXaf(item.priceXaf)}</span>
    </Link>
  );
}
