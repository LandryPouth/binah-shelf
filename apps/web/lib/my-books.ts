import type { BookCondition, MyListing } from "@binah/openapi-client";
import { tidyListingText } from "@binah/shared";
import { type BookErrors, type BookValues, bookBody, bookOf, checkBook } from "./book-fields";
import { type BookRefusal, type CopyErrors, type CopyValues, checkCopy, readPrice, readRefusal } from "./seller-listings";
import { fetchWithSession } from "./session-client";

/**
 * « Mes livres » (story 04-06, boards Vendeur-stock and Vendeur-stock-mobile): the chips that
 * filter the seller's copies, and the browser side of an edit, a withdrawal, a publication and a
 * deletion, through the site's own origin (`/api/v1/*`). The API decides; the checks of the form
 * (`checkCopy`) come first.
 */

/**
 * The chips, in the board's order: « Tout », « Occasion », « Brouillons », then this story's own,
 * shown only when they hold a copy. Epic 05 (story 05-04) puts « Stock bas », « Épuisés »,
 * « Réservés » after « Tout ». The key is the URL's `?filtre=`.
 */
export const BOOK_FILTERS = ["tout", "occasion", "brouillons", "en-attente", "retires", "refusees"] as const;
export type BookFilter = (typeof BOOK_FILTERS)[number];
/** Chips shown only when their count is above zero. */
const SHOWN_WHEN_ANY: readonly BookFilter[] = ["en-attente", "retires", "refusees"];

const KEEPS: Record<BookFilter, (copy: Pick<MyListing, "state" | "condition">) => boolean> = {
  tout: () => true,
  occasion: (copy) => copy.condition !== "NEW",
  brouillons: (copy) => copy.state === "DRAFT",
  "en-attente": (copy) => copy.state === "WAITING_REVIEW",
  retires: (copy) => copy.state === "WITHDRAWN",
  refusees: (copy) => copy.state === "REFUSED",
};

/** The URL's `?filtre=`, « Tout » when missing or unknown. */
export function readFilter(value: string | string[] | undefined): BookFilter {
  const one = Array.isArray(value) ? value[0] : value;
  return (BOOK_FILTERS as readonly string[]).includes(one ?? "") ? (one as BookFilter) : "tout";
}

export const keeps = (filter: BookFilter, copy: Pick<MyListing, "state" | "condition">) => KEEPS[filter](copy);

/** The chips to show with their counts: the board's three always, the others when they hold a copy (or are the one chosen). */
export function chipsOf(items: Array<Pick<MyListing, "state" | "condition">>, chosen: BookFilter): Array<{ filter: BookFilter; count: number }> {
  return BOOK_FILTERS.map((filter) => ({ filter, count: items.filter(KEEPS[filter]).length })).filter(
    ({ filter, count }) => !SHOWN_WHEN_ANY.includes(filter) || count > 0 || filter === chosen,
  );
}

/** The href of a chip: « Tout » is the page itself. */
export const filterHref = (base: string, filter: BookFilter) => (filter === "tout" ? base : `${base}?filtre=${filter}`);

/** What the edit view may do with a copy in each state. */
export function actionsOf(copy: Pick<MyListing, "state" | "status" | "deletable">) {
  const published = copy.state === "ONLINE" || copy.state === "SOLD_OUT" || copy.state === "WAITING_REVIEW";
  const withdrawn = copy.status === "WITHDRAWN";
  return {
    withdraw: published,
    /** « Publier sur ma vitrine » a draft, « Remettre en ligne » a withdrawn copy (once it has a book again, if refused). */
    publish: copy.state === "DRAFT" || copy.state === "WITHDRAWN" || copy.state === "REFUSED" ? (withdrawn ? ("republish" as const) : ("publish" as const)) : null,
    /** « Supprimer le brouillon », or « Supprimer ce livre » for a refused reference's copy (D1, 05/12). */
    remove: copy.deletable ? (copy.state === "REFUSED" ? ("removeRefused" as const) : ("remove" as const)) : null,
  };
}

/** « Le livre » of a copy, as the edit view opens it (story 04-07). */
export const bookValuesOf = (copy: MyListing): BookValues =>
  bookOf({
    title: copy.book.title,
    author: copy.book.author,
    publisher: copy.edition.publisher,
    publishedYear: copy.edition.publishedYear,
    isbn: copy.edition.isbn,
    language: copy.book.language,
    rayon: copy.book.rayon,
    pages: copy.edition.pages,
  });

/** The form's values from a copy. */
export const valuesOf = (copy: MyListing): CopyValues => ({
  condition: copy.condition,
  description: copy.description ?? "",
  price: String(copy.priceXaf),
  quantity: copy.quantity,
  sellerRef: copy.sellerRef ?? "",
});

