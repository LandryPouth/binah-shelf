import type { BookCondition, MyListing } from "@binah/openapi-client";
import { PHOTO_RULES, tidyListingText } from "@binah/shared";
import { type CopyErrors, type CopyValues, checkCopy, readPrice } from "./seller-listings";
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
  occasion: (copy) => copy.condition !== PHOTO_RULES.optionalFor,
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
    /** A draft, or any copy of a refused reference (a withdrawn one too, review P2-1), picks its book again. */
    changeEdition: copy.state === "DRAFT" || copy.state === "REFUSED",
    withdraw: published,
    /** « Publier sur ma vitrine » a draft, « Remettre en ligne » a withdrawn copy (once it has a book again, if refused). */
    publish: copy.state === "DRAFT" || copy.state === "WITHDRAWN" || copy.state === "REFUSED" ? (withdrawn ? ("republish" as const) : ("publish" as const)) : null,
    /** « Supprimer le brouillon », or « Supprimer ce livre » for a refused reference's copy (D1, 05/12). */
    remove: copy.deletable ? (copy.state === "REFUSED" ? ("removeRefused" as const) : ("remove" as const)) : null,
  };
}

/** The form's values from a copy. */
export const valuesOf = (copy: MyListing): CopyValues => ({
  condition: copy.condition,
  description: copy.description ?? "",
  price: String(copy.priceXaf),
  quantity: copy.quantity,
  sellerRef: copy.sellerRef ?? "",
});

export type EditFailure = "notApproved" | "gone" | "editionGone" | "editionLocked" | "refused" | "notDeletable" | "conflict" | "rateLimited" | "failed";
export type EditOutcome = { ok: true; listing: MyListing | null } | { ok: false; signedOut?: true; fields: CopyErrors; form?: EditFailure };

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
    case "PHOTO_REQUIRED":
      return { ok: false, fields: { photos: "photoMissing" } };
    case "PHOTO_NOT_AVAILABLE":
      return { ok: false, fields: { photos: "photoGone" } };
    case "EDITION_NOT_FOUND":
    case "REFERENCE_DECIDED":
      return { ok: false, fields: { edition: "editionMissing" }, form: "editionGone" };
    case "REFERENCE_REFUSED":
      return { ok: false, fields: { edition: "editionMissing" }, form: "refused" };
    case "EDITION_LOCKED":
      return { ok: false, fields: {}, form: "editionLocked" };
    case "LISTING_NOT_DELETABLE":
      return { ok: false, fields: {}, form: "notDeletable" };
    case "NOT_PUBLISHED":
    case "ALREADY_PUBLISHED":
      return { ok: false, fields: {}, form: "conflict" };
    case "VALIDATION_FAILED": {
      const named = new Set(Array.isArray(error.details) ? error.details.map((d) => (d as { field?: unknown })?.field) : []);
      const fields: CopyErrors = {};
      if (named.has("priceXaf")) fields.price = "priceInvalid";
      if (named.has("description")) fields.description = "defectsMissing";
      if (named.has("sellerRef")) fields.sellerRef = "refLong";
      if (named.has("condition")) fields.condition = "conditionMissing";
      if (Object.keys(fields).length) return { ok: false, fields };
      return { ok: false, fields: {}, form: "failed" };
    }
    default:
      return { ok: false, fields: {}, form: "failed" };
  }
}

/**
 * « Enregistrer »: the copy's fields as the form holds them (`editionId` only when a draft picked
 * another), its photos in order. Empty texts are cleared (`null`). No quantity (epic 05).
 */
export async function saveListing(
  copy: Pick<MyListing, "id" | "edition">,
  editionId: string | null,
  values: CopyValues,
  photoUploadIds: string[],
  send: typeof fetch = fetch,
): Promise<EditOutcome> {
  const fields = checkCopy(editionId, values);
  if (Object.keys(fields).length) return { ok: false, fields };
  const body = {
    ...(editionId && editionId !== copy.edition.id && { editionId }),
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
 * « Autres « bon état » : 2 000 – 3 500 F » (story 04-06): the other shops' range for an edition in
 * a condition; null when there is none to say (fewer than three shops) or the question failed.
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
