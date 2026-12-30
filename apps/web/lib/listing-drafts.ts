import type { BookCondition, DraftMissingCode, ListingDraft, MyListing, Rayon } from "@binah/openapi-client";
import type { SaveOutcome } from "./draft-autosave";
import { type BookErrors, type BookValues, bookOf, checkBook, EMPTY_BOOK } from "./book-fields";
import { type BookRefusal, type CopyErrors, type CopyValues, checkCopy, readPrice } from "./seller-listings";
import { type OtherTitleValues, EMPTY_OTHER_TITLE, otherLanguageOf } from "./other-title";
import type { KeptLookup } from "./isbn-facts";
import { fetchWithSession } from "./session-client";
import { readRefusal } from "./seller-listings";

/**
 * The browser side of the studio (story 15-06): a draft as the studio holds it, the changes it
 * saves as they are typed (`PATCH /v1/seller/drafts/:id`), « Publier » and « Abandonner », through
 * the site's own origin (`/api/v1/*`). Half filled is allowed: each field goes as typed, the API
 * keeps it with its error, and says what is still missing (`missing`, said by `studio.missing.*`).
 */

/** Everything the studio's four steps hold. */
export type StudioValues = {
  book: BookValues;
  /** The suggestion tapped (a hint the API reads with the fields), or the copy's edition. */
  fromEditionId: string | null;
  copy: CopyValues;
  other: OtherTitleValues;
  /** The ready photos in order, and the seller's « Photo principale » (15-02, null: the first). */
  photos: { ids: string[]; mainUploadId: string | null };
  /** « Table des matières (si possible) » (story 11-05): its ready upload, a new copy's only. */
  tableOfContents: string | null;
  /** « Utiliser cette couverture » (15-01). */
  useEditionCover: boolean;
  /** What the ISBN lookup said (15-07): CATALOGUE or FOUND lock the facts filled; null: none kept. */
  isbnLookup: KeptLookup | null;
};

/** A change typed: only the parts that changed. */
export type StudioPatch = {
  book?: Partial<BookValues>;
  fromEditionId?: string | null;
  copy?: Partial<CopyValues>;
  other?: OtherTitleValues;
  photos?: { ids: string[]; mainUploadId: string | null };
  tableOfContents?: string | null;
  useEditionCover?: boolean;
  isbnLookup?: KeptLookup | null;
  /** « Ne plus lier » (story 11-09 review): the draft no longer answers the request it was opened for. */
  requestId?: null;
};

/** The studio's values from a draft. A number the API keeps is shown as typed digits; one typed in letters, as typed. */
export function valuesOfDraft(draft: ListingDraft): StudioValues {
  const book = draft.book;
  const copy = draft.copy;
  const shown = (value: number | null | undefined, text: string | null | undefined) => (value === null || value === undefined ? (text ?? "") : String(value));
  return {
    book: {
      ...bookOf({
        title: book.title ?? "",
        author: book.author ?? "",
        publisher: book.publisher ?? null,
        publishedYear: book.publishedYear ?? null,
        isbn: book.isbn ?? null,
        language: book.language ?? null,
        rayon: (book.rayon ?? null) as Rayon | null,
        pages: book.pages ?? null,
      }),
      year: shown(book.publishedYear, book.publishedYearText),
      pages: shown(book.pages, book.pagesText),
    },
    fromEditionId: draft.fromEditionId,
    copy: {
      condition: (copy.condition ?? null) as BookCondition | null,
      price: shown(copy.priceXaf, copy.priceText),
      description: copy.description ?? "",
      sellerRef: copy.sellerRef ?? "",
      quantity: copy.quantity ?? 1,
    },
    other: draft.otherTitle ? { title: draft.otherTitle.title ?? "", language: draft.otherTitle.language ?? null } : EMPTY_OTHER_TITLE,
    photos: { ids: draft.photos.map((photo) => photo.id), mainUploadId: draft.mainUploadId },
    tableOfContents: draft.tableOfContents?.id ?? null,
    useEditionCover: draft.useEditionCover,
    isbnLookup: draft.isbnLookup ?? null,
  };
}

/** An empty studio, before the draft is read (tests). */
export const EMPTY_STUDIO: StudioValues = {
  book: EMPTY_BOOK,
  fromEditionId: null,
  copy: { condition: null, description: "", price: "", quantity: 1, sellerRef: "" },
  other: EMPTY_OTHER_TITLE,
  photos: { ids: [], mainUploadId: null },
  tableOfContents: null,
  useEditionCover: true,
  isbnLookup: null,
};

/** Two changes as one, the later winning field by field. */
export function mergePatch(earlier: StudioPatch, later: StudioPatch): StudioPatch {
  return {
    ...earlier,
    ...later,
    ...((earlier.book || later.book) && { book: { ...earlier.book, ...later.book } }),
    ...((earlier.copy || later.copy) && { copy: { ...earlier.copy, ...later.copy } }),
  };
}

