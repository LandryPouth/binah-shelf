import type { HomeBook } from "@binah/openapi-client";
import { coverStyle } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { bookHref, SHELF_MIN_BOOKS } from "@/lib/home";

/** Spine heights, as a share of the shelf's height (the board's 330, 290, 240, 300, 225 px of 430). */
const HEIGHTS = ["h-[77%]", "h-[67%]", "h-[56%]", "h-[70%]", "h-[52%]", "h-[62%]"] as const;
const SHELF_HEIGHT = "h-[220px] desktop:h-[340px]";

/**
 * The hero shelf (board Main): up to 6 real books in stock stand as spines. Hover or
 * keyboard focus brings one out of the row with its title and « Voir le livre → », which
 * opens the book on its default copy. Pure CSS, so it works without JavaScript; with
 * `prefers-reduced-motion` the spine does not move (only `motion-safe:` lifts it).
 * Fewer than 3 books: no shelf, the same height kept free so the hero does not jump.
 */
export function HeroShelf({ books }: { books: HomeBook[] | null }) {
  const t = useTranslations("home.shelf");
  if (!books || books.length < SHELF_MIN_BOOKS) return <div aria-hidden="true" data-slot="shelf-room" className={cn("mt-11", SHELF_HEIGHT)} />;
  return (
    <div className="mt-11">
      <div className={cn("flex items-end gap-8", SHELF_HEIGHT)}>
      {/* The board's word drawn in ink lines beside the books (desktop: a phone has room for the books only). */}
      <svg aria-hidden="true" viewBox="0 0 860 430" className="hidden h-full w-auto shrink overflow-visible desktop:block">
        <text x="0" y="420" fontSize="380" strokeWidth="1.7" className="fill-paper stroke-ink font-serif">
          {t("word")}
        </text>
      </svg>
      <ul aria-label={t("label")} className="ml-auto flex h-full items-end gap-1.5 desktop:gap-2.5">
        {books.map((book, index) => {
          const look = coverStyle(book.title);
          // The bubble opens towards the page's middle, so it never leaves the screen.
          const side = index < books.length / 2 ? "left-0" : "right-0";
          return (
            <li key={book.slug} className="relative flex h-full items-end">
              <Link
                href={bookHref(book.slug)}
                data-slot="shelf-spine"
                className={cn(
                  "group relative flex w-11 items-center justify-center rounded-t-cover px-1 py-3 no-underline ring-[1.5px] ring-ink ring-inset desktop:w-14",
                  "motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:-translate-y-10 motion-safe:focus-visible:-translate-y-10",
                  look.surface,
                  look.text,
                  HEIGHTS[index % HEIGHTS.length],
                  focusRing,
                )}
              >
                <span
                  aria-hidden="true"
                  className="max-h-full truncate text-[11px] font-semibold tracking-[0.18em] uppercase [writing-mode:vertical-rl] rotate-180 desktop:text-[13px]"
                >
                  {book.title}
                </span>
                <span
                  data-slot="shelf-tip"
                  className={cn(
                    "pointer-events-none absolute bottom-full mb-3 w-[210px] rounded-tile px-4 py-3.5 text-left opacity-0 glass-panel desktop:w-[260px]",
                    "group-hover:opacity-100 group-focus-visible:opacity-100",
                    side,
                  )}
                >
                  <span className="block font-serif text-2xl leading-[1.05] text-ink">{book.title}</span>
                  <span className="mt-1 block text-[12.5px] text-muted">{book.author}</span>
                  <span className="mt-2.5 block text-[12.5px] font-semibold text-accent-strong">{t("open")}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      </div>
      <div aria-hidden="true" className="h-0.5 rounded-full bg-ink" />
      <div className="mt-3.5 flex items-center justify-between text-[13px] text-muted">
        <span className="hidden desktop:inline">{t("hint")}</span>
        <a href="#semaine" className={cn("inline-flex min-h-11 items-center gap-1.5 text-ink-2 no-underline desktop:min-h-0", focusRing)}>
          {t("scroll")}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M12 5v14M6 13l6 6 6-6" />
          </svg>
        </a>
      </div>
    </div>
  );
}
