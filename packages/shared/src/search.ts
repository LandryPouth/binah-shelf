/**
 * The search's bounds (story 06-01), one source for the API that enforces them and the web
 * that stays inside them: the page shows its placeholder for a query out of bounds, the bar
 * keeps only a query the page searches, and no link asks for a page the API refuses.
 */
export const SEARCH_RULES = {
  /** A query, trimmed and with its spaces collapsed, has 1 to this many characters. */
  queryMax: 100,
  /** The live search (story 06-05) asks from this many characters; below, it sends nothing. */
  suggestMin: 2,
  /** Copies per page. */
  pageSize: 24,
  /** Far beyond any real catalogue; bounds the OFFSET a `?page=` request can ask for. */
  maxPage: 1000,
} as const;

/** The query as the search reads it: trimmed, spaces collapsed; null when out of bounds. */
export function searchQueryText(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim().replace(/\s+/g, ' ');
  // A control character left once the spaces are collapsed (a NUL byte, an escape): the API refuses it.
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  return text.length === 0 || text.length > SEARCH_RULES.queryMax ? null : text;
}

/** The query the live search asks about: the search's own reading, from `suggestMin` characters; null below or out of bounds. */
export function suggestQueryText(raw: string | null | undefined): string | null {
  const text = searchQueryText(raw);
  return text !== null && text.length >= SEARCH_RULES.suggestMin ? text : null;
}
