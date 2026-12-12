import type { HomeBook } from "@binah/openapi-client";
import { coverStyle } from "@binah/ui/components/book-cover";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { bookHref, SHELF_MAX } from "@/lib/home";
import { routes } from "@/lib/navigation";
import { HomeError } from "./home-error";
import { placeholder } from "./placeholder";

/** Spine heights, as a share of the shelf's height (the board's 330, 290, 240, 300, 225 px of 430). */
const HEIGHTS = ["h-[77%]", "h-[67%]", "h-[56%]", "h-[70%]", "h-[52%]", "h-[62%]"] as const;
/**
 * On a phone the books stand tall (book proportions, not stubs) and rise behind the search
 * and the chips, which stay in front (the hero's words are `z-10`): the shelf's line stays
 * right under the chips, so the books and « Faites défiler » are on the first screen above
 * the dock (human's requests of 30/11/2026, free interpretation of the board on mobile). The
 * hero fills the phone's first screen and the books take the height left, 260 to 340 px.
 */
const SHELF_HEIGHT = "min-h-[260px] max-h-[340px] grow basis-0 desktop:h-[340px] desktop:max-h-none desktop:grow-0 desktop:basis-auto";
/** How far the phone's shelf rises behind the search and the chips (desktop: the board's 44 px gap). */
const RISE = "-mt-[120px] desktop:mt-11";
/**
 * A spine's size: 48 px wide on a phone, the row spread from gutter to gutter. On a phone a
 * spine stops 72 px under the shelf room's top, so its top stays hidden behind the chips
 * (the room rises 120 px; the search ends 68 px above the chips' row): never a sliver in the
 * gap between the search and the chips.
 */
const SPINE_SIZE = "w-12 max-h-[calc(100%-72px)] desktop:w-14 desktop:max-h-none";

/** The board's `.lift`: a spring as the spine comes out of the row (hover, keyboard focus). */
const LIFT =
  "motion-safe:transition-transform motion-safe:duration-400 motion-safe:ease-[cubic-bezier(.2,1.5,.4,1)] motion-safe:hover:-translate-y-10 motion-safe:focus-visible:-translate-y-10";

/** The board's `.w1`–`.w5`: when each letter of the outlined word starts writing itself. */
const LETTER_DELAYS_MS = [50, 250, 450, 600, 750] as const;
/** The board's `.s1`–`.s6`: when each book falls onto the shelf, once the word is under way. */
const DROP_DELAYS_MS = [1100, 1300, 1450, 1600, 1750, 2100] as const;

/** A place on the shelf: its book falls in (`bs-drop`); hovered or focused, it comes in front of the hero's words so its spine and title show. */
const drop = "relative flex h-full items-end hover:z-20 focus-within:z-20 motion-safe:animate-bs-drop";
const dropDelay = (index: number) => ({ animationDelay: `${DROP_DELAYS_MS[index % DROP_DELAYS_MS.length]}ms` });

/** The book that carries the board's ribbon (`.ribbon`, on its fifth spine). */
const RIBBON_INDEX = 4;

/**
 * The spine's keyboard focus: an outline, since its own border is a ring (a ring focus
 * would replace the border and hide under the inset).
 */
const SPINE_FOCUS = "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * The hero shelf (board Main): up to 6 real books in stock stand as spines. Hover or
 * keyboard focus brings one out of the row with its title and « Voir le livre → », which
 * opens the book on its default copy. Pure CSS, so it works without JavaScript; with
 * `prefers-reduced-motion` the spine does not move (only `motion-safe:` lifts it).
 * Fewer than 6 books (none included): the shelf is still drawn, full — the books, then a
 * spine inviting bookshops (« Ouvrir ma boutique »), then the empty places outlined. `failed`
 * (the API down): the error state stands in the books' place.
 */
export function HeroShelf({ books, failed = false }: { books: HomeBook[] | null; failed?: boolean }) {
  if (failed || books === null)
    return (
      <ShelfFrame hint={false} rise={false}>
        <div data-slot="shelf-room" className="flex min-h-[128px] flex-col justify-end desktop:min-h-[340px]">
          <HomeError titleId="etagere-erreur" />
        </div>
      </ShelfFrame>
    );
  return (
    <ShelfFrame hint={books.length > 0}>
      <Shelf books={books} />
    </ShelfFrame>
  );
}

/** While the home's data loads: the shelf's place, its spines drawn as placeholders. */
export function HeroShelfLoading() {
  const t = useTranslations("home");
  return (
    <ShelfFrame hint={false}>
      <output data-slot="shelf-room" className={cn("flex items-end justify-between desktop:justify-end desktop:gap-2.5", SHELF_HEIGHT)}>
        <span className="sr-only">{t("loading")}</span>
        {HEIGHTS.map((height, index) => (
          <span key={index} aria-hidden="true" data-slot="placeholder" className={cn("rounded-t-cover", SPINE_SIZE, placeholder, height)} />
        ))}
      </output>
    </ShelfFrame>
  );
}

