import { drawnLine } from "@binah/ui/lib/drawn-line";
import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { Link } from "@/i18n/navigation";

/** A title of the home under its hero: the hero's serif, one step down. */
export const homeTitle = "font-serif text-[clamp(38px,4.3vw,60px)] max-desktop:[@media(max-height:700px)]:text-[min(32px,8.6vw)] leading-[1] font-normal tracking-[-0.02em] text-balance";

/**
 * From one edge of the screen to the other, like the hero. `--side`: the room that keeps its words on the
 * page's column (1240 px, its gutters 18 px on a phone and 40 px above).
 */
export const fullBleed = "mx-[calc(50%-50vw)] [--side:18px] desktop:[--side:max(40px,calc(50vw-620px))]";

/**
 * A finger moves the page block by block, by the browser itself; the mouse and the keys have `HomeBlocks`. The margin gives
 * back the room the page keeps under its bar (`scroll-padding-top`, globals.css).
 */
export const snapBlock = "snap-start -scroll-mt-[60px] desktop:-scroll-mt-[70px]";

/**
 * Each section takes the height of the screen, like the hero (owner, 01/01/2027): its words centred in it, clear of
 * the bar above and of what floats at the bottom (the way back up; on a phone, the tabs). What it shows is sized on the height too, so that it
 * fits; only a very short screen lets it grow, never cut. On a phone it is what the
 * two bars leave between them: they come back as soon as the page stops.
 */
export const fullScreen = `${snapBlock} flex min-h-svh flex-col justify-center pt-[72px] pb-[calc(var(--tab-bar)+2px)] max-desktop:[@media(max-height:700px)]:pt-[60px] max-desktop:[@media(max-height:700px)]:pb-[calc(var(--tab-bar)-10px)] desktop:py-[84px]`;

/**
 * Marks a section whose entrance waits for it to be on the screen. `HomeBlocks` writes its state on the element itself
 * (`data-waiting`, `data-settled`), sometimes before React has hydrated a section that streamed in: expected, so not warned of.
 */
export const homeBlock = { "data-home-block": "", suppressHydrationWarning: true } as const;

/** Plain words that lead further; a fine line is drawn under them on hover, as in the bar. */
export function MoreLink({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className={cn("group/link inline-flex min-h-11 items-center rounded-full text-[15px] font-medium whitespace-nowrap text-accent-strong no-underline", focusRing)}>
      <span className={drawnLine}>{children}</span>
    </Link>
  );
}