export type EditFailure = "notApproved" | "gone" | "refused" | "notDeletable" | "stockHistory" | "conflict" | "rateLimited" | "failed";
export type EditOutcome =
  | { ok: true; listing: MyListing | null }
  | ({ ok: false; signedOut?: true; form?: EditFailure } & Partial<BookRefusal> & { fields: CopyErrors });

/** A request to `/api/v1/seller/listings/…`, read into an outcome. */
async function call(path: string, init: RequestInit, send: typeof fetch): Promise<EditOutcome> {
  let res: Response;
  try {
    res = await fetchWithSession(`/api/v1/seller/listings/${path}`, { credentials: "same-origin", ...init }, send);
  } catch {
    return { ok: false, fields: {}, form: "failed" };
  }
  if (res.status === 204) return { ok: true, listing: null };
  if (res.ok) return { ok: true, listing: (await res.json()) as MyListing };
  if (res.status === 401) return { ok: false, signedOut: true, fields: {} };
  if (res.status === 429) return { ok: false, fields: {}, form: "rateLimited" };
  if (res.status === 403) return { ok: false, fields: {}, form: "notApproved" };
  const error = ((await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } }).error;
  switch (error?.code) {
    case "LISTING_NOT_FOUND":
      return { ok: false, fields: {}, form: "gone" };
    // The copy's book was refused by the desk (a reference proposed before story 04-07): correct « Le livre », then publish.
    case "REFERENCE_REFUSED":
      return { ok: false, fields: {}, form: "refused" };
    case "LISTING_NOT_DELETABLE":
      return { ok: false, fields: {}, form: "notDeletable" };
    // Its stock was corrected (story 05-01): its history is kept, the copy too.
    case "STOCK_HISTORY_KEPT":
      return { ok: false, fields: {}, form: "stockHistory" };
    // The copy changed meanwhile, or the desk decided its pending reference while the edit ran (REFERENCE_DECIDED): the page is read again.
    case "NOT_PUBLISHED":
    case "ALREADY_PUBLISHED":
    case "REFERENCE_DECIDED":
      return { ok: false, fields: {}, form: "conflict" };
    default: {
      const refusal = readRefusal(error);
      return refusal ? { ok: false, ...refusal } : { ok: false, fields: {}, form: "failed" };
    }
  }
}

/**
 * « Enregistrer »: the copy's fields as the form holds them, its photos in order. `book`: « Le
 * livre » when it changed (story 04-07), sent with the suggestion tapped as the hint (the copy's
 * edition when none was tapped); the API may move
 * the copy to another work or edition. Empty texts are cleared (`null`). No quantity (epic 05).
 */
export async function saveListing(
  copy: Pick<MyListing, "id" | "edition">,
  book: { values: BookValues; fromEditionId: string | null } | null,
  values: CopyValues,
  photoUploadIds: string[],
  send: typeof fetch = fetch,
): Promise<EditOutcome> {
  const fields = checkCopy(values);
  const bookErrors: BookErrors = book ? checkBook(book.values) : {};
  if (Object.keys(fields).length || Object.keys(bookErrors).length) return { ok: false, fields, book: bookErrors };
  const body = {
    ...(book && { book: bookBody(book.values), fromEditionId: book.fromEditionId ?? copy.edition.id }),
    condition: values.condition as BookCondition,
    priceXaf: readPrice(values.price),
    description: tidyListingText(values.description) || null,
    sellerRef: tidyListingText(values.sellerRef) || null,
    photoUploadIds,
  };
  return call(copy.id, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }, send);
}

/** « Retirer de la vente ». */
export const withdrawListing = (id: string, send: typeof fetch = fetch) => call(`${id}/withdraw`, { method: "POST" }, send);
/** « Publier sur ma vitrine » a draft, « Remettre en ligne » a withdrawn copy. */
export const publishListing = (id: string, send: typeof fetch = fetch) => call(`${id}/publish`, { method: "POST" }, send);
/** « Supprimer le brouillon », or a refused reference's copy. */
export const deleteListing = (id: string, send: typeof fetch = fetch) => call(id, { method: "DELETE" }, send);

/**
 * « Autres « bon état » : 2 000 – 3 500 F » (story 04-06): the other shops' range for the work of an
 * edition (every edition counted, story 04-07) in a condition; null when there is none to say (fewer than three shops) or the question failed.
 */
export async function getPriceRange(editionId: string, condition: BookCondition, signal?: AbortSignal, send: typeof fetch = fetch): Promise<{ minXaf: number; maxXaf: number } | null> {
  try {
    const res = await fetchWithSession(
      `/api/v1/seller/editions/${encodeURIComponent(editionId)}/price-range?condition=${encodeURIComponent(condition)}`,
      { credentials: "same-origin", signal },
      send,
    );
    if (!res.ok) return null;
    return ((await res.json()) as { range: { minXaf: number; maxXaf: number } | null }).range;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return null;
  }
}