/** The shelf's line and « Faites défiler » under whatever stands on it. */
function ShelfFrame({ hint, rise = true, children }: { hint: boolean; rise?: boolean; children: ReactNode }) {
  const t = useTranslations("home.shelf");
  return (
    <div className={cn("flex grow flex-col justify-end desktop:block", rise ? RISE : "mt-3 desktop:mt-11")}>
      {children}
      <div aria-hidden="true" className="h-0.5 rounded-full bg-ink" />
      <div className="mt-1 flex items-center justify-between text-[13px] text-muted desktop:mt-3.5">
        {/* The hint speaks of the books: without them its place is kept, empty. */}
        <span className={cn("hidden desktop:inline", !hint && "desktop:invisible")} aria-hidden={!hint || undefined}>
          {t("hint")}
        </span>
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

/** The books standing on the shelf, beside the outlined word (desktop). */
function Shelf({ books }: { books: HomeBook[] }) {
  const t = useTranslations("home.shelf");
  return (
    <div className={cn("flex items-end gap-8", SHELF_HEIGHT)}>
      {/* The board's word drawn in ink lines beside the books (desktop: a phone has room for the books only). */}
      <svg aria-hidden="true" viewBox="0 0 860 430" className="hidden h-full w-auto shrink overflow-visible desktop:block">
        {/* Crisp at any scale (human's request of 30/11/2026, « le nom est flou »): the svg shrinks
            to the shelf's height, which thinned the board's 1.7 stroke to a ~1.3 px hairline drawn
            in grey; a stroke that does not scale stays 2 CSS px at every width (the board draws its
            1.7 over the fill, as here). */}
        <text
          x="0"
          y="420"
          fontSize="380"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          textRendering="geometricPrecision"
          className="fill-paper stroke-ink font-serif"
        >
          {/* Each letter writes itself in turn (`bs-letter`, the board's .w1–.w5 delays). */}
          {Array.from(t("word")).map((letter, index) => (
            <tspan key={index} className="motion-safe:animate-bs-letter" style={{ animationDelay: `${LETTER_DELAYS_MS[index % LETTER_DELAYS_MS.length]}ms` }}>
              {letter}
            </tspan>
          ))}
        </text>
      </svg>
      <ul aria-label={t("label")} className="flex h-full w-full items-end justify-between desktop:ml-auto desktop:w-auto desktop:justify-start desktop:gap-2.5">
        {books.map((book, index) => {
          const look = coverStyle(book.title);
          // The bubble opens towards the page's middle, so it never leaves the screen.
          const side = index < books.length / 2 ? "left-0" : "right-0";
          return (
            <li key={book.slug} className={drop} style={dropDelay(index)}>
              <Link
                href={bookHref(book.slug)}
                data-slot="shelf-spine"
                className={cn(
                  "group relative flex items-center justify-center rounded-t-cover px-1 py-3 no-underline ring-[1.5px] ring-ink ring-inset",
                  SPINE_SIZE,
                  LIFT,
                  look.surface,
                  look.text,
                  HEIGHTS[index % HEIGHTS.length],
                  SPINE_FOCUS,
                )}
              >
                {index === RIBBON_INDEX ? (
                  <span
                    aria-hidden="true"
                    data-slot="shelf-ribbon"
                    className="absolute -top-3 -right-1.5 h-[68px] w-3 origin-top rounded-t-full bg-accent ring-1 ring-ink [clip-path:polygon(0_0,100%_0,100%_100%,50%_88%,0_100%)] motion-safe:animate-bs-ribbon desktop:h-[80px]"
                  />
                ) : null}
                <span
                  aria-hidden="true"
                  className="max-h-full truncate text-[11px] font-semibold tracking-[0.18em] uppercase [writing-mode:vertical-rl] rotate-180 desktop:text-[13px]"
                >
                  {book.title}
                </span>
                {/* Opaque surface, not glass: the bubble sits over the hero's words, and the
                    92 % glass let the paragraph read through it as noise (« Verre opaque »). */}
                <span
                  data-slot="shelf-tip"
                  className={cn(
                    "pointer-events-none absolute bottom-full mb-3 w-[210px] rounded-tile px-4 py-3.5 text-left opacity-0 bg-surface shadow-raised desktop:w-[260px]",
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
        {books.length < SHELF_MAX ? <InviteSpine index={books.length} /> : null}
        {Array.from({ length: Math.max(0, SHELF_MAX - books.length - 1) }, (_, offset) => (
          <li key={`place-${offset}`} aria-hidden="true" data-slot="shelf-place" className="flex h-full items-end">
            <span className={cn("block rounded-t-cover border border-dashed border-line", SPINE_SIZE, HEIGHTS[(books.length + 1 + offset) % HEIGHTS.length])} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The place after the last book: a spine that invites bookshops to fill the shelf. Same
 * lift and bubble as a book (« Ouvrir ma boutique → » to the seller space); an action,
 * never a made-up book.
 */
function InviteSpine({ index }: { index: number }) {
  const t = useTranslations("home.shelf.invite");
  return (
    <li className={drop} style={dropDelay(index)}>
      <Link
        href={routes.sell}
        data-slot="shelf-invite"
        className={cn(
          "group relative flex items-center justify-center rounded-t-cover border-[1.5px] border-dashed border-ink bg-paper px-1 py-3 text-ink-2 no-underline",
          SPINE_SIZE,
          LIFT,
          HEIGHTS[index % HEIGHTS.length],
          SPINE_FOCUS,
        )}
      >
        <span aria-hidden="true" className="max-h-full truncate text-[11px] font-semibold tracking-[0.18em] uppercase [writing-mode:vertical-rl] rotate-180 desktop:text-[13px]">
          {t("spine")}
        </span>
        <span
          data-slot="shelf-tip"
          className="pointer-events-none absolute right-0 bottom-full mb-3 w-[210px] rounded-tile px-4 py-3.5 text-left opacity-0 bg-surface shadow-raised group-hover:opacity-100 group-focus-visible:opacity-100 desktop:w-[260px]"
        >
          <span className="block font-serif text-2xl leading-[1.05] text-ink">{t("title")}</span>
          <span className="mt-1 block text-[12.5px] text-muted">{t("body")}</span>
          <span className="mt-2.5 block text-[12.5px] font-semibold text-accent-strong">{t("action")}</span>
        </span>
      </Link>
    </li>
  );
}
