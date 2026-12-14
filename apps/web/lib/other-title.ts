import type { OtherTitle, TitleSuggestion } from "@binah/openapi-client";
import { charLength, REFERENCE_RULES, tidyListingText } from "@binah/shared";
import { BOOK_LANGUAGES } from "./book-fields";
import type { ContactReason } from "./plain-text-guard";
import { fetchWithSession } from "./session-client";

/**
 * « Ce livre existe aussi en anglais sous le titre… » (story 15-03): the copy's other-language title,
 * optional, typed in the form under the book. Published at once with the copy; the API checks it
 * (plain text, no contact detail, never the book's own title) and links two books when a title and
 * an author match. Titles are never translated by a machine: only a seller or an open source writes one.
 */

/** The field as the form holds it: the title as typed, and its language (null: none chosen yet). */
export type OtherTitleValues = { title: string; language: string | null };

export const EMPTY_OTHER_TITLE: OtherTitleValues = { title: "", language: null };

/** Keys of `listingForm.otherTitle.errors`, or a contact detail (14-02, keys of `contactGuard`). */
export type OtherTitleError = "long" | "invalid" | "sameAsTitle" | "sameLanguage" | "languageMissing" | `contact:${ContactReason}`;

/** The other of fr and en; a book in another language, or none given, lets the seller choose. */
export function otherLanguageOf(bookLanguage: string | null): string | null {
  if (bookLanguage === "fr") return "en";
  if (bookLanguage === "en") return "fr";
  return null;
}

/** The languages the seller may choose from: fr and en, never the book's own. */
export const otherLanguageChoices = (bookLanguage: string | null) => BOOK_LANGUAGES.filter((language) => language !== bookLanguage);

/** The field's values from a saved copy (« Mes livres »). */
export const otherTitleValuesOf = (saved: OtherTitle | null | undefined): OtherTitleValues => (saved ? { title: saved.title, language: saved.language } : EMPTY_OTHER_TITLE);

/** What is sent: the title tidied with its language, or null when the field is empty (no other title). */
export function otherTitleBody(values: OtherTitleValues, bookLanguage: string | null): OtherTitle | null {
  const title = tidyListingText(values.title);
  if (!title) return null;
  const language = values.language ?? otherLanguageOf(bookLanguage);
  return isTitleLanguage(language) ? { title, language } : null;
}

/** One of the catalogue's languages, the only ones the API takes for another title. */
const isTitleLanguage = (language: string | null): language is OtherTitle["language"] => (BOOK_LANGUAGES as readonly (string | null)[]).includes(language);

/** Said before sending: too long, no language for a book in neither fr nor en, or the book's own title. */
export function checkOtherTitle(values: OtherTitleValues, bookLanguage: string | null, bookTitle: string): OtherTitleError | undefined {
  const title = tidyListingText(values.title);
  if (!title) return undefined;
  if (charLength(title) > REFERENCE_RULES.titleMax) return "long";
  if (!(values.language ?? otherLanguageOf(bookLanguage))) return "languageMissing";
  if (sameTitle(title, bookTitle)) return "sameAsTitle";
  return undefined;
}

/** Same words, case and accents aside: the API refuses it (`ALIAS_SAME_AS_TITLE`), said before sending. */
const sameTitle = (a: string, b: string) => fold(a) === fold(b);
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Whether the saved title and the field say the same (« Mes livres » sends it only when it changed). */
export const sameOtherTitle = (values: OtherTitleValues, saved: OtherTitle | null | undefined, bookLanguage: string | null) => {
  const body = otherTitleBody(values, bookLanguage);
  return body === null ? !saved : Boolean(saved) && body.title === saved!.title && body.language === saved!.language;
};

/**
 * The titles offered under the field: the book's live titles in that language, then catalogue books
 * in that language by the same author. For the edition a suggestion filled, or the copy's; none on
 * any failure (the seller types the title themselves).
 */
export async function titleSuggestions(editionId: string, language: string, signal?: AbortSignal, send: typeof fetch = fetch): Promise<TitleSuggestion[]> {
  try {
    const res = await fetchWithSession(
      `/api/v1/seller/editions/${encodeURIComponent(editionId)}/title-suggestions?language=${encodeURIComponent(language)}`,
      { credentials: "same-origin", signal },
      send,
    );
    if (!res.ok) return [];
    const items = ((await res.json().catch(() => null)) as { items?: unknown } | null)?.items;
    return Array.isArray(items) ? (items as TitleSuggestion[]) : [];
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return [];
  }
}
