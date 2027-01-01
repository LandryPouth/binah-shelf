import { cn } from "@binah/ui/lib/utils";

/** Illustration colours only (tokens.md): the storefront's spines and the shop's initials. */
const SPINE_COLOURS = ["bg-illustration-rose", "bg-illustration-indigo", "bg-mist", "bg-sky", "bg-illustration-sage", "bg-accent-deep"] as const;
const FRONTS = ["bg-accent-soft", "bg-ok-soft", "bg-mist", "bg-phase2-soft"] as const;
/** The same colours, which a shop's books take when its link is hovered. */
const SPINE_LIT = [
  "group-hover:bg-illustration-rose",
  "group-hover:bg-illustration-indigo",
  "group-hover:bg-mist",
  "group-hover:bg-sky",
  "group-hover:bg-illustration-sage",
  "group-hover:bg-accent-deep",
] as const;
const SPINES = [
  "h-[58%] w-5", "h-[74%] w-3.5", "h-[66%] w-6", "h-[82%] w-4", "h-[60%] w-5", "h-[70%] w-7", "h-[78%] w-4",
  "h-[56%] w-6", "h-[68%] w-3.5", "h-[80%] w-5", "h-[62%] w-4", "h-[72%] w-6", "h-[64%] w-5", "h-[76%] w-4", "h-[59%] w-6", "h-[69%] w-5",
] as const;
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
 * A shop's front, drawn in line like the home's hero: its awning, and its books on their shelf, one of them
 * in colour. The shop's slug picks its drawing, so a shop looks the same on every visit (the home,
 * `/stores`). Decoration, not data. Hovering the shop's link (`group`) brings the colours in.
 */
export function Storefront({ slug, className }: { slug: string; className?: string }) {
  const seed = hash(slug);
  const kept = 1 + (seed % 5);
  const awning = `awning-${seed}`;
  return (
    <div aria-hidden="true" data-slot="storefront" className={cn("relative h-[120px] border-b border-line-strong desktop:h-[150px]", className)}>
      <svg className="absolute inset-x-0 top-0 h-[22px] w-full">
        <defs>
          <pattern id={awning} width="48" height="22" patternUnits="userSpaceOnUse">
            <path d="M0.5 0.5V11a11.75 10 0 0 0 23.5 0V0.5Z" className="fill-surface stroke-line-strong transition-[fill] duration-200 group-hover:fill-accent-soft" />
            <path d="M24 0.5V11a11.75 10 0 0 0 23.5 0V0.5Z" className="fill-none stroke-line-strong" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${awning})`} />
      </svg>
      {/* As many whole books as the front is wide: the others wrap out of sight. */}
      <div className="flex h-full flex-wrap gap-x-1 overflow-hidden px-3">
        {SPINES.map((_, index) => {
          const spine = index + seed;
          return (
            <span key={index} className="flex h-full items-end">
              <span
                className={cn(
                  "block rounded-t-cover-spine ring-1 ring-inset transition-[background-color,translate] duration-200 motion-safe:group-hover:-translate-y-1",
                  SPINES[spine % SPINES.length],
                  index === kept ? cn(SPINE_COLOURS[seed % SPINE_COLOURS.length], "ring-ink/15") : cn("bg-surface ring-line-strong", SPINE_LIT[spine % SPINE_LIT.length]),
                )}
              />
            </span>
          );
        })}
      </div>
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
