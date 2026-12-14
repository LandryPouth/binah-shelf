import type { BookCondition, OtherTitle, SellerEdition, SellerListing } from "@binah/openapi-client";
import { type FieldRefusal, refusedFields } from "./api-errors";
import { COMMISSION_RATE_PERCENT, commissionXaf, LISTING_RULES, LISTING_TEXT_FORBIDDEN, PHOTO_RULES, charLength, tidyListingText } from "@binah/shared";
import { type BookErrors, type BookValues, bookBody, checkBook, refusedBookFields } from "./book-fields";
import type { ContactReason } from "./plain-text-guard";
import type { OtherTitleError } from "./other-title";
import { fetchWithSession } from "./session-client";

/**
 * The browser side of « Ajouter un livre » (story 04-02, one form since 04-07), through the site's
 * own origin (`/api/v1/*`): the API reads the session from its httpOnly cookies and puts the copy
 * in the caller's own approved shop, never one named here. The book goes as typed (`book`), with
 * the suggestion tapped as a hint (`fromEditionId`). The checks below come first so the seller sees
 * a rule before sending; the API decides.
 */

/** The copy as the form holds it (section 02, « Votre exemplaire »). */
export type CopyValues = {
  condition: BookCondition | null;
  description: string;
  /** As typed: digits, spaces allowed (« 2 500 »). */
  price: string;
  quantity: number;
  sellerRef: string;
};

export const EMPTY_COPY: CopyValues = { condition: null, description: "", price: "", quantity: 1, sellerRef: "" };

export type CopyField = "condition" | "description" | "price" | "sellerRef" | "photos";
/** Keys of `listingForm.errors` in fr.json. */
export type CopyError =
  | "conditionMissing"
  | "descriptionLong"
  | "descriptionHidden"
  | "priceMissing"
  | "priceInvalid"
  | "priceLow"
  | "priceHigh"
  | "refLong"
  | "refHidden"
  /** Story 14-02: the API refused a contact detail in the description (keys of `contactGuard`, not `listingForm.errors`). */
  | ContactError
  /** Story 04-03: the photos (section 03). */
  | "photoMissing"
  | "photoGone"
  | "photosBusy"
  | "photosFailed"
  | "photosUnavailable"
  /** Story 15-01: more than 6 pictures, the kept edition cover counting as one. */
  | "picturesWithCover";
export type CopyErrors = Partial<Record<CopyField, CopyError>>;

/** A contact detail the API refused (story 14-02), said with `contactGuard.<reason>`. */
export type ContactError = `contact:${ContactReason}`;

/** The API's rule names for a contact detail (`TEXT_CONTAINS_PHONE`…) and the reason each says. */
const CONTACT_RULES: Record<string, ContactReason> = {
  TEXT_CONTAINS_HTML: "html",
  TEXT_CONTAINS_EMAIL: "email",
  TEXT_CONTAINS_LINK: "link",
  TEXT_CONTAINS_PHONE: "phone",
};

/** The contact detail a 400 names on `field` (`details: [{ field, rules }]`), if any. */
export function refusedContact(details: unknown, field: string): ContactError | undefined {
  if (!Array.isArray(details)) return undefined;
  for (const detail of details as { field?: unknown; rules?: unknown }[]) {
    if (detail?.field !== field || !Array.isArray(detail.rules)) continue;
    for (const rule of detail.rules) if (typeof rule === "string" && CONTACT_RULES[rule]) return `contact:${CONTACT_RULES[rule]}`;
  }
  return undefined;
}

/** The price typed, read as whole francs: spaces (« 2 500 ») and a trailing « F » allowed; null when it is not a whole number. */
export function readPrice(typed: string): number | null {
  const digits = typed.replace(/[\s  ]/g, "").replace(/f(cfa)?$/i, "");
  if (!/^\d{1,7}$/.test(digits)) return null;
  return Number(digits);
}