/** `values` with `patch` applied (a conflict: the other device's draft, then the seller's unsent changes). */
export function applyPatch(values: StudioValues, patch: StudioPatch): StudioValues {
  return {
    book: { ...values.book, ...patch.book },
    fromEditionId: patch.fromEditionId !== undefined ? patch.fromEditionId : values.fromEditionId,
    copy: { ...values.copy, ...patch.copy },
    other: patch.other ?? values.other,
    photos: patch.photos ?? values.photos,
    tableOfContents: patch.tableOfContents !== undefined ? patch.tableOfContents : values.tableOfContents,
    useEditionCover: patch.useEditionCover ?? values.useEditionCover,
    isbnLookup: patch.isbnLookup !== undefined ? patch.isbnLookup : values.isbnLookup,
  };
}

export const isEmptyPatch = (patch: StudioPatch) => Object.keys(patch).length === 0;

/** Text as typed; nothing but spaces is none. */
const typed = (value: string) => (value.trim() ? value : null);
/** A number typed as digits (spaces allowed), else none: the API checks its bounds and keeps it with its error. */
const digits = (value: string) => {
  const text = value.replace(/\s/g, "");
  return /^\d{1,7}$/.test(text) ? Number(text) : null;
};
/** The text of a number typed in letters, kept by the draft (review round 2 P3); none when it reads as a number or is blank. */
const lettersOf = (value: string, read: number | null) => (read === null ? typed(value) : null);

const TEXT_FIELD = { year: "publishedYearText", pages: "pagesText" } as const;

const BOOK_FIELD: Record<keyof BookValues, string> = {
  title: "title",
  author: "author",
  publisher: "publisher",
  year: "publishedYear",
  isbn: "isbn",
  language: "language",
  rayon: "rayon",
  pages: "pages",
};

/** The save's body for `patch` (the revision aside). `bookLanguage`: an other title's language when none is chosen. */
export function saveBodyOf(patch: StudioPatch, bookLanguage: string | null): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (patch.book) {
    const book: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(patch.book) as Array<[keyof BookValues, string | null]>) {
      const key = BOOK_FIELD[field];
      if (field === "year" || field === "pages") {
        book[key] = digits(value ?? "");
        book[TEXT_FIELD[field]] = lettersOf(value ?? "", book[key] as number | null);
      }
      else if (field === "language" || field === "rayon") book[key] = value ?? null;
      else book[key] = typed(value ?? "");
    }
    body.book = book;
  }
  if (patch.fromEditionId !== undefined) body.fromEditionId = patch.fromEditionId;
  if (patch.isbnLookup !== undefined) body.isbnLookup = patch.isbnLookup;
  if (patch.requestId !== undefined) body.requestId = patch.requestId;
  if (patch.copy) {
    const copy: Record<string, unknown> = {};
    const sent = patch.copy;
    if (sent.condition !== undefined) copy.condition = sent.condition;
    if (sent.price !== undefined) {
      copy.priceXaf = readPrice(sent.price);
      copy.priceText = lettersOf(sent.price, copy.priceXaf as number | null);
    }
    if (sent.description !== undefined) copy.description = typed(sent.description);
    if (sent.sellerRef !== undefined) copy.sellerRef = typed(sent.sellerRef);
    if (sent.quantity !== undefined) copy.quantity = sent.quantity;
    body.copy = copy;
  }
  if (patch.other) {
    const title = typed(patch.other.title);
    body.otherTitle = title ? { title, language: patch.other.language ?? otherLanguageOf(bookLanguage) } : null;
  }
  if (patch.photos) {
    body.photoUploadIds = patch.photos.ids;
    body.mainUploadId = patch.photos.mainUploadId;
  }
  if (patch.tableOfContents !== undefined) body.tableOfContentsUploadId = patch.tableOfContents;
  if (patch.useEditionCover !== undefined) body.useEditionCover = patch.useEditionCover;
  return body;
}

/** The errors the draft's fields hold (the API's `errors`, as a refusal would name them), said under each field. */
export function draftErrors(draft: Pick<ListingDraft, "errors">): BookRefusal {
  if (!draft.errors.length) return { fields: {}, book: {} };
  return readRefusal({ code: "VALIDATION_FAILED", details: draft.errors }) ?? { fields: {}, book: {} };
}

/** What the studio says before the API answers: a shape that cannot be right (a price in letters…), never a field left empty (that is `missing`). */
const NOT_YET = new Set(["titleMissing", "authorMissing", "conditionMissing", "priceMissing"]);
export function shapeErrors(values: StudioValues): { book: BookErrors; copy: CopyErrors } {
  const keep = <T extends Record<string, string | undefined>>(errors: T) => Object.fromEntries(Object.entries(errors).filter(([, error]) => error && !NOT_YET.has(error))) as T;
  return { book: keep(checkBook(values.book)), copy: keep(checkCopy(values.copy)) };
}

