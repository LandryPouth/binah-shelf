import { focusRing } from "../lib/focus.ts";
import { cn } from "../lib/utils.ts";

/**
 * The "signet" of the navigation (board `Nav`, 27/11): the active item carries a
 * bookmark in the accent colour that drops from the top of the bar, and its label
 * turns to the serif italic, like a chapter title. Hidden from assistive tech: the
 * item itself says `aria-current="page"`.
 */
export function Signet({ size = "bar" }: { size?: "bar" | "tab" }) {
  return (
    <span
      aria-hidden="true"
      data-signet=""
      className={cn(
        "pointer-events-none absolute top-0 left-1/2 bg-accent animate-bs-signet",
        "[clip-path:polygon(0_0,100%_0,100%_100%,50%_74%,0_100%)]",
        // In the round dock the items sit 6 px inside the pill (`p-1.5`): the tab's signet starts
        // 6 px above its item, on the dock's top edge, and is short enough to stop above the icon.
        size === "bar" ? "-ml-1.5 h-[22px] w-3" : "-top-1.5 -ml-1 h-[13px] w-2",
      )}
    />
  );
}

/** Label of a bar item: sans by default, serif italic when the item is the current page. */
export const signetLabelClass = (on: boolean, size: "bar" | "tab" = "bar") =>
  on
    ? cn("font-serif font-normal italic", size === "bar" ? "text-[20px] leading-none tracking-[-0.005em]" : "h-3.5 text-[14.5px] leading-3.5")
    : size === "tab"
      ? "h-3.5 leading-3.5"
      : undefined;

/** A link of the desktop bar: full bar height so the signet hangs from its top edge. */
export const barLinkClass = (on: boolean) =>
  cn(
    "group/link relative inline-flex h-full items-center gap-1.5 px-3.5 text-[14.5px] font-medium whitespace-nowrap no-underline",
    focusRing,
    on ? "text-ink" : "text-ink-2 hover:text-ink",
  );

/** The accent count pill (bag, parcels); its accessible text is given by the item. */
export const countPillClass =
  "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-[5px] font-serif text-[13px] leading-[18px] text-surface";

/**
 * `aria-current` of a navigation item: `"page"` when the URL is the item's own page,
 * `"true"` when it is a page inside the item's section (a book under « Livres »), and
 * nothing for the other items. Without `currentPath` the active item says `"page"`.
 */
export function currentAttr(on: boolean, href: string, currentPath?: string): "page" | "true" | undefined {
  if (!on) return undefined;
  return currentPath === undefined || currentPath === href ? "page" : "true";
}