/** « Ce que verront les lecteurs »: what the seller receives at the shared rate (rule A1), null without a price. */
export function payout(priceXaf: number | null): { priceXaf: number; commissionXaf: number; receivedXaf: number; ratePercent: number } | null {
  if (priceXaf === null) return null;
  const commission = commissionXaf(priceXaf);
  return { priceXaf, commissionXaf: commission, receivedXaf: priceXaf - commission, ratePercent: COMMISSION_RATE_PERCENT };
}

/** The quantity kept within 1–999 (the − / + buttons). */
export const clampQuantity = (quantity: number) => Math.min(LISTING_RULES.quantityMax, Math.max(LISTING_RULES.quantityMin, Math.round(quantity)));

function checkText(value: string, max: number, required: boolean, errors: { missing?: CopyError; long: CopyError; hidden: CopyError }): CopyError | undefined {
  const text = tidyListingText(value);
  if (!text) return required ? errors.missing : undefined;
  if (LISTING_TEXT_FORBIDDEN.test(text)) return errors.hidden;
  if (charLength(text) > max) return errors.long;
  return undefined;
}

/** The rules of the API for the copy (story 04-02; the description optional for every condition since 04-07), checked first, in the form's order. */
export function checkCopy(values: CopyValues): CopyErrors {
  const price = readPrice(values.price);
  const found: CopyErrors = {
    condition: values.condition ? undefined : "conditionMissing",
    description: checkText(values.description, LISTING_RULES.descriptionMax, false, { long: "descriptionLong", hidden: "descriptionHidden" }),
    price: !values.price.trim()
      ? "priceMissing"
      : price === null
        ? "priceInvalid"
        : price < LISTING_RULES.priceMin
          ? "priceLow"
          : price > LISTING_RULES.priceMax
            ? "priceHigh"
            : undefined,
    sellerRef: checkText(values.sellerRef, LISTING_RULES.sellerRefMax, false, { long: "refLong", hidden: "refHidden" }),
  };
  return Object.fromEntries(Object.entries(found).filter(([, error]) => error)) as CopyErrors;
}

/** The copy's field each API field is: what a server refusal's sentence goes under (story 12-02). */
const COPY_FIELD_OF: Record<string, CopyField> = { condition: "condition", priceXaf: "price", description: "description", sellerRef: "sellerRef", photoUploadIds: "photos" };

/** The copy's refused fields, each with the sentence of its rule, in the page's language (`say`: `validationText`). */
export function copyRefusalTexts(refusals: FieldRefusal[] | undefined, say: (refusal: FieldRefusal) => string): Partial<Record<CopyField, string>> {
  const texts: Partial<Record<CopyField, string>> = {};
  for (const refusal of refusals ?? []) {
    const field = COPY_FIELD_OF[refusal.field];
    if (field && !texts[field]) texts[field] = say(refusal);
  }
  return texts;
}

/** The fields a 400 names (`details: [{ field }]`). */
export const namedFields = (details: unknown) => new Set(Array.isArray(details) ? details.map((d) => (d as { field?: unknown })?.field) : []);

/** The copy's fields a 400 names, each with the error its rule gives. */
export function refusedCopyFields(named: Set<unknown>): CopyErrors {
  const errors: CopyErrors = {};
  if (named.has("condition")) errors.condition = "conditionMissing";
  if (named.has("priceXaf")) errors.price = "priceInvalid";
  if (named.has("description")) errors.description = "descriptionLong";
  if (named.has("sellerRef")) errors.sellerRef = "refLong";
  // Story 15-01: the photos and the kept cover, 6 pictures at most (`picturesWithCover`).
  if (named.has("photoUploadIds")) errors.photos = "picturesWithCover";
  return errors;
}

/** A refusal of the book or the copy the form can say, read from the API's error (`POST` and `PATCH` alike). */
export type BookRefusal = { fields: CopyErrors; book: BookErrors; isbnOther?: SellerEdition; refusals?: FieldRefusal[]; otherTitle?: OtherTitleError };

/**
 * The refusals of the book (story 04-07): an invalid ISBN, an ISBN of another book (409
 * `ISBN_OTHER_BOOK`, its book in `details.edition`), a field of the book or of the copy (400); the
 * photos (story 04-03). Null: none of these.
 */
