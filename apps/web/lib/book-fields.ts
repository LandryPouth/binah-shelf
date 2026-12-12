import type { BookFields, Rayon, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, LISTING_TEXT_FORBIDDEN, charLength, isbn13Of, tidyListingText } from "@binah/shared";
import type { ContactReason } from "./plain-text-guard";

/**
 * Section 01 « Le livre » of the one form (story 04-07): the book of a copy as the seller types it,
 * or as a suggestion tapped filled it. Title and author are required, the rest optional. The rules
 * are said before sending; the API decides which book the copy joins (the ISBN, the suggestion as
 * it was, else the same normalised title and author).
 */

/** The languages offered (ISO 639-1); none chosen is « Non précisée ». */
export const BOOK_LANGUAGES = ["fr", "en"] as const;
export type BookLanguage = (typeof BOOK_LANGUAGES)[number];

/** The book as the form holds it: texts as typed. */
export type BookValues = {
  title: string;
  author: string;
  publisher: string;
  /** As typed. */
  year: string;
  isbn: string;
  /** A language the form does not offer (set on the catalogue's book) is kept as it is. */
  language: string | null;
  rayon: Rayon | null;
  /** As typed. */
  pages: string;
};

export const EMPTY_BOOK: BookValues = { title: "", author: "", publisher: "", year: "", isbn: "", language: null, rayon: null, pages: "" };

/** The optional fields, folded under « Plus de détails (facultatif) ». */
export const BOOK_DETAILS = ["publisher", "year", "isbn", "language", "rayon", "pages"] as const;

export type BookField = "title" | "author" | (typeof BOOK_DETAILS)[number];
/** Keys of `listingForm.book.errors` in fr.json. */
export type BookError =
  | "titleMissing"
  | "titleLong"
  | "authorMissing"
  | "authorLong"
  | "textHidden"
  | "publisherLong"
  | "yearInvalid"
  | "isbnInvalid"
  | "pagesInvalid"
  /** 409 `BOOK_SHARED` (review 04-07 P2-3): other shops sell this book, its language and genre stay. */
  | "shared"
  /** 409 `ISBN_OTHER_BOOK` without the book: one the shop may not see. */
  | "isbnTaken"
  /** Story 14-02 (owner, 12/12/2026): the API refused a contact detail in the title, author or publisher (keys of `contactGuard`). */
  | `contact:${ContactReason}`;
export type BookErrors = Partial<Record<BookField, BookError>>;

/** A suggestion tapped: every field it knows, filled (story 04-07). */
export function bookOf(edition: Pick<SellerEdition, "title" | "author" | "publisher" | "publishedYear" | "isbn" | "language" | "rayon" | "pages">): BookValues {
  return {
    title: edition.title,
    author: edition.author,
    publisher: edition.publisher ?? "",
    year: edition.publishedYear === null ? "" : String(edition.publishedYear),
    isbn: edition.isbn ?? "",
    language: edition.language,
    rayon: edition.rayon,
    pages: edition.pages === null ? "" : String(edition.pages),
  };
}

/** Whether one of the optional fields holds something: the details then open by themselves. */
export const hasDetails = (values: BookValues) => BOOK_DETAILS.some((field) => Boolean(values[field]));

/** Whether nothing is typed at all (« Effacer » has nothing to clear). */
export const isEmptyBook = (values: BookValues) => !values.title.trim() && !values.author.trim() && !hasDetails(values);

/** A whole number within bounds, or undefined when nothing is typed; null when it is not one. */
export function readWhole(typed: string, min: number, max: number): number | null | undefined {
  const text = typed.replace(/\s/g, "");
  if (!text) return undefined;
  if (!/^\d{1,6}$/.test(text)) return null;
  const n = Number(text);
  return n >= min && n <= max ? n : null;
}

function checkText(value: string, max: number, required: boolean, missing: BookError | undefined, long: BookError): BookError | undefined {
  const text = tidyListingText(value);
  if (!text) return required ? missing : undefined;
  if (LISTING_TEXT_FORBIDDEN.test(text)) return "textHidden";
  return charLength(text) > max ? long : undefined;
}

/** The API's rules for the book (`BookFieldsDto`), checked first, in the form's order. */
export function checkBook(values: BookValues): BookErrors {
  const found: BookErrors = {
    title: checkText(values.title, REFERENCE_RULES.titleMax, true, "titleMissing", "titleLong"),
    author: checkText(values.author, REFERENCE_RULES.authorMax, true, "authorMissing", "authorLong"),
    publisher: checkText(values.publisher, REFERENCE_RULES.publisherMax, false, undefined, "publisherLong"),
    year: readWhole(values.year, REFERENCE_RULES.yearMin, REFERENCE_RULES.yearMax) === null ? "yearInvalid" : undefined,
    isbn: values.isbn.trim() && !isbn13Of(values.isbn) ? "isbnInvalid" : undefined,
    pages: readWhole(values.pages, REFERENCE_RULES.pagesMin, REFERENCE_RULES.pagesMax) === null ? "pagesInvalid" : undefined,
  };
  return Object.fromEntries(Object.entries(found).filter(([, error]) => error)) as BookErrors;
}

/** What the request carries of the book: title and author, then only the optional fields filled. */
export function bookBody(values: BookValues): BookFields {
  const text = (value: string) => tidyListingText(value) || undefined;
  return {
    title: tidyListingText(values.title),
    author: tidyListingText(values.author),
    publisher: text(values.publisher),
    publishedYear: readWhole(values.year, REFERENCE_RULES.yearMin, REFERENCE_RULES.yearMax) ?? undefined,
    isbn: text(values.isbn),
    language: values.language ?? undefined,
    rayon: values.rayon ?? undefined,
    pages: readWhole(values.pages, REFERENCE_RULES.pagesMin, REFERENCE_RULES.pagesMax) ?? undefined,
  };
}

/** The book's fields a 400 names (`details: [{ field: "book.title" }]`), each with the error its rule gives. */
export function refusedBookFields(named: Set<unknown>): BookErrors {
  const errors: BookErrors = {};
  if (named.has("book.title") || named.has("book")) errors.title = "titleMissing";
  if (named.has("book.author") || named.has("book")) errors.author = "authorMissing";
  if (named.has("book.publisher")) errors.publisher = "publisherLong";
  if (named.has("book.publishedYear")) errors.year = "yearInvalid";
  if (named.has("book.isbn")) errors.isbn = "isbnInvalid";
  if (named.has("book.pages")) errors.pages = "pagesInvalid";
  return errors;
}

/** Whether two forms of the book are the same, field by field (the edit view sends the book only when it changed). */
export const sameBook = (a: BookValues, b: BookValues) => (Object.keys(EMPTY_BOOK) as Array<keyof BookValues>).every((field) => (a[field] ?? "") === (b[field] ?? ""));
