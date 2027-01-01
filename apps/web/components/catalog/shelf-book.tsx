import type { BookCard } from "@binah/openapi-client";
import { BookCover } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useFormat } from "@/lib/format";
import { realCover } from "@/lib/kept-covers";
import { bookHref } from "@/lib/search";

/** The place of a book without a real cover (drawn, or a copy's photo): a cover's usual proportions. */
export const coverPlace = "w-[calc(var(--cover)*2/3)]";

type Book = Pick<BookCard, "slug" | "title" | "author" | "photoUrl" | "photoIsCover" | "shopsCount" | "minPriceXaf">;

/** Real covers first, then the drawn ones, then the copies' photos; each group keeps its order. */
export const realCoversFirst = (a: Book, b: Book) => rank(a) - rank(b);
const rank = (book: Book) => (realCover(book) ? 0 : book.photoUrl ? 2 : 1);

/**
 * A book as it stands on a shelf (the search panel, the home's arrivals): its cover whole, all of them
 * `--cover` tall, then title, author and price. Inside a `group/books` row, the others step back while
 * one is under the mouse.
 */
export function ShelfBook({ book, onPick }: { book: Book; onPick?: () => void }) {
  const format = useFormat();
  const t = useTranslations("search.card");
  const cover = realCover(book);
  return (
    <Link
      href={bookHref(book.slug)}
      onClick={onPick}
      className={cn("group/book grid w-min rounded-sm text-ink no-underline transition-opacity duration-200 group-has-[a:hover]/books:opacity-60 hover:opacity-100!", focusRing)}
    >
      <span className="relative flex h-(--cover) items-end motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-(--ease-spring) motion-safe:group-hover/book:-translate-y-2">
        {cover ? (
          // A real cover: whole, at its own proportions.
          <img src={cover} alt="" loading="lazy" className="block h-(--cover) w-auto max-w-none rounded-l-cover-spine rounded-r-cover shadow-cover" />
        ) : (
          <BookCover title={book.title} author={book.author} photo={book.photoUrl ? { src: book.photoUrl, alt: "" } : undefined} className={coverPlace} />
        )}
      </span>
      <span className="mt-3 w-0 min-w-full truncate font-serif text-[15px] leading-tight group-hover/book:text-accent-strong">{book.title}</span>
      <span className="mt-0.5 w-0 min-w-full truncate text-sm text-muted desktop:text-[12.5px]">{book.author}</span>
      <span className="mt-1 w-0 min-w-full truncate text-[13px] text-ink">
        {book.shopsCount > 1 ? <span className="text-muted">{t("from")} </span> : null}
        {format.price(book.minPriceXaf)}
      </span>
    </Link>
  );
}
