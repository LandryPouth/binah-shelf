type Edition = { title: string; /** Its file in `public/hero-books`. */ cover: string };

/**
 * The books on the hero's shelf, in the order of its places (the edges first, then the piles). Chosen by
 * hand and the same for everyone (owner's decision of 01/01/2027): real books with their real French and
 * English titles, classics of the continent next to the ones readers here ask for. None is claimed to be in
 * stock: each opens the search for its title. Their covers come from Open Library (covers.openlibrary.org)
 * and are kept with the site, 200 px wide, so the hero asks nothing of the API or of another site.
 */
export const HERO_BOOKS: readonly { author: string; fr: Edition; en: Edition }[] = [
  {
    author: "Robert Kiyosaki",
    fr: { title: "Père riche, père pauvre", cover: "pere-riche-pere-pauvre" },
    en: { title: "Rich Dad Poor Dad", cover: "rich-dad-poor-dad" },
  },
  {
    author: "Ferdinand Oyono",
    fr: { title: "Une vie de boy", cover: "une-vie-de-boy" },
    en: { title: "Houseboy", cover: "houseboy" },
  },
  {
    author: "Guillaume Oyônô Mbia",
    fr: { title: "Trois prétendants… un mari", cover: "trois-pretendants-un-mari" },
    en: { title: "Three Suitors, One Husband", cover: "three-suitors-one-husband" },
  },
  {
    author: "Gaël Faye",
    fr: { title: "Petit Pays", cover: "petit-pays" },
    en: { title: "Small Country", cover: "small-country" },
  },
  {
    author: "Charles Duhigg",
    fr: { title: "Le pouvoir des habitudes", cover: "le-pouvoir-des-habitudes" },
    en: { title: "The Power of Habit", cover: "the-power-of-habit" },
  },
  {
    author: "Mariama Bâ",
    fr: { title: "Une si longue lettre", cover: "une-si-longue-lettre" },
    en: { title: "So Long a Letter", cover: "so-long-a-letter" },
  },
  {
    author: "Cheikh Hamidou Kane",
    fr: { title: "L’Aventure ambiguë", cover: "l-aventure-ambigue" },
    en: { title: "Ambiguous Adventure", cover: "ambiguous-adventure" },
  },
  {
    author: "Chinua Achebe",
    fr: { title: "Things Fall Apart", cover: "things-fall-apart" },
    en: { title: "Things Fall Apart", cover: "things-fall-apart" },
  },
  {
    author: "Camara Laye",
    fr: { title: "L’Enfant noir", cover: "l-enfant-noir" },
    en: { title: "The Dark Child", cover: "the-dark-child" },
  },
  {
    author: "Simon Sinek",
    fr: { title: "Start with Why", cover: "start-with-why" },
    en: { title: "Start with Why", cover: "start-with-why" },
  },
  {
    author: "Akio Morita",
    fr: { title: "Made in Japan", cover: "made-in-japan" },
    en: { title: "Made in Japan", cover: "made-in-japan" },
  },
  {
    author: "James Clear",
    fr: { title: "Atomic Habits", cover: "atomic-habits" },
    en: { title: "Atomic Habits", cover: "atomic-habits" },
  },
  {
    author: "W. Chan Kim",
    fr: { title: "Blue Ocean Strategy", cover: "blue-ocean-strategy" },
    en: { title: "Blue Ocean Strategy", cover: "blue-ocean-strategy" },
  },
  {
    author: "Tony Hsieh",
    fr: { title: "Delivering Happiness", cover: "delivering-happiness" },
    en: { title: "Delivering Happiness", cover: "delivering-happiness" },
  },
  {
    author: "George S. Clason",
    fr: { title: "L’homme le plus riche de Babylone", cover: "l-homme-le-plus-riche-de-babylone" },
    en: { title: "The Richest Man in Babylon", cover: "the-richest-man-in-babylon" },
  },
];
