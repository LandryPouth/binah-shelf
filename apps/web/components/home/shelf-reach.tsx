"use client";

import { useEffect, useRef } from "react";

/** How far the nearest book comes out (px), and how wide the hand is: books within about two of these move. */
const REACH = 32;
const SPREAD = 95;
/** Away from the shelf (over the hero's words) the books only stir. */
const FAR = 0.35;
/** The card of a book keeps this far (px) from the screen's edges and from the top bar. */
const MARGIN = 12;

/**
 * A hand running along the shelf: while a mouse moves over the hero, the books near it come out
 * of the row and take colour, the nearest the most (`--lift` and `--near`, read by each spine), and the drawn
 * bookshop behind the words lights up under it (`--light*`, read by hero-wall.tsx). Not for a finger, nor with
 * reduced motion. Without JavaScript a book still comes out on hover and focus (CSS).
 *
 * It also keeps each book's card whole on the screen (`--card-x`, `--card-y`): measured as the mouse or
 * the focus reaches the book, before the card shows.
 */
export function ShelfReach() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const room = mark.current?.parentElement;
    if (!room) return;
    const keepWhole = (event: Event) => {
      const book = (event.target as Element).closest("li");
      const card = book?.querySelector<HTMLElement>(":scope > [data-slot=shelf-card]");
      if (!book || !card) return;
      const box = book.getBoundingClientRect();
      const left = box.left + card.offsetLeft;
      const top = box.top + card.offsetTop;
      const roof = (document.querySelector("[data-slot=top-nav]")?.getBoundingClientRect().bottom ?? 0) + MARGIN;
      const widest = document.documentElement.clientWidth - MARGIN - card.offsetWidth;
      card.style.setProperty("--card-x", `${Math.round(Math.max(MARGIN, Math.min(widest, left)) - left)}px`);
      card.style.setProperty("--card-y", `${Math.round(Math.max(roof, top) - top)}px`);
    };
    room.addEventListener("pointerover", keepWhole);
    room.addEventListener("focusin", keepWhole);
    return () => {
      room.removeEventListener("pointerover", keepWhole);
      room.removeEventListener("focusin", keepWhole);
    };
  }, []);
  useEffect(() => {
    const room = mark.current?.parentElement;
    const hero = room?.closest("section");
    if (!room || !hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const places = Array.from(room.querySelectorAll<HTMLElement>("[data-place]"));
    let frame = 0;
    const reach = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const { clientX, clientY } = event;
      const area = hero.getBoundingClientRect();
      hero.style.setProperty("--light-x", `${(clientX - area.left).toFixed(0)}px`);
      hero.style.setProperty("--light-y", `${(clientY - area.top).toFixed(0)}px`);
      hero.style.setProperty("--light", "1");
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const near = clientY >= room.getBoundingClientRect().top ? 1 : FAR;
        const centres = places.map((place) => {
          const box = place.getBoundingClientRect();
          return box.left + box.width / 2;
        });
        places.forEach((place, index) => {
          const close = near * Math.exp(-(((clientX - centres[index]!) / SPREAD) ** 2));
          place.style.setProperty("--lift", `${(-REACH * close).toFixed(1)}px`);
          place.style.setProperty("--near", close.toFixed(2));
        });
      });
    };
    const rest = () => {
      cancelAnimationFrame(frame);
      hero.style.removeProperty("--light");
      for (const place of places) {
        place.style.removeProperty("--lift");
        place.style.removeProperty("--near");
      }
    };
    hero.addEventListener("pointermove", reach);
    hero.addEventListener("pointerleave", rest);
    return () => {
      rest();
      hero.removeEventListener("pointermove", reach);
      hero.removeEventListener("pointerleave", rest);
    };
  }, []);
  return <span ref={mark} hidden />;
}
