import { cn } from "@binah/ui/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { SearchLink } from "@/components/search/search-link";
import { HERO_BOOKS } from "./hero-books";
import { ShelfReach } from "./shelf-reach";

/**
 * A book as it is cut on the shelf. `h`: share of the shelf's height; `w`: share of the screen's
 * width (hundredths of a percent); `title`: wide enough to carry one; `tone`: the few books that keep
 * their colour at rest, the others being drawn in line;
 * `leans`: it rests against the group. Cut on purpose, never random: the same for everyone.
 */
type Cut = { h: number; w: number; title?: boolean; tone?: keyof typeof TONES; leans?: boolean };

const TONES = {
  deep: "bg-accent-deep text-paper",
  blue: "bg-accent text-paper",
  pale: "bg-logo-wave-8 text-ink",
  ochre: "bg-illustration-ochre text-ink",
} as const;

/** Two groups, each listed from the screen's edge inwards: tall at the edge, lower towards the middle, left empty under the search. */
const LEFT: readonly Cut[] = [
  { h: 92, w: 300, title: true },
  { h: 80, w: 170 },
  { h: 100, w: 320, title: true, tone: "deep" },
  { h: 74, w: 290, title: true },
  { h: 84, w: 150, tone: "pale" },
  { h: 70, w: 310, title: true },
  { h: 60, w: 160 },
  { h: 66, w: 290, title: true },
  { h: 58, w: 190, leans: true },
];
const RIGHT: readonly Cut[] = [
  { h: 100, w: 310, title: true },
  { h: 86, w: 300, title: true, tone: "pale" },
  { h: 94, w: 160 },
  { h: 80, w: 290, title: true, tone: "ochre" },
  { h: 70, w: 150 },
  { h: 82, w: 300, title: true, tone: "blue" },
  { h: 64, w: 290, title: true },
  { h: 56, w: 160 },
];

/**
 * The low middle of the shelf, under the search: books lying in piles, each listed from the top down,
 * their titles read straight. `w`: width in px. The second pile needs a wide screen; a phone has none.
 */
const PILES: readonly (readonly { w: number; tone?: keyof typeof TONES; inset: number }[])[] = [
  [
    { w: 196, inset: 22 },
    { w: 236, inset: 6 },
    { w: 256, tone: "deep", inset: 0 },
  ],
  [
    { w: 232, tone: "pale", inset: 14 },
    { w: 256, inset: 0 },
  ],
];

/** The narrower the screen, the fewer books in each group, the ones at the edge first. */
const shownFrom = (index: number, place: string) => (place === LEANING.place ? "hidden desktop:flex" : place === "r2" ? "flex max-[350px]:hidden" : index < 4 ? "flex" : index < 6 ? "hidden desktop:flex" : "hidden wide:flex");

/** The places with a title: the two groups in turn, from the edges, so a phone shows the first ones; then the piles. */
const places = (group: readonly Cut[], side: string) => group.flatMap((cut, index) => (cut.title ? [`${side}${index}`] : []));
const TITLED = [
  ...places(LEFT, "l").flatMap((place, index) => [place, places(RIGHT, "r")[index]!]),
  ...PILES.flatMap((pile, number) => pile.map((_, index) => `p${number}${index}`)),
];
const AT = new Map(HERO_BOOKS.map((book, index) => [TITLED[index]!, book]));

/** The sine of the leaning book's 9 degrees. */
const LEAN_SIN = 0.157;

/**
 * A phone's shelf has one book out of line (owner, 01/01/2027): the ochre one leaves the right-hand group and rests against
 * the left one, 12 degrees over. `h`: its length, so that its head touches its neighbour's (`LEFT[3]`).
 */
const LEANING = { place: "r3", h: 75, w: 290, sin: 0.208 } as const;

/** A book runs past the shelf's line (64 px, clipped), so one that comes out never shows its end. */
const FOOT = 64;
const foot: CSSProperties = { height: `calc(100% + ${FOOT}px)`, marginBottom: -FOOT };

/**
 * A book drawn in line. Near the mouse it comes out (`--lift`) and takes the sky's colour (`--near`,
 * 0 to 1: shelf-reach.tsx), then gives both back.
 */
const SPINE =
  "relative flex w-full translate-y-[var(--lift,0px)] items-start justify-center overflow-hidden rounded-t-cover-spine motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out";
const DRAWN = "bg-surface text-ink-2 ring-1 ring-line-strong ring-inset";

/**
 * The hero's shelf (owner's requests of 01/01/2027): a line from one edge of the screen to the other, a
 * group of books at each end. Its books are fixed (`HERO_BOOKS`), so it is as full on the first day as
 * with a large stock; each opens the search for its title, and its card promises no copy. The plain
 * ones are drawing, hidden from screen readers. On a phone the line stands above the dock.
 */
