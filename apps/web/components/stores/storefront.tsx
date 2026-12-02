import { cn } from "@binah/ui/lib/utils";

/** Illustration colours only (tokens.md): the storefront's spines and the shop's initials. */
const SPINE_COLOURS = ["bg-illustration-rose", "bg-illustration-indigo", "bg-mist", "bg-sky", "bg-illustration-sage", "bg-accent-deep"] as const;
const FRONTS = ["bg-accent-soft", "bg-ok-soft", "bg-mist", "bg-phase2-soft"] as const;
const SPINE_HEIGHTS = ["h-[70px]", "h-[94px]", "h-[82px]", "h-[104px]", "h-[76px]", "h-[88px]", "h-[98px]", "h-[72px]", "h-[86px]"] as const;
/** The shop page's cover (board Boutique): taller spines, as a share of the cover. */
const COVER_HEIGHTS = ["h-[62%]", "h-[80%]", "h-[70%]", "h-[88%]", "h-[66%]", "h-[76%]", "h-[84%]", "h-[58%]", "h-[73%]"] as const;
/** How many spines the cover draws; those past the screen's width are clipped. */
const COVER_SPINES = 34;

function hash(text: string): number {
  let h = 0;
  for (const char of text) h = (h * 31 + char.codePointAt(0)!) >>> 0;
  return h;
}

/**
 * A shop's storefront: a shelf of spines over an ink plank. The shop's slug picks its
 * drawing, so a shop looks the same on every visit (the home, `/stores`). Decoration, not
 * data. The spines lift when the shop's link (`group`) is hovered.
 */
export function Storefront({ slug }: { slug: string }) {
  const seed = hash(slug);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative flex h-[120px] items-end gap-[5px] overflow-hidden border-b-8 border-ink px-[18px] desktop:h-[150px]",
        FRONTS[seed % FRONTS.length],
      )}
    >
      {SPINE_HEIGHTS.map((_, index) => (
        <span
          key={index}
          className={cn(
            "w-5 shrink-0 rounded-t-cover-spine ring-1 ring-ink/50 ring-inset transition-transform duration-200 motion-safe:group-hover:-translate-y-1.5",
            SPINE_HEIGHTS[(index + seed) % SPINE_HEIGHTS.length],
            SPINE_COLOURS[(index + seed) % SPINE_COLOURS.length],
          )}
        />
      ))}
    </div>
  );
}

/** The shop page's cover (board Boutique): the same shelf, wall to wall, under the shop's card. */
export function StoreCover({ slug }: { slug: string }) {
  const seed = hash(slug);
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative -mx-[18px] flex h-[200px] items-end gap-1 overflow-hidden border-b-[14px] border-ink px-3.5 desktop:mx-0 desktop:h-[340px] desktop:gap-1.5 desktop:rounded-t-sheet desktop:px-10",
        FRONTS[seed % FRONTS.length],
      )}
    >
      {Array.from({ length: COVER_SPINES }, (_, index) => (
        <span
          key={index}
          className={cn(
            "w-[22px] shrink-0 rounded-t-cover ring-[1.5px] ring-ink/55 ring-inset desktop:w-[34px]",
            COVER_HEIGHTS[(index * 7 + seed) % COVER_HEIGHTS.length],
            SPINE_COLOURS[(index + seed) % SPINE_COLOURS.length],
            // One spine in nine leans on its neighbour, as on the board.
            index % 9 === 4 && "origin-bottom-right rotate-12",
          )}
        />
      ))}
    </div>
  );
}
