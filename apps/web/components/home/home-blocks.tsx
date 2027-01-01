"use client";

import { focusRing } from "@binah/ui/lib/focus";
import { cn } from "@binah/ui/lib/utils";
import { useEffect, useState, type MouseEvent } from "react";
import { type Block, blockAt, glideAt, nextStop } from "@/lib/home-blocks";

/** A move from one block to the next (ms). */
const GLIDE = 600;
/**
 * A wheel silent this long (ms) has finished its gesture; a trackpad still coasting has not. On a busy computer its pushes come
 * late: while they weaken, the silence must last longer.
 */
const QUIET = 180;
const LONG_QUIET = 450;
/**
 * A coasting trackpad only slows down. So a push this many times stronger than the last one is a new gesture (less could be
 * two pushes the browser added up), and so are the equal notches of a mouse's wheel.
 */
const PUSH = 3;
const NOTCH = 50;
/** A wheel kept turning leaves each block at least this long on the screen (ms): none is jumped over. */
const STAY = 600;
/** How much of the screen a block covers when it has arrived. */
const ARRIVED = 0.85;
/** A block left at rest (RESTED, ms) with this share of the screen plays too. */
const GLIMPSED = 0.2;
const RESTED = 250;
/** Its entrance is over (ms): what is opened in it afterwards, a tab or a shop, comes in faster (`data-settled`). */
const SETTLED = 2500;
/** Where a wheel or a key keeps its own meaning. */
const OWN_SCROLL = "[role=dialog],[data-slot=scroll-area-viewport]";
const OWN_KEYS = "a,button,input,textarea,select,[role=tab],[contenteditable=true]";

/** The home's sections, then the footer: what one gesture moves by. */
const blockElements = () => [...document.querySelectorAll<HTMLElement>("main > section, [data-slot=footer-hold] > *")];
const measure = (elements: HTMLElement[]): Block[] =>
  elements.map((element, index) => {
    const { top, height } = element.getBoundingClientRect();
    // The first block starts under the bar, which shows at the very top.
    return { top: index === 0 ? 0 : Math.round(top + window.scrollY), bottom: Math.round(top + window.scrollY + height) };
  });
/** A visitor on a very slow or counted connection: no entrance at all. */
const light = () => {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } };
  return Boolean(connection?.saveData || connection?.effectiveType?.includes("2g"));
};
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The home is made of blocks as tall as the screen: with a mouse, a trackpad or the page's keys, one gesture
 * leads to the next block, whole (owner, 01/01/2027). A finger gets the same from the browser (`snapBlock`). A block
 * taller than the screen still scrolls inside first. Nothing is taken over with reduced motion, in a dialog or in a
 * list that scrolls by itself, and the page scrolls as usual without JavaScript.
 *
 * It also holds each block's entrance until the block is on the screen (`data-waiting`, tokens.css). The entrances are CSS alone, under two and a half seconds, and weigh nothing to download; without this script the blocks are there, at rest.
 *
 * On a computer, bookmarks at the screen's edge say where one is and lead straight to a block. They come in with the
 * first section and leave the hero and the footer alone. `names`: a short name by section
 * (`aria-labelledby`); a section left out of the page has no bookmark.
 */
