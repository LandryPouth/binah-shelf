import type { EditionProposal, Rayon, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, LISTING_TEXT_FORBIDDEN, charLength, isbn13Of, tidyListingText } from "@binah/shared";
import { type CopyErrors, type CopyValues, clampQuantity, readPrice } from "./seller-listings";
import { fetchWithSession } from "./session-client";

/**
 * The browser side of « Pas dans le catalogue ? Créer la fiche du livre » (story 04-04): the
 * reference a seller proposes, sent with their copy in one request (`POST /api/v1/seller/editions`).
 * The rules are said before sending; the API decides (ISBN, similar references, the shop).
 */

/** The proposal as the form holds it. `work` set: « Une autre édition de ce livre », only the edition is asked. */
export type ProposalValues = {
  title: string;
  author: string;
  language: "fr" | "en" | null;
  rayon: Rayon | null;
  summary: string;
  isbn: string;
  publisher: string;
  /** As typed. */
  year: string;
  format: SellerEdition["format"];
  /** As typed. */
  pages: string;
};

export const EMPTY_PROPOSAL: ProposalValues = {
  title: "",
  author: "",
  language: "fr",
  rayon: null,
  summary: "",
  isbn: "",
  publisher: "",
  year: "",
  format: null,
  pages: "",
};

export type ProposalField = "title" | "author" | "language" | "rayon" | "summary" | "isbn" | "publisher" | "year" | "format" | "pages";
/** Keys of `editionProposal.errors` in fr.json. */
export type ProposalError =
  | "titleMissing"
  | "titleLong"
  | "authorMissing"
  | "authorLong"
  | "textHidden"
  | "languageMissing"
  | "rayonMissing"
  | "summaryLong"
  | "isbnInvalid"
  | "publisherLong"
  | "yearInvalid"
  | "pagesInvalid";
export type ProposalErrors = Partial<Record<ProposalField, ProposalError>>;

function checkText(value: string, max: number, required: boolean, missing: ProposalError | undefined, long: ProposalError): ProposalError | undefined {
  const text = tidyListingText(value);
  if (!text) return required ? missing : undefined;
  if (LISTING_TEXT_FORBIDDEN.test(text)) return "textHidden";
  return charLength(text) > max ? long : undefined;
}

