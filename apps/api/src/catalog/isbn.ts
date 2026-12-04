/*
 * An ISBN as a seller types it (story 04-04, decided by the human on 02/12/2026): optional,
 * ISBN-10 or ISBN-13 with a valid check digit (an ISBN-10 may end in X), kept as the 13 digits
 * of its ISBN-13 (CHECK BookEdition_isbn_13), so « 2-7087-0123-1 » and « 978-2-7087-0123-6 »
 * are one edition.
 */

/** Spaces and hyphens, the only separators a printed ISBN carries. */
const SEPARATORS = /[\s-]/g;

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

/** The 13 digits of `typed` read as an ISBN-10 or ISBN-13, or null when it is neither or its check digit is wrong. */
export function isbn13Of(typed: string): string | null {
  const isbn = typed.replace(SEPARATORS, '').toUpperCase();
  if (/^\d{13}$/.test(isbn)) return isbn13CheckDigit(isbn) === Number(isbn[12]) ? isbn : null;
  if (/^\d{9}[\dX]$/.test(isbn) && validIsbn10(isbn)) {
    const first12 = `978${isbn.slice(0, 9)}`;
    return `${first12}${isbn13CheckDigit(first12)}`;
  }
  return null;
}