export function readRefusal(error: { code?: string; details?: unknown } | undefined): BookRefusal | null {
  switch (error?.code) {
    case "PHOTO_REQUIRED":
      return { fields: { photos: "photoMissing" }, book: {} };
    case "PHOTO_NOT_AVAILABLE":
      return { fields: { photos: "photoGone" }, book: {} };
    // Story 15-03: the copy's other title is the book's own.
    case "ALIAS_SAME_AS_TITLE":
      return { fields: {}, book: {}, otherTitle: "sameAsTitle" };
    case "ALIAS_SAME_LANGUAGE":
      return { fields: {}, book: {}, otherTitle: "sameLanguage" };
    case "ISBN_INVALID":
      return { fields: {}, book: { isbn: "isbnInvalid" } };
    case "ISBN_OTHER_BOOK": {
      const edition = (error.details as { edition?: SellerEdition } | undefined)?.edition;
      // A book the shop may not see (a reference still pending): said on the ISBN, unnamed (review 04-07 round 2, P3-A).
      return edition ? { fields: {}, book: {}, isbnOther: edition } : { fields: {}, book: { isbn: "isbnTaken" } };
    }
    // Another language or genre asked for a book other copies share (an edit, story 04-07): said under the field.
    case "BOOK_SHARED": {
      const named = namedFields(error.details);
      const book: BookErrors = {};
      if (named.has("book.language")) book.language = "shared";
      if (named.has("book.rayon")) book.rayon = "shared";
      return Object.keys(book).length ? { fields: {}, book } : null;
    }
    case "VALIDATION_FAILED": {
      const named = namedFields(error.details);
      const fields = refusedCopyFields(named);
      const contact = refusedContact(error.details, "description");
      if (contact) fields.description = contact;
      const book = refusedBookFields(named);
      // Story 14-02 (owner, 12/12/2026): a contact detail in the title, author or publisher, said under the field.
      for (const field of ["title", "author", "publisher"] as const) {
        const bookContact = refusedContact(error.details, `book.${field}`);
        if (bookContact) book[field] = bookContact;
      }
      // Story 15-03: the copy's other title, a contact detail (14-02) or out of bounds, said under its field.
      const otherTitle: OtherTitleError | undefined =
        refusedContact(error.details, "otherTitle.title") ?? ([...named].some((field) => typeof field === "string" && field.startsWith("otherTitle")) ? "invalid" : undefined);
      // The refused fields with their rules and bounds: the form says the copy's in the page's language (story 12-02, R2).
      const refusals = refusedFields({ code: error.code, details: error.details });
      const refusal = { fields, book, ...(refusals.length && { refusals }), ...(otherTitle && { otherTitle }) };
      return Object.keys(refusal.fields).length || Object.keys(refusal.book).length || otherTitle ? refusal : null;
    }
    default:
      return null;
  }
}

export type CreateOutcome =
  | { ok: true; listing: SellerListing }
  | ({ ok: false; signedOut?: true; form?: "notApproved" | "rateLimited" | "failed" } & Partial<BookRefusal> & { fields: CopyErrors });

/**
 * The photos' rule (story 04-03; every condition since 04-07), checked first: none still on its
 * way, none failed (the seller sends it again or removes it: never saved without the photo they
 * think is there), and between 1 and 6 pictures to publish, « Neuf » included; the edition's cover
 * the seller keeps (`coverKept`, story 15-01) counts as one, so it may be the only one.
 */
export function checkPhotos(
  publish: boolean,
  photos: { ids: string[]; busy: boolean; failed: boolean },
  available: boolean,
  coverKept = false,
  tableOfContents: { uploadId: string | null; busy: boolean; failed: boolean } = { uploadId: null, busy: false, failed: false },
): CopyError | undefined {
  if (photos.busy || tableOfContents.busy) return "photosBusy";
  if (photos.failed || tableOfContents.failed) return "photosFailed";
  // Story 11-05: the table of contents is one of the pictures, never the photo a public copy needs.
  if (photos.ids.length + (coverKept ? 1 : 0) + (tableOfContents.uploadId ? 1 : 0) > PHOTO_RULES.max) return "picturesWithCover";
  if (publish && photos.ids.length === 0 && !coverKept) return available ? "photoMissing" : "photosUnavailable";
  return undefined;
}

