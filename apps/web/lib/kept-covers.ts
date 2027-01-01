import { HERO_BOOKS } from "@/components/home/hero-books";

/** The covers kept with the site (the home's hero), by title. */
const KEPT = new Map(HERO_BOOKS.flatMap(({ fr, en }) => [fr, en]).map(({ title, cover }) => [title.toLowerCase(), `/hero-books/${cover}.webp`]));

/** A book's real cover: its own, or the one kept with the site. A copy's photo is not one: null. */
export function realCover(book: { title: string; photoUrl: string | null; photoIsCover: boolean }): string | null {
  return (book.photoIsCover ? book.photoUrl : null) ?? KEPT.get(book.title.toLowerCase()) ?? null;
}
