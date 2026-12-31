import type { BookCard as Book } from "@binah/openapi-client";

import { Badge } from "@binah/ui/components/badge";
import { BookCover } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { bookHref } from "@/lib/search";
import { useFormat } from "@/lib/format";
import { LanguagesLine } from "./languages-line";
import { PublishedAs } from "./title-alias";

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

/**
 * One book in stock (story 04-10, décidé par le propriétaire le 05/12/2026: one card per book),
 * opening its page with every shop's offer (`/books/{slug}`, no `listing`). Desktop: a tile of
 * the `Recherche` grid (cover, title, author, then « 3 boutiques · dès 2 500 F »). Mobile: a row
 * of `Recherche-resultats-mobile` (cover | title, author, « 3 boutiques » | « dès 2 500 F »).
 * One shop: « 1 boutique · 2 500 F », without « dès ». The counts and the price are the API's,
 * over the copies that answer the words and the filters.
 *
 * The picture is the card's (story 15-01): the edition's cover, else the photo of the book's
 * cheapest copy, else the generated cover. Only a copy's photo is tagged « Photo de l'exemplaire ».
 *
 * `tile`: the desktop tile at every width, for a rail (the home's arrivals, « Du même rayon »).
 * `badge`: one badge's words, over the picture's top-left (story 16-03, the idle search page's
 * shelves); read after the author, so the link's name still starts with the title.
 * `language`: the search's language filter, which the book page then opens on (story 15-13).
 */
export function BookCard({ book, layout = "responsive", badge, language }: { book: Book; layout?: keyof typeof LAYOUT; badge?: string; language?: string | null }) {
  const format = useFormat();
  const l = LAYOUT[layout];
  const t = useTranslations("search.card");
  // The photo says nothing the title does not (review P3-4): alt="" and the tag out of the name,
  // so the link's accessible name starts with the book's title.
  const photo = book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined;
  // The edition's cover (story 15-01) is no photo of a copy: neither the tag nor the chip says so.
  const copyPhoto = photo !== undefined && !book.photoIsCover;
  const several = book.shopsCount > 1;
  const shops = t("shops", { count: book.shopsCount });
  const price = (
    <>
      {/* The space outside the word: an accessible name drops a space at the end of an element. */}
      {several ? (
        <>
          <span className="font-sans text-[12.5px] text-muted">{t("from")}</span>{" "}
        </>
      ) : null}
      {format.price(book.minPriceXaf)}
    </>
  );
  return (
    <Link href={bookHref(book.slug, language)} className={cn("group grid rounded-sm", l.link, focusRing)}>
      <div className="relative">
        <BookCover
          title={book.title}
          author={book.author}
          photo={photo}
          className="transition-transform duration-200 group-hover:-translate-y-0.5"
        />
        {badge ? (
          <Badge variant="glass" data-slot="book-badge" aria-hidden="true" className="absolute -top-2.5 left-2 z-10">
            {badge}
          </Badge>
        ) : null}
        {copyPhoto ? (
          <span data-slot="photo-tag" aria-hidden="true" className={`absolute bottom-2 left-2 rounded-full px-2.5 py-0.5 text-xs text-paper glass-dark ${l.tileOnly}`}>
            {t("photoTag")}
          </span>
        ) : null}
      </div>
      <div className="min-w-0">
        <p className={`truncate font-serif leading-tight text-ink ${l.title}`}>{book.title}</p>
        {/* Found by another title (story 15-03): the book keeps its own, the line says which one matched. */}
        {book.matchedAlias ? <PublishedAs alias={book.matchedAlias} className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-2" /> : null}
        <p className="mt-0.5 truncate text-sm text-muted">{book.author}</p>
        {badge ? <span className="sr-only">{badge}</span> : null}
        <p data-slot="book-offers" className={`mt-1.5 flex-wrap items-baseline gap-x-1.5 gap-y-0.5 ${l.tileFlex}`}>
          {/* Spaces between the parts, so the words read « 3 boutiques · dès 2 500 F », not run together. */}
          <span className="text-[12.5px] whitespace-nowrap text-ink-2">{shops}</span>{" "}
          <span aria-hidden="true" className="text-[12.5px] text-muted">
            ·
          </span>{" "}
          <span className="font-mono text-sm whitespace-nowrap text-ink">{price}</span>
        </p>
        <p className={`mt-0.5 text-[13px] text-ink-2 ${l.rowOnly}`}>{shops}</p>
        {/* Story 15-11: one card per book, all languages together. */}
        <LanguagesLine languages={book.languages} titleLanguage={book.titleLanguage} className="mt-0.5 block truncate text-[13px] text-muted" />
        {copyPhoto ? (
          <p className={`mt-1.5 ${l.rowOnly}`}>
            <span data-slot="photo-chip" className="rounded-full bg-mist px-2.5 py-0.5 text-xs text-ink-2">
              {t("photoChip")}
            </span>
          </p>
        ) : null}
      </div>
      <span className={cn("text-right font-mono text-sm whitespace-nowrap text-ink", l.rowOnly)}>
        {several ? (
          <>
            <span className="block font-sans text-[12.5px] text-muted">{t("from")}</span>{" "}
          </>
        ) : null}
        {format.price(book.minPriceXaf)}
      </span>
    </Link>
  );
}