/** The studio's steps, in order. */
export const STUDIO_STEPS = ["book", "copy", "photos", "publish"] as const;
export type StudioStep = (typeof STUDIO_STEPS)[number];

/** Where each missing code is fixed: its step, and the field (an id suffix of the studio's fields). */
export function targetOf(code: DraftMissingCode, refusal: BookRefusal): { step: StudioStep; field: string } {
  switch (code) {
    case "TITLE":
      return { step: "book", field: "book-title" };
    case "AUTHOR":
      return { step: "book", field: "book-author" };
    case "CONDITION":
      return { step: "copy", field: "copy-condition-legend" };
    case "PRICE":
      return { step: "copy", field: "copy-price" };
    case "PICTURES":
      return { step: "photos", field: "photos-section" };
    case "CONTACT_IN_TEXT":
    case "INVALID_FIELDS": {
      const book = Object.keys(refusal.book)[0];
      if (book) return { step: "book", field: `book-${book}` };
      if (refusal.otherTitle) return { step: "book", field: "other-title" };
      const copy = Object.keys(refusal.fields)[0];
      if (copy === "photos") return { step: "photos", field: "photos-section" };
      return { step: "copy", field: `copy-${copy === "sellerRef" ? "ref" : (copy ?? "description")}` };
    }
  }
}

type Failure = { code?: string; details?: unknown };

async function failureOf(res: Response): Promise<Failure> {
  return (((await res.json().catch(() => ({}))) as { error?: Failure }).error ?? {}) as Failure;
}

/** One save, read for the autosave. A field the draft cannot store at all is a failure (« Réessayer » after fixing it). */
export async function saveDraft(id: string, body: Record<string, unknown>, revision: number, keepalive: boolean, send: typeof fetch = fetch): Promise<SaveOutcome<ListingDraft>> {
  let res: Response;
  try {
    res = await fetchWithSession(
      `/api/v1/seller/drafts/${encodeURIComponent(id)}`,
      { method: "PATCH", credentials: "same-origin", keepalive, headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, revision }) },
      send,
    );
  } catch {
    return { ok: false, offline: true };
  }
  if (res.ok) {
    const draft = (await res.json()) as ListingDraft;
    return { ok: true, draft, revision: draft.revision };
  }
  if (res.status === 401) return { ok: false, stop: "signedOut" };
  if (res.status === 404) return { ok: false, stop: "gone" };
  if (res.status === 429) return { ok: false, failed: "RATE_LIMITED" };
  const error = await failureOf(res);
  // A suspended shop (story 10-03): every save would be refused again, so none is sent any more.
  if (res.status === 403) return { ok: false, stop: "refused" };
  // The owner removed the copy this draft changes (story 10-04): every save would be refused again.
  if (res.status === 409 && error.code === "LISTING_REMOVED") return { ok: false, stop: "removed" };
  if (error.code === "DRAFT_CHANGED") {
    const draft = (error.details as { draft?: ListingDraft } | undefined)?.draft;
    if (draft) return { ok: false, conflict: draft, revision: draft.revision };
  }
  return { ok: false, failed: error.code ?? `HTTP_${res.status}` };
}

/**
 * The draft as the server holds it now (`GET /v1/seller/drafts/:id`); null when it could not be read
 * this time (offline, 429, 5xx: worth asking again), "refused" when asking again cannot help (401,
 * 403, 404…).
 */
export async function readDraft(id: string, send: typeof fetch = fetch): Promise<ListingDraft | "refused" | null> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/drafts/${encodeURIComponent(id)}`, { credentials: "same-origin" }, send);
    if (res.ok) return (await res.json()) as ListingDraft;
    return res.status === 429 || res.status >= 500 ? null : "refused";
  } catch {
    return null;
  }
}

export type PublishOutcome =
  | { ok: true; listing: MyListing }
  | { ok: false; signedOut?: true; missing?: DraftMissingCode[]; code?: string; details?: unknown };

/** « Publier sur ma vitrine » / « Publier les modifications »: the draft becomes the copy, or its change, in one go. */
export async function publishDraft(id: string, send: typeof fetch = fetch): Promise<PublishOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/drafts/${encodeURIComponent(id)}/publish`, { method: "POST", credentials: "same-origin" }, send);
    if (res.ok) return { ok: true, listing: (await res.json()) as MyListing };
    if (res.status === 401) return { ok: false, signedOut: true };
    const error = await failureOf(res);
    if (res.status === 429) return { ok: false, code: "RATE_LIMITED" };
    if (error.code === "DRAFT_INCOMPLETE") return { ok: false, code: error.code, missing: (error.details as { missing?: DraftMissingCode[] } | undefined)?.missing ?? [] };
    return { ok: false, code: error.code, details: error.details };
  } catch {
    return { ok: false, code: "OFFLINE" };
  }
}

/** « Abandonner les modifications » / « Supprimer le brouillon »: the draft is gone, the copy untouched. */
export async function discardDraft(id: string, send: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/drafts/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin" }, send);
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