export function HomeBlocks({ label, names }: { label: string; names: Record<string, string> }) {
  const [marks, setMarks] = useState<string[]>([]);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let frame = 0;
    const play = (element: HTMLElement) => {
      if (!element.hasAttribute("data-waiting")) return;
      element.removeAttribute("data-waiting");
      setTimeout(() => element.setAttribute("data-settled", ""), SETTLED);
    };
    // Left half on the screen (a dragged scrollbar, a tall block): it plays all the same, never an empty block.
    let rest: ReturnType<typeof setTimeout> | undefined;
    const atRest = () => {
      for (const element of blockElements()) {
        const { top, bottom } = element.getBoundingClientRect();
        if (Math.min(bottom, window.innerHeight) - Math.max(top, 0) > window.innerHeight * GLIMPSED) play(element);
      }
    };
    const onFocus = (event: FocusEvent) => {
      const element = (event.target as Element).closest?.<HTMLElement>("[data-home-block]");
      if (element) play(element);
    };
    const read = () => {
      frame = 0;
      const elements = blockElements();
      const ids = elements.map((element) => element.getAttribute("aria-labelledby") ?? "");
      setMarks((before) => (before.join() === ids.join() ? before : ids));
      for (const element of elements) {
        const { top, bottom } = element.getBoundingClientRect();
        const seen = Math.min(bottom, window.innerHeight) - Math.max(top, 0);
        if (element.dataset.scene === undefined) {
          // Its entrance is set out of sight; a block in view as the page loads stays at rest, until it has left the screen.
          if (seen <= 0 && !light()) {
            element.setAttribute("data-waiting", "");
            element.dataset.scene = "";
          }
        } else if (seen >= window.innerHeight * ARRIVED) play(element);
      }
      setCurrent(blockAt(measure(elements), window.scrollY + window.innerHeight / 2));
    };
    const later = () => {
      clearTimeout(rest);
      rest = setTimeout(atRest, RESTED);
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    // The sections stream in one after the other.
    const arrivals = new MutationObserver(later);
    const main = document.querySelector("main");
    if (main) arrivals.observe(main, { childList: true });
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    document.addEventListener("focusin", onFocus);
    return () => {
      arrivals.disconnect();
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      document.removeEventListener("focusin", onFocus);
      clearTimeout(rest);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    let gliding = false;
    let lastAt = 0;
    let lastPush = 0;
    let restedAt = 0;
    /** True when the move is ours: started, or swallowed while one is under way. */
    const step = (direction: 1 | -1) => {
      const to = nextStop(measure(blockElements()), window.scrollY, window.innerHeight, direction);
      if (to === null) return false;
      gliding = true;
      glide(to, () => {
        gliding = false;
        restedAt = performance.now();
      });
      return true;
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.defaultPrevented || Math.abs(event.deltaX) > Math.abs(event.deltaY) || calm()) return;
      if (document.body.hasAttribute("data-scroll-locked") || (event.target as Element).closest?.(OWN_SCROLL)) return;
      const push = Math.abs(event.deltaY);
      const fresh = event.timeStamp - lastAt > (push < lastPush ? LONG_QUIET : QUIET) || push > lastPush * PUSH || (push === lastPush && push >= NOTCH && event.timeStamp - restedAt > STAY);
      lastAt = event.timeStamp;
      lastPush = push;
      if (gliding) return event.preventDefault();
      const ahead = nextStop(measure(blockElements()), window.scrollY, window.innerHeight, event.deltaY > 0 ? 1 : -1);
      if (ahead === null) return;
      event.preventDefault();
      if (fresh) step(event.deltaY > 0 ? 1 : -1);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || calm()) return;
      const down = event.key === "PageDown" || event.key === "ArrowDown" || (event.key === " " && !event.shiftKey);
      const up = event.key === "PageUp" || event.key === "ArrowUp" || (event.key === " " && event.shiftKey);
      if ((!down && !up) || document.body.hasAttribute("data-scroll-locked") || (event.target as Element).closest?.(`${OWN_KEYS},${OWN_SCROLL}`)) return;
      if (gliding || step(down ? 1 : -1)) event.preventDefault();
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      stopGlide();
    };
  }, []);

  const go = (event: MouseEvent, index: number) => {
    event.preventDefault();
    const to = measure(blockElements())[index]?.top ?? 0;
    if (calm()) window.scrollTo({ top: to, behavior: "instant" });
    else glide(to);
  };
  const onDark = marks[current] === "argent";
  const shown = current > 0 && Boolean(names[marks[current] ?? ""]);

  return (
    <nav
      aria-label={label}
      data-slot="home-blocks"
      data-shown={shown ? "" : undefined}
      inert={!shown || undefined}
      className={cn(
        "fixed top-1/2 right-0 z-30 hidden -translate-y-1/2 transition-[translate] duration-500 ease-(--ease-spring) wide:block motion-reduce:transition-none [@media(pointer:coarse)]:hidden",
        !shown && "translate-x-full",
      )}
    >
      <ul>
        {marks.map((id, index) =>
          names[id] ? (
            <li key={id}>
              <a
                href={`#${id}`}
                aria-label={names[id]}
                aria-current={index === current ? "true" : undefined}
                onClick={(event) => go(event, index)}
                className={cn("group/mark relative flex h-8 w-10 items-center justify-end rounded-l-full no-underline", focusRing)}
              >
                <span aria-hidden="true" className="pointer-events-none absolute right-full mr-1 translate-x-2 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap text-ink opacity-0 glass transition-[opacity,translate] duration-200 group-hover/mark:translate-x-0 group-hover/mark:opacity-100 group-focus-visible/mark:translate-x-0 group-focus-visible/mark:opacity-100">
                  {names[id]}
                </span>
                {/* A ribbon that comes out of the edge, notched like the ones in a book. */}
                <span
                  className={cn(
                    "block h-2.5 transition-[width,background-color] duration-300 ease-(--ease-spring) [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,5px_50%)] motion-reduce:transition-none",
                    index === current ? "w-9" : "w-4 group-hover/mark:w-7",
                    onDark ? (index === current ? "bg-illustration-ochre" : "bg-paper/45") : index === current ? "bg-accent" : "bg-ink/25",
                  )}
                />
              </a>
            </li>
          ) : null,
        )}
      </ul>
    </nav>
  );
}

let running = 0;
const stopGlide = () => cancelAnimationFrame(running);

/** Leads the page to `to`, fast then gently to rest. */
function glide(to: number, done?: () => void) {
  stopGlide();
  const from = window.scrollY;
  const start = performance.now();
  const move = (now: number) => {
    const share = Math.min(1, Math.max(0, now - start) / GLIDE);
    window.scrollTo({ top: glideAt(from, to, share), behavior: "instant" });
    if (share < 1) running = requestAnimationFrame(move);
    else done?.();
  };
  running = requestAnimationFrame(move);
}
