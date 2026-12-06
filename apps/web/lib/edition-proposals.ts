import type { Rayon, SellerEdition } from "@binah/openapi-client";
import { REFERENCE_RULES, LISTING_TEXT_FORBIDDEN, charLength, isbn13Of, tidyListingText } from "@binah/shared";
import { readWhole } from "./book-fields";

/**
 * The fields of a book reference and their rules, as the guichet's « Corriger la fiche » (story
 * 04-05) holds them. Sellers proposed references this way until story 04-07 (one form since);
 * the desk keeps deciding those still pending until story 04-08.
 */

/** A reference as the correction holds it. `withWork` false: only the edition is asked. */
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
/** Keys of `referenceFields.errors` in fr.json. */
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
