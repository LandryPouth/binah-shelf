import { useId, type CSSProperties } from "react";
import type { LinkComponent } from "../lib/link.ts";
import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";
import { ColophonFrame } from "./colophon-frame.tsx";

/**
 * The colophon: the last panel of the page, one screen tall.
 *
 * The page ends on a shelf. Above it, "Binah Shelf" in large serif; along the whole
 * width, the spines of a full shelf standing on the same 8 px ink plank as the empty
 * states (`ShelfArt`), in the logo's blues and the illustration colours.
 *
 * When the panel comes into view, once: the name rises from behind the shelf, the
 * books are shelved one after the other from the left, then one of them is picked out:
 * it lifts and the logo's red dot lands on it (Binah, the intelligence that discerns,
 * picks one book among many). On a pointer, a book lifts when hovered, as if pulled
 * from the shelf. Under `prefers-reduced-motion` everything stands at rest
 * (tokens.css). When the panel fills the screen, `data-footer-on` on `<html>` lets
 * the top bar and the tab bar step aside (`ColophonFrame`).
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
  /** Back to the top of the page. */
  toTop: { href: string; label: string };
  linkAs?: LinkComponent;
};

// Spine colours: the logo's blues, the illustration colours, a few pale ones.
const COLOURS = [
  "bg-logo-wave-2",
  "bg-illustration-rose",
  "bg-logo-wave-5",
  "bg-mist",
  "bg-illustration-indigo",
  "bg-logo-wave-3",
  "bg-sky",
  "bg-illustration-sage",
  "bg-logo-wave-7",
  "bg-logo-wave-1",
  "bg-surface",
  "bg-logo-wave-4",
] as const;

/** Enough books to fill a wide screen; the shelf cuts the rest off at its edge. */
const BOOK_COUNT = 64;
/** The book the dot picks out: within the first screen of a phone. */
const PICKED = 6;

/** A fixed shuffle (Knuth's multiplicative hash): the same shelf on every render. */
const shuffle = (index: number, salt: number) => ((index + 1) * 2654435761 + salt * 40503) >>> 0;

const BOOKS = Array.from({ length: BOOK_COUNT }, (_, index) => {
  const n = shuffle(index, 7);
  return {
    // Width in px and height as a share of the shelf.
    width: 16 + (n % 19),
    height: index === PICKED ? 0.9 : 0.52 + ((n >>> 5) % 45) / 100,
    colour: index === PICKED ? "bg-accent" : COLOURS[(n >>> 11) % COLOURS.length],
    // A title band near the top of some spines.
    band: (n >>> 17) % 3 === 0,
  };
});

const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";
/** When the picked book lifts: after the books have been shelved up to it, and a beat. */
const PICK_AT = 1.5;