export function HeroShelf() {
  const t = useTranslations("home.shelf");
  const locale = useLocale() === "en" ? "en" : "fr";

  const leaning = AT.get(LEANING.place);

  const stand = (group: readonly Cut[], side: "l" | "r") =>
    group.map((cut, index) => {
      const place = `${side}${index}`;
      const book = AT.get(place);
      const opens = (side === "l") === index < 4 ? "right" : "left";
      const style = { height: `${cut.h}%`, width: `max(${cut.w / 8}px, ${cut.w / 100}vw)`, animationDelay: `${index * 45}ms` };
      const frame = cn("group pointer-events-auto relative shrink-0 hover:z-20 focus-within:z-20 motion-safe:animate-bs-shelve", shownFrom(index, place));
      if (book)
        return (
          <li key={place} data-place="" className={frame} style={style}>
            <TitledSpine cut={cut} title={book[locale].title} />
            <Card opens={opens} {...book[locale]} author={book.author} action={t("find")} />
          </li>
        );
      // A leaning book stands on its corner: it has no hidden end, and leaves the room its top takes.
      const lean = cut.leans ? { marginLeft: `calc(${cut.h}cqh * ${LEAN_SIN})` } : null;
      return (
        <li key={place} data-place="" aria-hidden="true" data-slot="shelf-plain" className={frame} style={{ ...style, ...lean }}>
          <span className={cn(SPINE, cut.tone ? TONES[cut.tone] : DRAWN, cut.leans && "h-full origin-bottom-left -rotate-9")} style={cut.leans ? undefined : foot}>
            {cut.tone ? null : <Near />}
            <Bands />
          </span>
        </li>
      );
    });

  return (
    <div className="pointer-events-none flex min-h-[180px] transition-[z-index] delay-200 duration-0 shrink hover:z-20 hover:delay-0 focus-within:z-20 basis-[38%] flex-col pb-[calc(var(--tab-bar)+20px)] max-desktop:[@media(max-height:700px)]:min-h-0 max-desktop:[@media(max-height:700px)]:pb-[calc(var(--tab-bar)+6px)] desktop:basis-[42%] desktop:pb-10 xl:absolute xl:inset-x-0 xl:bottom-0 xl:h-[46%]">
      <div data-slot="shelf-room" className="relative grow [container-type:size] border-b-[1.5px] border-ink [clip-path:inset(-900px_-900px_0px_-900px)]">
        <ShelfReach />
        <ul aria-label={t("label")} className="absolute inset-0 flex items-end gap-1 px-3 desktop:px-[2.5vw]">
          {stand(LEFT, "l")}
          {leaning ? (
            <li
              data-place=""
              className="pointer-events-auto relative flex shrink-0 motion-safe:animate-bs-shelve desktop:hidden"
              // The room its head takes, less the gap between two books: it touches its neighbour.
              style={{ height: `${LEANING.h}%`, width: `max(${LEANING.w / 8}px, ${LEANING.w / 100}vw)`, marginLeft: `calc(${LEANING.h}cqh * ${LEANING.sin} - 4px)`, animationDelay: "260ms" }}
            >
              <SearchLink
                query={leaning[locale].title}
                data-slot="shelf-spine"
                className={cn(
                  "relative flex w-full origin-bottom-left -rotate-12 items-start justify-center overflow-hidden rounded-t-cover-spine no-underline outline-none",
                  TONES.ochre,
                  "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-accent focus-visible:outline-solid",
                )}
              >
                <Bands />
                <span className="relative mt-7 max-h-[calc(100%-32px)] [@container(max-height:130px)]:sr-only truncate font-serif text-[16px] leading-none [text-orientation:sideways] [writing-mode:vertical-rl]">{leaning[locale].title}</span>
              </SearchLink>
            </li>
          ) : null}
          <li className="flex min-w-0 grow items-end justify-center gap-[3vw] self-end">
            {PILES.map((pile, number) => (
              <ul key={number} className={cn("flex-col", number === 0 ? "hidden desktop:flex" : "hidden xl:flex")}>
                {pile.map(({ w, tone, inset }, index) => {
                  const book = AT.get(`p${number}${index}`);
                  const look = cn(LYING, tone ? TONES[tone] : DRAWN);
                  return (
                    <li key={index} aria-hidden={book ? undefined : true} className="group pointer-events-auto relative hover:z-20 focus-within:z-20" style={{ width: w, marginLeft: inset }}>
                      {book ? (
                        <>
                          <SearchLink
                            query={book[locale].title}
                            data-slot="shelf-spine"
                            className={cn(look, "no-underline outline-none motion-safe:group-hover:translate-x-3 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-accent focus-visible:outline-solid")}
                          >
                            {tone ? null : <Near />}
                            <EndBands />
                            <span className="relative truncate font-serif text-[18px] leading-none">{book[locale].title}</span>
                          </SearchLink>
                          <Card opens="right" low {...book[locale]} author={book.author} action={t("find")} />
                        </>
                      ) : (
                        <span className={look}>
                          <EndBands />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ))}
          </li>
          {stand(RIGHT, "r").reverse()}
        </ul>
      </div>
    </div>
  );
}

/** A book lying in a pile; it slides out on hover. */
const LYING =
  "relative flex h-[clamp(30px,11.5cqh,42px)] items-center overflow-hidden rounded-r-cover-spine px-7 motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out";

/** The rules printed at both ends of a lying spine. */
function EndBands() {
  return (
    <>
      <span aria-hidden="true" className="absolute inset-y-0 left-3 w-[5px] border-x border-current opacity-35" />
      <span aria-hidden="true" className="absolute inset-y-0 right-3 w-[5px] border-x border-current opacity-35" />
    </>
  );
}

/** The colour a drawn book takes as the mouse comes near. */
function Near() {
  return <span className="absolute inset-0 bg-logo-wave-8 opacity-(--near,0) motion-safe:transition-opacity motion-safe:duration-300 group-hover:opacity-100 group-has-focus-visible:opacity-100" />;
}

/** The two rules printed on a spine, in the spine's own ink. */
function Bands() {
  return <span className="absolute inset-x-0 top-3.5 h-[5px] border-y border-current opacity-35" />;
}

/** A spine with its title, read from the top down, left plain on a shelf too low to read it; it comes out on hover and on keyboard focus. */
function TitledSpine({ cut, title }: { cut: Cut; title: string }) {
  return (
    <SearchLink
      query={title}
      data-slot="shelf-spine"
      style={foot}
      className={cn(
        SPINE,
        cut.tone ? TONES[cut.tone] : DRAWN,
        "no-underline outline-none hover:translate-y-[min(var(--lift,0px),-32px)] focus-visible:translate-y-[-32px]",
        "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-accent focus-visible:outline-solid",
      )}
    >
      {cut.tone ? null : <Near />}
      <Bands />
      <span className="relative mt-8 max-h-[calc(100%-108px)] [@container(max-height:130px)]:sr-only truncate font-serif text-[17px] leading-none [text-orientation:sideways] [writing-mode:vertical-rl] desktop:text-[19px]">
        {title}
      </span>
    </SearchLink>
  );
}

/**
 * The book taken off the shelf: its whole cover on a white card with its title, its author and what a click does. One card for every book, standing or lying. Towards
 * the middle of the shelf it opens outwards, clear of the search. The card is a second target for the mouse
 * on the spine's own link, so it stays out of the keyboard's and the screen reader's way. It waits a moment
 * before it goes (`delay-150`), the time for the mouse to reach it from the book.
 */
function Card({ opens, low = false, title, cover, author, action }: { opens: "left" | "right"; /** Over a lying book, which does not rise. */ low?: boolean; title: string; cover: string; author: string; action: string }) {
  return (
    <SearchLink
      query={title}
      tabIndex={-1}
      aria-hidden="true"
      data-slot="shelf-card"
      className={cn(
        "invisible absolute bottom-full hidden [transform:translate(var(--card-x,0px),var(--card-y,0px))] desktop:flex w-[300px] items-center gap-4 rounded-tile bg-surface p-3 text-left no-underline opacity-0 shadow-raised transition-[opacity,translate,visibility] delay-150 duration-100 ease-(--ease-spring)",
        "motion-safe:translate-y-3 motion-reduce:duration-0",
        "group-hover:visible group-hover:translate-y-0 group-hover:opacity-100 group-hover:delay-75 group-hover:duration-300 group-has-focus-visible:visible group-has-focus-visible:translate-y-0 group-has-focus-visible:opacity-100",
        // The gap between the book and its card belongs to the card.
        "after:absolute after:inset-x-0 after:top-full",
        low ? "mb-3 after:h-3" : "mb-11 after:h-11",
        opens === "right" ? "left-0" : "right-0",
      )}
    >
      {/* The whole cover, never cropped: the height is given, the width follows the image. */}
      {/* Lazy: a phone, which has no card, never downloads it; elsewhere it gives way to the page itself. */}
      <img src={`/hero-books/${cover}.webp`} alt="" loading="lazy" fetchPriority="low" className="block h-[144px] w-auto max-w-none shrink-0 rounded-l-cover-spine rounded-r-cover shadow-cover" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-3 font-serif text-[20px] leading-[1.05] text-ink">{title}</span>
        <span className="mt-1 block truncate text-[13px] text-muted">{author}</span>
        <span className="mt-2.5 block text-[13px] font-semibold text-accent-strong">{action}</span>
      </span>
    </SearchLink>
  );
}
