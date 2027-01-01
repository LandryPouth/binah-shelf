import type { CSSProperties, ReactNode } from "react";
import type { LinkComponent } from "../lib/link.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { ColophonFrame } from "./colophon-frame.tsx";

/**
 * The colophon: the last panel of the page, one screen tall, on plain paper.
 *
 * The page opens on the home page's shelf (books standing on a line, one carrying a
 * blue ribbon); by the time the footer fills the screen that shelf is long out of
 * sight, so the footer closes on it again, at rest: the same books, drawn in fine
 * ink lines, flat, without colour, standing on the footer's rule. The ribbon is the
 * only blue.
 *
 * When the panel comes into view the books draw themselves from the shelf up; then,
 * slowly and on a loop, the book with the ribbon comes out of the row and goes back,
 * and its ribbon sways. Under `prefers-reduced-motion` the drawing stands at rest
 * (tokens.css). When the panel fills the screen, `data-footer-on` on `<html>` lets
 * the bars step aside (`ColophonFrame`). The way back up is the floating pill
 * (`BackToTop`), which stays over the footer: the footer has no button of its own.
 */
export type FooterColumn = { title: string; links: { href: string; label: string }[] };

export type SiteFooterProps = {
  name: string;
  slogan: string;
  subline: string;
  columns: FooterColumn[];
  navLabel: string;
  /** The bottom line, e.g. "© 2026 Binah Shelf · Fait au Cameroun". */
  colophon: string;
  /** Beside the bottom line: the app's language switcher (story 12-01). */
  colophonEnd?: ReactNode;
  linkAs?: LinkComponent;
};

// The drawing, in a 1200 × 240 box: the shelf is its bottom edge (y = 240).
const SHELF = 240;
type Book = { x: number; width: number; top: number; tilt?: number };
/** Standing books, left to right: a short row, a gap, then the row the ribbon lives in. */
const BOOKS: readonly Book[] = [
  { x: 330, width: 44, top: 104 },
  { x: 374, width: 36, top: 128 },
  { x: 410, width: 52, top: 86 },
  // Leaning on its neighbour, like the logo's first book: it rests on its foot's far corner.
  { x: 734, width: 40, top: 96, tilt: 12 },
  { x: 806, width: 56, top: 64 },
  { x: 862, width: 38, top: 112 },
  { x: 900, width: 50, top: 88 },
  { x: 950, width: 34, top: 130 },
  { x: 984, width: 54, top: 78 },
];
/** Where the row the ribbon lives in begins. */
const ROW = 3;
/** Two books lying flat at the start of the shelf. */
const LYING = [
  { x: 120, width: 190, height: 26 },
  { x: 138, width: 160, height: 22 },
] as const;
/** The book that comes out of the row, and its ribbon. */
const PICKED = 4;
/** A narrow strip out of the pages, over the head of the book, down its spine to a notched end. */
const RIBBON = "M838 64C838 48 856 46 856 60V140L852 133L848 140V64";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** The shelf is drawn by then; the picked book starts its loop. */
const LOOP_AT = 2.6;
const LINE = "stroke-ink/60";

/** Every animated piece waits at its first frame until the panel is in view (tokens.css). */
const play = (animation: string, extra?: CSSProperties): CSSProperties => ({ animation, ...extra });
const draw = (delay: number, duration = 1.2) => play(`bs-draw ${duration}s ${EASE} ${delay}s both`);
const appear = (delay: number) => play(`bs-fade 0.8s ease-out ${delay}s both`);

/** A spine from the shelf up and back down: drawn, it grows out of the rule. */
const spine = ({ x, width, top }: Book) => `M${x} ${SHELF}V${top}H${x + width}V${SHELF}Z`;
const lying = (book: (typeof LYING)[number], under: number) =>
  `M${book.x} ${SHELF - under}V${SHELF - under - book.height}H${book.x + book.width}V${SHELF - under}Z`;