/** A whole number within bounds, or undefined when nothing is typed; null when it is not one. */
function readWhole(typed: string, min: number, max: number): number | null | undefined {
  const text = typed.replace(/\s/g, "");
  if (!text) return undefined;
  if (!/^\d{1,6}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
}

/** The rules of the API, checked first, in the form's order. `withWork`: a new book (else only the edition). */
export function checkProposal(values: ProposalValues, withWork: boolean): ProposalErrors {
  const found: ProposalErrors = {
    ...(withWork && {
      title: checkText(values.title, REFERENCE_RULES.titleMax, true, "titleMissing", "titleLong"),
      author: checkText(values.author, REFERENCE_RULES.authorMax, true, "authorMissing", "authorLong"),
      language: values.language ? undefined : "languageMissing",
      rayon: values.rayon ? undefined : "rayonMissing",
      summary: checkText(values.summary, REFERENCE_RULES.summaryMax, false, undefined, "summaryLong"),
    }),
    isbn: values.isbn.trim() && !isbn13Of(values.isbn) ? "isbnInvalid" : undefined,
    publisher: checkText(values.publisher, REFERENCE_RULES.publisherMax, false, undefined, "publisherLong"),
    year: readWhole(values.year, REFERENCE_RULES.yearMin, REFERENCE_RULES.yearMax) === null ? "yearInvalid" : undefined,
    pages: readWhole(values.pages, REFERENCE_RULES.pagesMin, REFERENCE_RULES.pagesMax) === null ? "pagesInvalid" : undefined,
  };
  return Object.fromEntries(Object.entries(found).filter(([, error]) => error)) as ProposalErrors;
}

/** What the request carries of the proposal: only what is filled. */
function proposalBody(values: ProposalValues, work: SellerEdition | null) {
  const text = (value: string) => tidyListingText(value) || undefined;
  const whole = (typed: string, min: number, max: number) => readWhole(typed, min, max) ?? undefined;
  const edition = {
    isbn: text(values.isbn),
    publisher: text(values.publisher),
    publishedYear: whole(values.year, REFERENCE_RULES.yearMin, REFERENCE_RULES.yearMax),
    format: values.format ?? undefined,
    pages: whole(values.pages, REFERENCE_RULES.pagesMin, REFERENCE_RULES.pagesMax),
  };
  if (work) return { workId: work.workId, edition };
  return {
    work: { title: text(values.title), author: text(values.author), language: values.language, rayon: values.rayon, summary: text(values.summary) },
    edition,
  };
}

export type ProposeOutcome =
  | { ok: true; result: EditionProposal }
  /** SIMILAR_EXISTS: pick one, or confirm « Ce n'est pas celui-ci ». */
  | { ok: false; similar: SellerEdition[] }
  /** ISBN_EXISTS: the form switches to this edition. */
  | { ok: false; isbnExists: SellerEdition }
  | { ok: false; signedOut?: true; fields?: ProposalErrors; copyFields?: CopyErrors; form?: "notApproved" | "isbnRefused" | "workGone" | "proposalLimit" | "rateLimited" | "failed" };

/**
 * « Publier sur ma vitrine » (`publish`) or « Garder en brouillon » with a proposed reference: the
 * reference and the copy in the caller's approved shop. `notADuplicate` once the seller said
 * « Ce n'est pas celui-ci ». The copy's ready photos in order go with it (`photoUploadIds`, story 04-03).
 */
export async function proposeEdition(
  values: ProposalValues,
  work: SellerEdition | null,
  copy: CopyValues,
  publish: boolean,
  notADuplicate: boolean,
  send: typeof fetch = fetch,
  photoUploadIds: string[] = [],
): Promise<ProposeOutcome> {
  const description = tidyListingText(copy.description);
  const sellerRef = tidyListingText(copy.sellerRef);
  const body = {
    ...proposalBody(values, work),
    ...(notADuplicate && { notADuplicate: true }),
    copy: {
      condition: copy.condition,
      priceXaf: readPrice(copy.price),
      quantity: clampQuantity(copy.quantity),
      ...(description && { description }),
      ...(sellerRef && { sellerRef }),
      ...(photoUploadIds.length && { photoUploadIds }),
      publish,
    },
  };
  let res: Response;
  try {
    res = await fetchWithSession(
      "/api/v1/seller/editions",
      { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
      send,
    );
  } catch {
    return { ok: false, form: "failed" };
  }
  if (res.ok) return { ok: true, result: (await res.json()) as EditionProposal };
  if (res.status === 401) return { ok: false, signedOut: true };
  if (res.status === 403) return { ok: false, form: "notApproved" };
  const error = ((await res.json().catch(() => ({}))) as { error?: { code?: string; details?: unknown } }).error;
  // The shop's 20 proposals a day (PROPOSAL_LIMIT), or the general rate of requests.
  if (res.status === 429) return { ok: false, form: error?.code === "PROPOSAL_LIMIT" ? "proposalLimit" : "rateLimited" };
  const details = error?.details as { suggestions?: SellerEdition[]; edition?: SellerEdition } | undefined;
  switch (error?.code) {
    case "SIMILAR_EXISTS":
      return { ok: false, similar: details?.suggestions ?? [] };
    case "ISBN_EXISTS":
      return details?.edition ? { ok: false, isbnExists: details.edition } : { ok: false, form: "failed" };
    case "ISBN_INVALID":
      return { ok: false, fields: { isbn: "isbnInvalid" } };
    case "ISBN_REFUSED":
      return { ok: false, form: "isbnRefused" };
    case "WORK_NOT_FOUND":
      return { ok: false, form: "workGone" };
    case "PHOTO_REQUIRED":
      return { ok: false, copyFields: { photos: "photoMissing" } };
    case "PHOTO_NOT_AVAILABLE":
      return { ok: false, copyFields: { photos: "photoGone" } };
    case "VALIDATION_FAILED":
      return { ok: false, ...refusedFields(error.details) };
    default:
      return { ok: false, form: "failed" };
  }
}

/** The fields a 400 names (`details: [{ field }]`). */
function refusedFields(details: unknown): { fields?: ProposalErrors; copyFields?: CopyErrors; form?: "failed" } {
  const named = new Set(Array.isArray(details) ? details.map((d) => (d as { field?: unknown })?.field) : []);
  const fields: ProposalErrors = {};
  if (named.has("work.title")) fields.title = "titleMissing";
  if (named.has("work.author")) fields.author = "authorMissing";
  if (named.has("work.language")) fields.language = "languageMissing";
  if (named.has("work.rayon")) fields.rayon = "rayonMissing";
  if (named.has("work.summary")) fields.summary = "summaryLong";
  if (named.has("edition.publisher")) fields.publisher = "publisherLong";
  if (named.has("edition.publishedYear")) fields.year = "yearInvalid";
  if (named.has("edition.pages")) fields.pages = "pagesInvalid";
  const copyFields: CopyErrors = {};
  if (named.has("copy.condition")) copyFields.condition = "conditionMissing";
  if (named.has("copy.priceXaf")) copyFields.price = "priceInvalid";
  if (named.has("copy.description")) copyFields.description = "defectsLong";
  if (named.has("copy.sellerRef")) copyFields.sellerRef = "refLong";
  if (!Object.keys(fields).length && !Object.keys(copyFields).length) return { form: "failed" };
  return { fields, copyFields };
}
