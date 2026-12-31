import type { ApiClient, BookPage } from "@binah/openapi-client";
import { api } from "./api";
import { DEFAULT_LOCALE, type Locale } from "./locale";

/**
 * The book page of `slug` from the API, every offer of the book (story 04-09), or null when the
 * API answers 404. A `?listing=` of the address is the page's anchor: the API never reads it.
 */
export async function getBookPage(slug: string, client: ApiClient = api, locale: Locale = DEFAULT_LOCALE): Promise<BookPage | null> {
  // The page's language (story 12-04): each offer's description comes in it when translated.
  const { data, error, response } = await client.GET("/v1/books/{slug}", {
    params: { path: { slug }, header: { "accept-language": locale } },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (error !== undefined || !data) {
    throw new Error(`GET /v1/books/${slug} failed with status ${response.status}`);
  }
  return data;
}

/** The offer an address marks (`?listing=<id>`, story 04-09): its id when it is one of `offers`, else null (sold out, withdrawn, another book's, malformed). */
export function markedOffer(listing: string | string[] | undefined, offers: { listingId: string }[]): string | null {
  // Ids as Postgres writes them (lower case): an upper-case link marks the same offer.
  const id = (Array.isArray(listing) ? listing[0] : listing)?.toLowerCase();
  return id !== undefined && offers.some((offer) => offer.listingId === id) ? id : null;
}

/** What the choice of language reads of an offer (story 15-13). */
type LanguageOffer = { listingId: string; store: { slug: string }; priceXaf: number; language: string | null };

/** `?language=` for the copies of no known language. */
export const UNKNOWN_LANGUAGE = "unknown";

export type LanguageChoice = { key: string; language: string | null; count: number };

const keyOf = (language: string | null) => language ?? UNKNOWN_LANGUAGE;

/**
 * The choices above the offers (story 15-13): each language with its number of copies, the page's
 * first, then by code, the copies of no known language last. Empty when the copies are all of one
 * language (or all of none): no choice.
 */
export function languageChoices(offers: Array<{ language: string | null }>, pageLanguage: Locale): LanguageChoice[] {
  const counts = new Map<string, LanguageChoice>();
  for (const { language } of offers) {
    const key = keyOf(language);
    counts.set(key, { key, language, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  if (counts.size < 2) return [];
  const rank = (choice: LanguageChoice) => (choice.language === pageLanguage ? 0 : choice.language === null ? 2 : 1);
  return [...counts.values()].sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
}

/**
 * The offers `?language=` keeps (story 15-13), with their shops and their price range; null when the
 * address asks no language the page honours: none, a repeated one, one with no copy here, a page
 * whose copies are all of one language, or a marked copy (`?listing=`) of another language.
 */
export function offersIn<T extends LanguageOffer>(offers: T[], asked: string | string[] | undefined, marked: string | null) {
  if (typeof asked !== "string" || new Set(offers.map((o) => keyOf(o.language))).size < 2) return null;
  const kept = offers.filter((o) => keyOf(o.language) === asked);
  if (!kept.length || (marked !== null && !kept.some((o) => o.listingId === marked))) return null;
  const prices = kept.map((o) => o.priceXaf);
  return {
    chosen: asked,
    offers: kept,
    shopsCount: new Set(kept.map((o) => o.store.slug)).size,
    minPriceXaf: Math.min(...prices),
    maxPriceXaf: Math.max(...prices),
  };
}

/** A sentence ends at « . ! ? … » before a space, never after an initial or a title (« M. », « Dr. »), or at « : ». */
const SENTENCE_END = /(?<!(?:^|[\s(«])(?:\p{Lu}|Mme|Mlle|Mgr|Dr|Pr|St|Ste))([.!?…])\s|\s:\s/u;

/**
 * The « Résumé » row's value: the summary's first sentence, at most about 60 characters (the
 * row is a button: its name is read whole). Never empty while the summary has text: when the
 * first sentence is, the start of the text instead.
 */
export function teaser(summary: string): string {
  const text = summary.trim();
  const end = SENTENCE_END.exec(text);
  const first = end ? text.slice(0, end.index + (end[1] ? 1 : 0)).trim() : text;
  const sentence = first === "" ? text : first;
  if (sentence.length <= 60) return sentence;
  const cut = sentence.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > 30 ? space : 60).replace(/[\s,;:]+$/, "")}…`;
}