/**
 * « Publier sur ma vitrine » (`publish`) or « Garder en brouillon »: one copy of the book typed
 * (`fromEditionId`: the suggestion tapped, a hint) in the caller's shop, with its ready photos in
  * order (`photoUploadIds`, story 04-03), the seller's « Photo principale » (`mainUploadId`, story 15-02;
  * none: the first photo is the main one), whether it keeps its edition's cover (story 15-01) and
  * its table-of-contents photo (story 11-05).
 */
export async function createListing(
  book: { values: BookValues; fromEditionId: string | null },
  values: CopyValues,
  publish: boolean,
  send: typeof fetch = fetch,
  photoUploadIds: string[] = [],
  mainUploadId: string | null = null,
  useEditionCover = false,
  otherTitle: OtherTitle | null = null,
  tableOfContentsUploadId: string | null = null,
): Promise<CreateOutcome> {
  const fields = checkCopy(values);
  const bookErrors = checkBook(book.values);
  if (Object.keys(fields).length || Object.keys(bookErrors).length) return { ok: false, fields, book: bookErrors };
  const description = tidyListingText(values.description);
  const sellerRef = tidyListingText(values.sellerRef);
  const body = {
    book: bookBody(book.values),
    ...(book.fromEditionId && { fromEditionId: book.fromEditionId }),
    condition: values.condition,
    priceXaf: readPrice(values.price),
    quantity: clampQuantity(values.quantity),
    ...(description && { description }),
    ...(sellerRef && { sellerRef }),
    ...(photoUploadIds.length && { photoUploadIds }),
    ...(mainUploadId && { mainUploadId }),
    // Story 15-01: « Utiliser cette couverture », kept for an edition whose cover was found.
    ...(useEditionCover && { useEditionCover }),
    ...(otherTitle && { otherTitle }),
    // Story 11-05: « Table des matières (si possible) », the copy's last photo.
    ...(tableOfContentsUploadId && { tableOfContentsUploadId }),
    publish,
  };
  let res: Response;
  try {
    res = await fetchWithSession("/api/v1/seller/listings", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }, send);
  } catch {
    return { ok: false, fields: {}, form: "failed" };
  }
  if (res.ok) return { ok: true, listing: (await res.json()) as SellerListing };
  if (res.status === 401) return { ok: false, signedOut: true, fields: {} };
  if (res.status === 429) return { ok: false, fields: {}, form: "rateLimited" };
  const error = ((await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } }).error;
  if (res.status === 403) return { ok: false, fields: {}, form: "notApproved" };
  const refusal = readRefusal(error);
  return refusal ? { ok: false, ...refusal } : { ok: false, fields: {}, form: "failed" };
}

export type EditionsOutcome = { ok: true; items: SellerEdition[] } | { ok: false; signedOut?: true; reason: "notApproved" | "invalid" | "failed" };

/** The suggestions under « Titre » (story 04-07): the books Binah knows for `q` (title, author or ISBN), in stock anywhere or not. */
export async function searchEditions(q: string, signal?: AbortSignal, send: typeof fetch = fetch): Promise<EditionsOutcome> {
  try {
    const res = await fetchWithSession(`/api/v1/seller/editions?q=${encodeURIComponent(q)}`, { credentials: "same-origin", signal }, send);
    if (res.ok) return { ok: true, items: ((await res.json()) as { items: SellerEdition[] }).items };
    if (res.status === 401) return { ok: false, signedOut: true, reason: "failed" };
    if (res.status === 403) return { ok: false, reason: "notApproved" };
    // INVALID_QUERY: the question itself is refused, asking again cannot help.
    if (res.status === 400) return { ok: false, reason: "invalid" };
    return { ok: false, reason: "failed" };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, reason: "failed" };
  }
}

