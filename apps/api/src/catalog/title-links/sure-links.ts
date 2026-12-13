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
/** At most this many editions of one work are read (a classic may have hundreds). */
export const WORK_EDITIONS_MAX = 50;

/** A title as the source publishes it: trimmed, never re-cased nor translated; null when empty, too long or on several lines. */
export function publishedTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.trim();
  if (title.length === 0 || title.length > TITLE_MAX || /[\u0000-\u001f\u007f]/.test(title)) return null;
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

/** The book's language: the catalogue's, else the edition's own when the catalogue has none. */
const baseLanguage = (bookLanguage: string | null, own: string | null) => bookLanguage ?? own;

/**
 * Open Library: the editions of the work of `own` (at most 50) that are sure links for a book in
 * `bookLanguage`: their own edition key, one known language other than the book's, a published
 * title, and an ISBN-13 of their own (not one of `own`'s). `translation_of` alone (a label, no
 * edition behind it) is never one.
 */
export function openLibrarySureLinks(own: OpenLibraryEdition, workEditions: readonly OpenLibraryEdition[], bookLanguage: string | null): SureLink[] {
  const language = baseLanguage(bookLanguage, openLibraryLanguage(own.languages));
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
export type WikidataRow = { ed?: { value: string }; other?: { value: string }; lang?: { value: string }; title?: { value: string }; edLang?: { value: string } };

const ITEM = /^http:\/\/www\.wikidata\.org\/entity\/(Q\d{1,12})$/;
const ISO_639_1 = /^[a-z]{2}$/;

/**
 * Wikidata: the other edition items of the work (at most 50) that are sure links: one ISO 639-1
 * language, one title, another language than the book's, and not the edition looked up itself. The
 * book's language is the catalogue's, else the looked-up edition's own when it has exactly one.
 */
export function wikidataSureLinks(rows: readonly WikidataRow[], bookLanguage: string | null): SureLink[] {
  const own = new Set<string>();
  const ownLanguages = new Set<string>();
  const items = new Map<string, { languages: Set<string>; titles: Set<string> }>();
  for (const r of rows) {
    const ed = r.ed && ITEM.exec(r.ed.value)?.[1];
    if (ed) own.add(ed);
    if (r.edLang) ownLanguages.add(r.edLang.value);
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
  const language = baseLanguage(bookLanguage, ownLanguages.size === 1 ? [...ownLanguages][0]! : null);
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
