"use client";

import { useEffect, useState, type ReactNode } from "react";
import { WheelGesturesPlugin } from "embla-carousel-wheel-gestures";
import { cn } from "../lib/utils.ts";
import { Carousel, CarouselNext, CarouselPrevious, CarouselViewport, type CarouselApi } from "./carousel.tsx";

/** The row slides freely under the finger or the mouse, from its first item to its last. */
const FREE = { align: "start", dragFree: true, containScroll: "trimSnaps", slidesToScroll: "auto" } as const;
/** A row a computer lays out whole (a grid, wrapped chips) slides on a phone only (`--breakpoint-desktop`). */
const PHONE = { ...FREE, breakpoints: { "(min-width: 701px)": { active: false } } } as const;

/** The room before the first item and after the last, inside the window: the row still runs to the edge. */
const EDGE = {
  none: "",
  page: "[&>*>*:first-child]:ml-[18px] [&>*>*:last-child]:mr-[18px] desktop:[&>*>*:first-child]:ml-0 desktop:[&>*>*:last-child]:mr-0",
  tile: "[&>*>*:first-child]:ml-3.5 [&>*>*:last-child]:mr-3.5 desktop:[&>*>*:first-child]:ml-0 desktop:[&>*>*:last-child]:mr-0",
  // From one edge of the screen to the other (`--side`: the room that keeps the first item on the page's column).
  screen: "[&>*>*:first-child]:ml-(--side) [&>*>*:last-child]:mr-(--side)",
  // The end of a panel, beside a column: the items fade out on both sides instead of being cut.
  end: "[&>*>*:first-child]:ml-6 [&>*>*:last-child]:mr-8 [mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-32px),transparent)]",
  panel: "[&>*>*:first-child]:ml-[18px] [&>*>*:last-child]:mr-[18px] desktop:[&>*>*:first-child]:ml-8 desktop:[&>*>*:last-child]:mr-8",
} as const;

/** A trackpad moves the row as it moves a page. */
const wheel = () => [WheelGesturesPlugin()];

/** A row of words fades out under its arrows, so no word is cut by one. */
const FADE =
  "[--l:black] [--r:black] desktop:has-[>[data-slot=carousel-previous]:enabled]:[--l:transparent] desktop:has-[>[data-slot=carousel-next]:enabled]:[--r:transparent] [&>[data-slot=carousel-viewport]]:[mask-image:linear-gradient(to_right,var(--l)_44px,black_76px,black_calc(100%-76px),var(--r)_calc(100%-44px))]";

/** Beside the row's head both always show, the one with nowhere to go dimmed. */
const HEAD_ARROW = "static my-0 size-9 bg-surface text-ink shadow-line-strong hover:bg-mist disabled:opacity-35";

const ARROW = "z-10 hidden size-9 bg-surface text-ink shadow-line-strong hover:bg-mist disabled:hidden desktop:inline-flex";

/**
 * The one way a row slides sideways in the app (owner's request of 01/01/2027): shadcn's Carousel, never a
 * scrollbar. Its only child is the row itself (`ul`, `TabsList`…), whose children are the slides. A finger
 * or the mouse drags it; a computer also gets round arrows on the side where more waits; the keyboard moves
 * it by focusing the items, so the arrows are out of the tab order and unsaid.
 *
 * `current`: the key of the selected item (a tab, a filter); the row opens on it and follows it.
 */
export function SlideRow({
  children,
  className,
  viewportClassName,
  head,
  edge = "none",
  phoneOnly = false,
  current,
}: {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  /** What stands over the row (its title); a computer's arrows then sit at its end, off the items. */
  head?: ReactNode;
  edge?: keyof typeof EDGE;
  phoneOnly?: boolean;
  current?: string | null;
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [plugins] = useState(wheel);

  useEffect(() => {
    if (!api || current === undefined) return;
    const slides = api.slideNodes();
    const at = slides.findIndex((slide) => slide.matches(SELECTED) || slide.querySelector(SELECTED) !== null);
    if (at < 0) return;
    // Already whole between the arrows: the row stays where the reader left it.
    const row = api.rootNode().getBoundingClientRect();
    const slide = slides[at]!.getBoundingClientRect();
    if (slide.left >= row.left && slide.right <= row.right) return;
    const snap = api.internalEngine().slideRegistry.findIndex((group) => group.includes(at));
    if (snap >= 0) api.scrollTo(snap);
  }, [api, current]);

  return (
    <Carousel
      data-slot="slide-row"
      opts={phoneOnly ? PHONE : FREE}
      plugins={plugins}
      setApi={setApi}
      role={undefined}
      aria-roledescription={undefined}
      // The arrow keys belong to what the row holds (tabs).
      onKeyDownCapture={undefined}
      // In a phone's drawer a sideways drag moves the row, never the drawer.
      data-vaul-no-drag=""
      className={cn("min-w-0", current !== undefined && !phoneOnly && FADE, className)}
    >
      {head ? (
        <div data-slot="slide-row-head" className={cn("flex items-center justify-between gap-4", edge === "end" && "pr-8 pl-6", edge === "screen" && "px-(--side)")}>
          <div className="min-w-0">{head}</div>
          <div className="hidden shrink-0 gap-2 desktop:flex">
            <CarouselPrevious type="button" tabIndex={-1} aria-hidden="true" className={HEAD_ARROW} />
            <CarouselNext type="button" tabIndex={-1} aria-hidden="true" className={HEAD_ARROW} />
          </div>
        </div>
      ) : null}
      <CarouselViewport className={cn("[&>*]:flex [&>*]:w-full [&>*>*]:flex-none", EDGE[edge], viewportClassName)}>{children}</CarouselViewport>
      {phoneOnly || head ? null : (
        <>
          <CarouselPrevious type="button" tabIndex={-1} aria-hidden="true" className={cn(ARROW, "left-2")} />
          <CarouselNext type="button" tabIndex={-1} aria-hidden="true" className={cn(ARROW, "right-2")} />
        </>
      )}
    </Carousel>
  );
}

const SELECTED = '[aria-current], [aria-selected="true"]';
