"use client";

import { useEffect, useRef } from "react";

/**
 * The lamp behind the hero (board Main, `.lamp`): a glow that wanders slowly on its own
 * (`bs-drift`, 16 s) and, while a mouse moves over the hero, follows it (0.3 s ease-out).
 * Only `translate` moves, on a box the hero's size, so the percentages are positions in the
 * hero; the box is clipped to the page's width (gutters included), so it never widens the
 * page. With reduced motion: still, where the board leaves it (70 %, 40 %), and it does not
 * follow the pointer.
 */
export function HeroLamp() {
  const lamp = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = lamp.current;
    const hero = box?.closest("section");
    if (!box || !hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const follow = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const area = box.parentElement!.getBoundingClientRect();
      box.style.setProperty("--lamp-x", `${(((event.clientX - area.left) / area.width) * 100).toFixed(1)}%`);
      box.style.setProperty("--lamp-y", `${(((event.clientY - area.top) / area.height) * 100).toFixed(1)}%`);
      box.dataset.follow = "";
    };
    const rest = () => {
      delete box.dataset.follow;
      box.style.removeProperty("--lamp-x");
      box.style.removeProperty("--lamp-y");
    };
    hero.addEventListener("pointermove", follow);
    hero.addEventListener("pointerleave", rest);
    return () => {
      hero.removeEventListener("pointermove", follow);
      hero.removeEventListener("pointerleave", rest);
    };
  }, []);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -inset-x-[18px] -top-24 bottom-0 -z-10 overflow-hidden desktop:-inset-x-10">
      <div
        ref={lamp}
        data-slot="hero-lamp"
        style={{ translate: "var(--lamp-x, 70%) var(--lamp-y, 40%)" }}
        className="absolute inset-0 motion-safe:animate-bs-drift motion-safe:transition-[translate] motion-safe:duration-300 motion-safe:ease-out data-follow:animate-none"
      >
        <div className="absolute top-0 left-0 size-[640px] -translate-1/2 rounded-full bg-radial from-illustration-rose/35 via-illustration-indigo/15 to-transparent to-70% desktop:size-[860px]" />
      </div>
    </div>
  );
}
