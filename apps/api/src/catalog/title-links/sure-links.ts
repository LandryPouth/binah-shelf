import { isbn13Of } from '../isbn.js';

/**
 * The sure-link rule of story 15-05: a title in another language is written only when the open
 * source ties two **precise editions**, each with an id (an Open Library edition key, a Wikidata
 * item), one language with an ISO 639-1 code, and a published title. A work's label alone, a title
 * with no edition behind it, an edition with no language (or two), or one in the book's own
 * language: nothing. A missed link costs nothing; a wrong one shows a wrong title to every reader.
 * Pure: the adapters fetch, this decides.
 */

export type OpenSourceName = 'OPEN_LIBRARY' | 'WIKIDATA';

/** A title the open source holds for the book, as 15-03's `createAlias` takes it. */
export type SureLink = { title: string; language: string; source: OpenSourceName; sourceRef: string };

/** Titles are copied as published, at most this long (a book's own title's limit). */
export const TITLE_MAX = 200;
/**
 * At most this many editions of one work are read (a classic may have hundreds), in Open Library's
 * own order: a translation further down the list is missed (accepted, review round 1, P3-5).
 */
export const WORK_EDITIONS_MAX = 50;
/** At most this many titles per language are written for one edition (review round 1, P3-7). */
export const TITLES_PER_LANGUAGE = 2;

/** A title as the source publishes it: trimmed, never re-cased nor translated; null when empty, too long or on several lines. */
export function publishedTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.trim();
  if (title.length === 0 || title.length > TITLE_MAX || /\p{Cc}/u.test(title)) return null;
  return title;
}

/** Open Library's language keys (MARC 21 codes) and their ISO 639-1 code: the languages a book here may be in or translated to. */
const MARC_TO_ISO: Readonly<Record<string, string>> = {
  eng: 'en', fre: 'fr', ger: 'de', spa: 'es', ita: 'it', por: 'pt', dut: 'nl', ara: 'ar', rus: 'ru', chi: 'zh', jpn: 'ja',
  pol: 'pl', swe: 'sv', dan: 'da', nor: 'no', fin: 'fi', gre: 'el', tur: 'tr', heb: 'he', hin: 'hi', kor: 'ko', cze: 'cs',
  hun: 'hu', rum: 'ro', cat: 'ca', swa: 'sw', lin: 'ln', wol: 'wo', hau: 'ha', yor: 'yo', ibo: 'ig', ful: 'ff', zul: 'zu',
};

/** The one language of an Open Library edition (`languages: [{ key: '/languages/fre' }]`), as ISO 639-1; null when none, several or unknown. */
export function openLibraryLanguage(languages: unknown): string | null {
  if (!Array.isArray(languages)) return null;
  const codes = new Set<string | null>();
  for (const entry of languages) {
    const key = (entry as { key?: unknown } | null)?.key;
    const marc = typeof key === 'string' ? /^\/languages\/([a-z]{3})$/.exec(key)?.[1] : undefined;
    codes.add(marc ? (MARC_TO_ISO[marc] ?? null) : null);
  }
  return codes.size === 1 ? [...codes][0]! : null;
}

/** An Open Library edition, as `/isbn/{isbn}.json` and `/works/{id}/editions.json` give it (only what is read). */
export type OpenLibraryEdition = {
  key?: unknown;
  title?: unknown;
  languages?: unknown;
  isbn_13?: unknown;
  isbn_10?: unknown;
  works?: unknown;
  translation_of?: unknown;
  translated_from?: unknown;
};

const EDITION_KEY = /^\/books\/(OL\d{1,12}M)$/;

/** The ISBN-13s an edition carries (its ISBN-10s read as ISBN-13), valid check digits only. */
function isbnsOf(edition: OpenLibraryEdition): Set<string> {
  const all = [edition.isbn_13, edition.isbn_10].flatMap((list) => (Array.isArray(list) ? list : []));
  return new Set(all.flatMap((raw) => (typeof raw === 'string' ? [isbn13Of(raw)] : [])).filter((isbn): isbn is string => isbn !== null));
}

/** The book the looked-up edition is supposed to be: its catalogue language and its own title. */
export type BookKeys = { language: string | null; title: string };

/** The book's language: the catalogue's, else the edition's own when the catalogue has none. */
const baseLanguage = (bookLanguage: string | null, own: string | null) => bookLanguage ?? own;

/** A title's letters for comparing two spellings: accents, case and punctuation dropped (close to SQL's `binah_normalise`). */
export function titleKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Whether an edition titled `editionTitle` is this book (review round 1, P2-3): the same letters,
 * or one of the two followed by a subtitle (« Une vie de boy : roman »). A wrong or borrowed ISBN
 * would otherwise give the book the titles of another work, at full weight.
 */
export function isThisBook(editionTitle: unknown, bookTitle: string): boolean {
  if (typeof editionTitle !== 'string') return false;
  const [a, b] = [titleKey(editionTitle), titleKey(bookTitle)];
  if (a.length === 0 || b.length === 0) return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}

/**
 * At most `perLanguage` titles per language (review round 1, P3-7), the most frequent first (a
 * title several editions carry before a one-off), ties in the order given; one link per spelling.
 */
