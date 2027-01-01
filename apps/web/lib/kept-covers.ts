import { HERO_BOOKS } from "@/components/home/hero-books";

/** Books much asked for whose record has no cover yet: theirs, kept with the site (Open Library), by title. */
const OTHERS: readonly (readonly [cover: string, ...titles: string[]])[] = [
  ["marketing-management", "Marketing management"],
  ["profit-first", "Profit First"],
  ["this-is-marketing", "This Is Marketing"],
  ["the-mystery-of-capital", "The Mystery of Capital"],
  ["how-to-win-friends", "How to Win Friends and Influence People"],
  ["le-vieux-negre-et-la-medaille", "Le Vieux Nègre et la médaille"],
  ["capitalism-and-freedom", "Capitalism and Freedom"],
  ["capitalisme-et-liberte", "Capitalisme et liberté"],
  ["principles-of-marketing", "Principles of Marketing"],
  ["creativity-inc", "Creativity, Inc"],
  ["coeur-du-sahel", "Cœur du Sahel"],
  ["la-bible-de-jerusalem", "La Bible de Jérusalem"],
  ["sous-la-cendre-le-feu", "Sous la cendre le feu"],
  ["radical-candor", "Radical Candor"],
  ["the-everything-store", "The Everything Store"],
  ["the-100-startup", "The $100 Startup"],
];

/** The covers kept with the site (the home's hero, then the others), by title. */
const KEPT = new Map([
  ...OTHERS.flatMap(([cover, ...titles]) => titles.map((title) => [title.toLowerCase(), `/hero-books/${cover}.webp`] as const)),
  ...HERO_BOOKS.flatMap(({ fr, en }) => [fr, en]).map(({ title, cover }) => [title.toLowerCase(), `/hero-books/${cover}.webp`] as const),
]);

/** A book's real cover: its own, or the one kept with the site. A copy's photo is not one: null. */
export function realCover(book: { title: string; photoUrl: string | null; photoIsCover: boolean }): string | null {
  return (book.photoIsCover ? book.photoUrl : null) ?? KEPT.get(book.title.toLowerCase()) ?? null;
}
