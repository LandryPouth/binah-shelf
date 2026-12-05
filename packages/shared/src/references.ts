/**
 * A book reference a seller proposes (story 04-04, decided by the human on 02/12/2026), one source
 * for the web form that stays inside these rules and the API that enforces them
 * (`apps/api/src/catalog/edition-proposal.dto.ts`, `isbn.ts`; the API's build does not compile
 * this package, its reference-rules.spec.ts checks they agree). Title, author, language and rayon
 * required; the rest optional, within the database's bounds.
 */
export const REFERENCE_RULES = {
  titleMax: 200,
  authorMax: 200,
  summaryMax: 1200,
  publisherMax: 200,
  yearMin: 1450,
  yearMax: 2100,
  pagesMin: 1,
  pagesMax: 10000,
  /** Long enough for any printed ISBN with its separators; the digits are checked by `isbn13Of`. */
  isbnTypedMax: 32,
} as const;

function isbn13CheckDigit(first12: string): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

function validIsbn10(isbn: string): boolean {
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (10 - i) * (isbn[i] === 'X' ? 10 : Number(isbn[i]));
  return sum % 11 === 0;
}

/**
 * The 13 digits of `typed` read as an ISBN-10 (it may end in X) or an ISBN-13, spaces and hyphens
 * dropped, or null when it is neither or its check digit is wrong.
 */
export function isbn13Of(typed: string): string | null {
  const isbn = typed.replace(/[\s-]/g, '').toUpperCase();
  // An ISBN-13 is a « Bookland » EAN (978 or 979); a body of zeros is a placeholder, never a book (review 04-04).
  if (/^97[89]\d{10}$/.test(isbn)) return !/^97[89]0{9}/.test(isbn) && isbn13CheckDigit(isbn) === Number(isbn[12]) ? isbn : null;
  if (/^\d{9}[\dX]$/.test(isbn) && !/^0{9}/.test(isbn) && validIsbn10(isbn)) {
    const first12 = `978${isbn.slice(0, 9)}`;
    return `${first12}${isbn13CheckDigit(first12)}`;
  }
  return null;
}