export function capPerLanguage(links: readonly SureLink[], perLanguage = TITLES_PER_LANGUAGE): SureLink[] {
  const byLanguage = new Map<string, Map<string, { link: SureLink; count: number; order: number }>>();
  links.forEach((link, order) => {
    const titles = byLanguage.get(link.language) ?? new Map();
    byLanguage.set(link.language, titles);
    const key = titleKey(link.title);
    const seen = titles.get(key);
    if (seen) seen.count++;
    else titles.set(key, { link, count: 1, order });
  });
  return [...byLanguage.values()]
    .flatMap((titles) => [...titles.values()].sort((x, y) => y.count - x.count || x.order - y.order).slice(0, perLanguage))
    .sort((x, y) => x.order - y.order)
    .map((entry) => entry.link);
}

/**
 * Open Library: the editions of the work of `own` (at most 50) that are sure links for `book`:
 * their own edition key, one known language other than the book's, a published title, and an
 * ISBN-13 of their own (not one of `own`'s). `translation_of` alone (a label, no edition behind
 * it) is never one. Nothing when `own` is not this book (its title differs) or belongs to several
 * works (an omnibus).
 */
export function openLibrarySureLinks(own: OpenLibraryEdition, workEditions: readonly OpenLibraryEdition[], book: BookKeys): SureLink[] {
  if (!isThisBook(own.title, book.title)) return [];
  if (Array.isArray(own.works) && own.works.length !== 1) return [];
  const language = baseLanguage(book.language, openLibraryLanguage(own.languages));
  if (!language) return [];
  const ownKey = typeof own.key === 'string' ? own.key : null;
  const ownIsbns = isbnsOf(own);
  const links: SureLink[] = [];
  for (const other of workEditions.slice(0, WORK_EDITIONS_MAX)) {
    const ref = typeof other.key === 'string' && other.key !== ownKey ? EDITION_KEY.exec(other.key)?.[1] : undefined;
    const otherLanguage = openLibraryLanguage(other.languages);
    const title = publishedTitle(other.title);
    const isbns = [...isbnsOf(other)].filter((isbn) => !ownIsbns.has(isbn));
    if (!ref || !otherLanguage || otherLanguage === language || !title || isbns.length === 0) continue;
    links.push({ title, language: otherLanguage, source: 'OPEN_LIBRARY', sourceRef: ref });
  }
  return links;
}

/** One row of the SPARQL answer (`wikidata-title-links.ts`): the edition found by ISBN, another edition of its work, that one's language code (P407 → P218) and title (P1476). */
export type WikidataRow = {
  ed?: { value: string };
  work?: { value: string };
  other?: { value: string };
  lang?: { value: string };
  title?: { value: string };
  edLang?: { value: string };
  edTitle?: { value: string };
};

const ITEM = /^http:\/\/www\.wikidata\.org\/entity\/(Q\d{1,12})$/;
const ISO_639_1 = /^[a-z]{2}$/;

/**
 * Wikidata: the other edition items of the work (at most 50) that are sure links: one ISO 639-1
 * language, one title, another language than the book's, and not the edition looked up itself. The
 * book's language is the catalogue's, else the looked-up edition's own when it has exactly one.
 * Nothing when no title (P1476) of the edition looked up is this book's, or when it belongs to
 * several works.
 */
export function wikidataSureLinks(rows: readonly WikidataRow[], book: BookKeys): SureLink[] {
  const own = new Set<string>();
  const ownLanguages = new Set<string>();
  const ownTitles = new Set<string>();
  const works = new Set<string>();
  const items = new Map<string, { languages: Set<string>; titles: Set<string> }>();
  for (const r of rows) {
    const ed = r.ed && ITEM.exec(r.ed.value)?.[1];
    if (ed) own.add(ed);
    if (r.edLang) ownLanguages.add(r.edLang.value);
    if (r.edTitle) ownTitles.add(r.edTitle.value);
    if (r.work) works.add(r.work.value);
    const other = r.other && ITEM.exec(r.other.value)?.[1];
    if (!other) continue;
    const item = items.get(other) ?? { languages: new Set(), titles: new Set() };
    if (!items.has(other)) {
      if (items.size >= WORK_EDITIONS_MAX) continue;
      items.set(other, item);
    }
    item.languages.add(r.lang?.value ?? '');
    item.titles.add(r.title?.value ?? '');
  }
  if (works.size > 1 || ![...ownTitles].some((title) => isThisBook(title, book.title))) return [];
  const language = baseLanguage(book.language, ownLanguages.size === 1 ? [...ownLanguages][0]! : null);
  if (!language) return [];
  const links: SureLink[] = [];
  for (const [qid, item] of items) {
    if (own.has(qid) || item.languages.size !== 1 || item.titles.size !== 1) continue;
    const otherLanguage = [...item.languages][0]!;
    const title = publishedTitle([...item.titles][0]);
    if (!ISO_639_1.test(otherLanguage) || otherLanguage === language || !title) continue;
    links.push({ title, language: otherLanguage, source: 'WIKIDATA', sourceRef: qid });
  }
  return links;
}

/**
 * Every hyphenation of an ISBN-13 (`978-2-07-061275-8`): Wikidata stores P212 hyphenated, with
 * group, publisher and title of lengths only the ISBN agency's ranges tell; the 9 digits after the
 * prefix split into three non-empty parts in 28 ways, all asked at once.
 */
export function isbnHyphenations(isbn13: string): string[] {
  const prefix = isbn13.slice(0, 3);
  const body = isbn13.slice(3, 12);
  const check = isbn13.slice(12);
  const forms: string[] = [];
  for (let a = 1; a < body.length - 1; a++)
    for (let b = a + 1; b < body.length; b++) forms.push(`${prefix}-${body.slice(0, a)}-${body.slice(a, b)}-${body.slice(b)}-${check}`);
  return forms;
}