function Spine({ book, index }: { book: Book; index: number }) {
  return (
    <g transform={book.tilt ? `rotate(${book.tilt} ${book.x + book.width} ${SHELF})` : undefined}>
      <path
        d={spine(book)}
        pathLength={1}
        strokeDasharray="1"
        className={`fill-paper ${LINE}`}
        strokeWidth={1.6}
        data-colophon=""
        style={draw(0.15 + index * 0.09)}
      />
      {/* The bands at the head and the foot of the spine. */}
      <g className="stroke-ink/25" strokeWidth={1.2} data-colophon="" style={appear(1.3 + index * 0.05)}>
        <line x1={book.x} x2={book.x + book.width} y1={book.top + 16} y2={book.top + 16} />
        <line x1={book.x} x2={book.x + book.width} y1={SHELF - 18} y2={SHELF - 18} />
      </g>
    </g>
  );
}

export function SiteFooter({ name, slogan, subline, columns, navLabel, colophon, colophonEnd, linkAs: A = "a" }: SiteFooterProps) {
  // The screen as it is now (`dvh`): on a phone the browser's toolbar hides at the page's end and the screen grows, and the
  // footer with it: never more than a screen, never a strip of the page above (owner, 01/01/2027). Everything in it is
  // sized on that height; on a phone held sideways the drawing leaves. Only a text enlarged by the
  // reader makes it longer, never cut.
  const longest = columns.reduce((best, column, index) => (column.links.length > columns[best]!.links.length ? index : best), 0);
  return (
    <ColophonFrame className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-paper pb-[env(safe-area-inset-bottom)] max-desktop:portrait:pb-(--tab-bar)">
      <div className="mx-auto grid w-full max-w-[1320px] gap-[clamp(18px,4svh,40px)] px-[18px] pt-[clamp(20px,5svh,56px)] max-desktop:[@media(max-height:700px)]:pt-4 max-desktop:landscape:grid-cols-[minmax(0,2fr)_minmax(0,4fr)] max-desktop:landscape:gap-6 max-desktop:landscape:pt-3 desktop:[@media(max-height:500px)]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] desktop:[@media(max-height:500px)]:gap-10 desktop:[@media(max-height:500px)]:pt-5 desktop:px-10 wide:grid-cols-[minmax(0,1fr)_auto] wide:gap-16 xl:gap-24 desktop:pt-24">
        <div data-colophon="" style={play(`bs-pop 0.8s ${EASE} 0.1s both`)}>
          <p className="font-serif text-[26px] leading-none text-ink max-desktop:sr-only">{name}</p>
          <p className="font-serif text-[clamp(28px,4.6svh,38px)] leading-[1.02] desktop:mt-6 desktop:max-w-[16ch] text-balance text-ink desktop:text-[clamp(44px,4.4vw,64px)] desktop:[@media(max-height:500px)]:text-[30px] desktop:[@media(max-height:500px)]:mt-3">
            {slogan}
          </p>
          <p className="mt-4 max-w-[46ch] text-[14.5px] text-muted max-desktop:[@media(max-height:760px)]:sr-only desktop:[@media(max-height:500px)]:sr-only">{subline}</p>
        </div>
        <nav aria-label={navLabel} className="grid grid-cols-2 gap-x-6 desktop:grid-cols-3 desktop:gap-y-8 desktop:gap-x-16 desktop:[@media(max-height:500px)]:gap-x-6">
          {columns.map((column, index) => (
            <div
              key={column.title}
              data-colophon=""
              // On a phone the longest list stands at the right, the others one under the other at the left.
              className={index === longest ? "max-desktop:col-start-2 max-desktop:row-span-2 max-desktop:row-start-1" : "max-desktop:col-start-1 max-desktop:not-first:mt-3"}
              style={play(`bs-pop 0.8s ${EASE} ${0.2 + index * 0.08}s both`)}
            >
              <h2 className="mb-1 text-sm font-medium text-muted desktop:mb-4 desktop:[@media(max-height:500px)]:mb-1">{column.title}</h2>
              <ul className="flex flex-col desktop:gap-1 desktop:[@media(max-height:500px)]:gap-0">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <A
                      href={link.href}
                      className={cn(
                        "inline-flex min-h-[clamp(28px,5svh,44px)] items-center rounded-button text-[15px] text-ink-2 underline-offset-4 hover:text-accent-strong hover:underline max-desktop:landscape:whitespace-nowrap desktop:min-h-9 desktop:[@media(max-height:500px)]:min-h-7",
                        focusRing,
                      )}
                    >
                      {link.label}
                    </A>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      {/* Keeps the words off the drawing on a short screen. */}
      <div aria-hidden="true" className="min-h-4 flex-1 desktop:min-h-10 desktop:[@media(max-height:500px)]:min-h-3" />

      {/* The shelf: the books stand on the rule. Narrow screens keep the right-hand row. */}
      <div className="mx-auto flex w-full max-w-[1320px] justify-end overflow-hidden px-[18px] max-desktop:landscape:hidden max-desktop:[@media(max-height:600px)]:hidden desktop:px-10 desktop:[@media(max-height:500px)]:hidden">
        <svg
          viewBox={`0 0 1200 ${SHELF}`}
          aria-hidden="true"
          data-slot="colophon-shelf"
          className="block w-[max(100%,min(720px,82svh))] max-w-none shrink-0 overflow-visible"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          {/* A narrow screen keeps the right-hand row only: no book cut by its edge. */}
          <g className="max-desktop:hidden">
            {LYING.map((book, index) => (
              <path
                key={book.x}
                d={lying(book, index === 0 ? 0 : LYING[0].height)}
                pathLength={1}
                strokeDasharray="1"
                className={`fill-paper ${LINE}`}
                strokeWidth={1.6}
                data-colophon=""
                style={draw(0.05 + index * 0.1)}
              />
            ))}
            {BOOKS.slice(0, ROW).map((book, index) => (
              <Spine key={book.x} book={book} index={index} />
            ))}
          </g>
          {BOOKS.map((book, index) =>
            index < ROW ? null : index === PICKED ? (
              <g key={book.x} data-colophon="" data-picked="" style={play(`bs-lift 7s ease-in-out ${LOOP_AT}s infinite`)}>
                <Spine book={book} index={index} />
                <path
                  d={RIBBON}
                  pathLength={1}
                  strokeDasharray="1"
                  className="stroke-accent"
                  strokeWidth={1.4}
                  data-colophon=""
                  style={play(`bs-draw 1s ${EASE} 1.6s both, bs-sway 4s ease-in-out ${LOOP_AT}s infinite`, {
                    transformBox: "view-box",
                    transformOrigin: "847px 54px",
                  })}
                />
              </g>
            ) : (
              <Spine key={book.x} book={book} index={index} />
            ),
          )}
        </svg>
      </div>
      <div aria-hidden="true" className="border-b border-line" />

      {/* The floating « Haut de page » rests at the screen's foot here: beside this line on a phone (once the tab bar
          steps aside), under it above, where it is centred. The line keeps the room, so the pill never covers its words. */}
      <div
        data-slot="colophon-line"
        className="mx-auto flex w-full max-w-[1320px] flex-col-reverse gap-x-6 gap-y-1.5 py-3 pr-[78px] pl-[18px] text-[13px] text-muted desktop:flex-row desktop:flex-wrap desktop:items-center desktop:justify-between desktop:px-10 desktop:pt-5 desktop:pb-[calc(84px+env(safe-area-inset-bottom))] desktop:[@media(max-height:500px)]:pt-3 desktop:[@media(max-height:500px)]:pb-4"
      >
        <p>{colophon}</p>
        {colophonEnd}
      </div>
    </ColophonFrame>
  );
}
