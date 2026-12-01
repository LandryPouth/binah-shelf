import type { ApiClient, BookPage } from "@binah/openapi-client";
import { api } from "./api";

/**
 * The book page of `slug` from the API, opened on the copy `listing` (absent: the API picks
 * the default copy; its answer's `listing.id` names the copy it chose), or null when the API
 * answers 404.
 */
export async function getBookPage(slug: string, listing: string | undefined, client: ApiClient = api): Promise<BookPage | null> {
  const { data, error, response } = await client.GET("/v1/books/{slug}", {
    params: { path: { slug }, query: listing === undefined ? {} : { listing } },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (error !== undefined || !data) {
    throw new Error(`GET /v1/books/${slug} failed with status ${response.status}`);
  }
  return data;
}

/**
 * The book page's canonical address: `/books/<slug>?listing=<the copy shown>` (none when the book
 * has no copy), keeping every other parameter of the address it came from (a shared link's
 * `utm_*`), in their order, after `listing`.
 */
export function canonicalBookHref(slug: string, listingId: string | undefined, params: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  if (listingId !== undefined) query.set("listing", listingId);
  for (const [key, value] of Object.entries(params)) {
    if (key === "listing" || value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) query.append(key, one);
  }
  const search = query.toString();
  return `/books/${encodeURIComponent(slug)}${search ? `?${search}` : ""}`;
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