export function SiteFooter({ name, slogan, subline, columns, navLabel, colophon, toTop, linkAs: A = "a" }: SiteFooterProps) {
  const grainId = `bs-foot-grain-${useId().replace(/[^\w-]/g, "")}`;
  // Every animated piece waits at its first frame until the panel is in view: tokens.css
  // pauses `[data-colophon]` until `ColophonFrame` sets `data-shown` on the footer.
  const play = (animation: string): CSSProperties => ({ animation });

  return (
    <ColophonFrame className="relative isolate flex min-h-svh flex-col overflow-hidden bg-paper pb-[env(safe-area-inset-bottom)]">
      {/* Paper: light falling on the shelf, with a grain so the wash does not read as plastic. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,transparent_35%,var(--color-accent-soft))]" />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full opacity-[0.07] mix-blend-multiply">
        <filter id={grainId}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${grainId})`} />
      </svg>

      <div className="relative mx-auto grid w-full max-w-[1320px] gap-10 px-[18px] pt-14 desktop:grid-cols-[minmax(0,1fr)_auto] desktop:gap-24 desktop:px-10 desktop:pt-24">
        <div data-colophon="" style={play(`bs-pop 0.8s ${EASE_OUT} 0.1s both`)}>
          <p className="max-w-[16ch] font-serif text-[34px] leading-[1.02] text-balance text-ink desktop:text-[clamp(44px,4.4vw,68px)]">
            {slogan}
          </p>
          <p className="mt-4 max-w-[46ch] text-[14.5px] text-muted">{subline}</p>
        </div>
        <nav aria-label={navLabel} className="grid grid-cols-2 gap-x-8 gap-y-8 desktop:grid-cols-3 desktop:gap-x-16">
          {columns.map((column, index) => (
            <div key={column.title} data-colophon="" style={play(`bs-pop 0.8s ${EASE_OUT} ${0.2 + index * 0.08}s both`)}>
              <h2 className="mb-2 text-[11.5px] font-semibold tracking-[0.16em] text-accent-strong uppercase desktop:mb-4">
                {column.title}
              </h2>
              <ul className="flex flex-col desktop:gap-1">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <A
                      href={link.href}
                      className={cn(
                        "inline-flex min-h-11 items-center rounded-button text-[15px] text-ink-2 underline-offset-4 hover:text-accent-strong hover:underline desktop:min-h-9",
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

      {/* Keeps the words off the shelf on a short screen. */}
      <div aria-hidden="true" className="min-h-10 flex-1" />

      <div className="relative mx-auto w-full max-w-[1320px] overflow-hidden px-[18px] desktop:px-10">
        <span
          data-colophon=""
          className="block pb-[0.04em] font-serif text-[clamp(52px,14vw,220px)] leading-[0.8] tracking-[-0.03em] whitespace-nowrap text-ink"
          style={play(`bs-rise 1.1s ${EASE_OUT} 0.2s both`)}
        >
          {name}
        </span>
      </div>

      {/* The shelf, edge to edge, on the ink plank. Room is kept above the books for the
          picked one to lift and for its dot. */}
      <div
        aria-hidden="true"
        className="relative mt-4 flex h-[clamp(120px,22svh,240px)] items-end gap-[3px] overflow-hidden border-b-8 border-ink pt-8 desktop:mt-6 desktop:gap-1"
      >
        {BOOKS.map((book, index) => (
          <span
            key={index}
            data-colophon=""
            className="relative flex h-full shrink-0 items-end"
            style={{ width: book.width, ...play(`bs-rise 0.7s ${EASE_OUT} ${0.3 + index * 0.035}s both`) }}
          >
            <span
              data-colophon={index === PICKED ? "" : undefined}
              className={cn(
                "relative block w-full rounded-t-cover ring-1 ring-ink/15 ring-inset",
                "transition-transform duration-200 ease-out motion-reduce:transition-none pointer-fine:hover:-translate-y-2.5",
                book.colour,
              )}
              style={{
                height: `${book.height * 100}%`,
                ...(index === PICKED ? play(`bs-pick 0.6s ${EASE_OUT} ${PICK_AT}s both`) : undefined),
              }}
            >
              {book.band ? <span className="absolute inset-x-0 top-[14%] h-[5%] min-h-1 bg-ink/12" /> : null}
              {index === PICKED ? (
                <span
                  data-colophon=""
                  className="absolute -top-7 left-1/2 size-4 -translate-x-1/2 rounded-full bg-dot desktop:size-5"
                  style={play(`bs-dot 0.7s ${EASE_OUT} ${PICK_AT + 0.25}s both`)}
                />
              ) : null}
            </span>
          </span>
        ))}
      </div>

      <div className="relative mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-[18px] py-3 text-[13px] text-muted desktop:px-10 desktop:py-5">
        <p>{colophon}</p>
        <A
          href={toTop.href}
          className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-button text-ink-2 hover:text-accent-strong", focusRing)}
        >
          {toTop.label}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </A>
      </div>
    </ColophonFrame>
  );
}
