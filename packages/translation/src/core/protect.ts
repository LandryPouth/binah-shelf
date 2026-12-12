/**
 * What never leaves the server (story 12-05, R1): phone numbers, emails, links and amounts are
 * replaced by empty tags the provider is told to leave alone (`<x id="n"/>`, XML tag handling,
 * `ignoreTags: ["x"]`), and put back from a table kept here. The rest of the text is escaped
 * first, so a writer's own `<b>` or `&` is text, never a tag.
 */

/** The tag a protected piece becomes; `ignoreTags` names it for the provider. */
export const PROTECTED_TAG = "x";

/** The masked text sent to the provider, and the pieces its tags stand for (tag `n` → `table[n]`). */
export type Protected = { masked: string; table: string[] };

/** An amount's unit: F, FCFA, F CFA, XAF, francs, frs. */
const UNIT = "(?:F\\s?CFA|FCFA|XAF|francs?|frs?|F)";

/** Emails and links, found first: a domain is inside an email, a link may hold digits. */
const ADDRESSES: readonly RegExp[] = [
  // Emails.
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu,
  // Emails written around the « @ »: « page237[at]gmail[dot]com », « page237 arobase gmail point com », « page237 @ gmail . com ».
  /[\p{L}\p{N}._%+-]+\s*(?:@|[[({]\s*(?:at|arobase)\s*[\])}]|\s(?:arobase)\s)\s*[\p{L}\p{N}-]+(?:\s*(?:\.|[[({]\s*(?:dot|point)\s*[\])}]|\s(?:dot|point)\s)\s*[\p{L}\p{N}-]+)+/giu,
  // Links: a scheme or www, or a bare domain with a known ending (wa.me/…, monsite.cm)…
  /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)]/giu,
  /\b[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:cm|com|net|org|fr|me|ly|io|africa|info|biz|co|gl|link)\b(?:\/[^\s<>"']*[^\s<>"'.,;:!?)])?/giu,
  // …or any lower-case ending (« maboutique.store », « librairie.ci »): a word glued after a full
  // stop may be masked with it, which costs its translation, never a leak.
  /(?<![\p{L}\p{N}._%+-])[\p{Ll}\p{N}-]+(?:\.[\p{Ll}\p{N}-]+)*\.\p{Ll}{2,24}(?![\p{L}\p{N}])(?:\/[^\s<>"']*[^\s<>"'.,;:!?)])?/gu,
];

/** Amounts: digits (thousands by space, no-break space or dot) then a unit; found after the phones. */
const AMOUNTS: readonly RegExp[] = [
  new RegExp(`(?<![\\p{L}\\p{N}])\\d{1,3}(?:[ \\u00a0\\u202f.]\\d{3})*(?:,\\d+)?\\s?${UNIT}(?![\\p{L}\\p{N}])`, "giu"),
  new RegExp(`(?<![\\p{L}\\p{N}])\\d{4,}(?:,\\d+)?\\s?${UNIT}(?![\\p{L}\\p{N}])`, "giu"),
];

/** Characters a writer may slip between digits that show nothing (soft hyphen, zero-width spaces and joiners, BOM). */
const INVISIBLE = /^[­​-‍⁠﻿]$/u;
/** The most characters (none a letter or a digit) a phone's digits may be apart. */
const MAX_JOINT = 8;

/** One character of the skeleton: what it reads as (NFKC), and the slice of the text it comes from. */
type Cell = { char: string; start: number; end: number };

/** The text as the phone scan reads it: NFKC (full-width digits are digits), invisible characters gone. */
function skeleton(text: string): Cell[] {
  const cells: Cell[] = [];
  let at = 0;
  for (const c of text) {
    const end = at + c.length;
    if (!INVISIBLE.test(c)) for (const read of c.normalize("NFKC")) cells.push({ char: read, start: at, end });
    at = end;
  }
  return cells;
}

const isDigit = (c: string): boolean => /^\p{Nd}$/u.test(c);
const isAlphanumeric = (c: string): boolean => /^[\p{L}\p{N}]$/u.test(c);

/** A decimal digit of any script (« ٦ », « ६ ») as its value: Unicode keeps them in rows of ten. */
function digitValue(c: string): number {
  const code = c.codePointAt(0) ?? 0;
  if (code < 0x80) return code - 0x30;
  let zero = code;
  while (code - zero < 10 && /\p{Nd}/u.test(String.fromCodePoint(zero - 1))) zero -= 1;
  return (code - zero) % 10;
}

/** A mobile number inside an ISBN's digits: the ISBN is then masked like a phone. */
const MOBILE_IN_ISBN = /6[2-9]\d{7}/;

function validIsbn13(digits: string): boolean {
  if (!/^97[89]\d{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) sum += Number(digits[i]) * (i % 2 === 0 ? 1 : 3);
  return sum % 10 === 0 && !MOBILE_IN_ISBN.test(digits.slice(3));
}

function validIsbn10(chars: string): boolean {
  if (!/^\d{9}[\dX]$/.test(chars)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += (chars[i] === "X" ? 10 : Number(chars[i])) * (10 - i);
  return sum % 11 === 0 && !MOBILE_IN_ISBN.test(chars);
}

/**
 * The phones of `text` (review round 2 of 12-05): on the skeleton, digits joined by at most
 * `MAX_JOINT` characters that are neither letters nor digits (spaces, line breaks, dashes of any
 * kind, slashes, dots, brackets…) make one run; a run of 9 digits or more, or of 8 or more after a
 * « + », is a phone, unless its digits are an ISBN with a valid check digit. A character inside an
 * email or a link (`taken`) ends a run. Spans are slices of the original text.
 */
function phoneSpans(text: string, taken: ReadonlyArray<[number, number]>): Array<[number, number]> {
  const cells = skeleton(text);
  const free = (cell: Cell): boolean => !taken.some(([s, e]) => cell.start < e && cell.end > s);
  const found: Array<[number, number]> = [];
  let i = 0;
  while (i < cells.length) {
    if (!isDigit(cells[i]!.char) || !free(cells[i]!)) {
      i++;
      continue;
    }
    const first = i;
    let last = i;
    let digits = String(digitValue(cells[i]!.char));
    for (let j = i + 1; j < cells.length && j - last - 1 <= MAX_JOINT; j++) {
      const cell = cells[j]!;
      if (!free(cell)) break;
      if (isDigit(cell.char)) {
        last = j;
        digits += String(digitValue(cell.char));
      } else if (isAlphanumeric(cell.char)) break;
    }
    i = last + 1;
    const plus = first > 0 && cells[first - 1]!.char === "+" && free(cells[first - 1]!);
    // An ISBN-10 may end in « X »: « 2-07-036822-X ».
    const tail = cells.slice(last + 1, last + 3).map((c) => c.char).join("");
    const checkX = /^[-\s]?[Xx]$/.test(tail) || /^[-\s]?[Xx](?![\p{L}\p{N}])/u.test(tail + (cells[last + 3]?.char ?? ""));
    const isbn = validIsbn13(digits) || validIsbn10(digits) || (digits.length === 9 && checkX && validIsbn10(`${digits}X`));
    if (isbn || digits.length < (plus ? 8 : 9)) continue;
    found.push([cells[plus ? first - 1 : first]!.start, cells[last]!.end]);
  }
  return found;
}

/** Every match of `patterns` in `text` that overlaps nothing in `taken`, added to it. */
function claim(text: string, patterns: readonly RegExp[], taken: Array<[number, number]>): void {
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      taken.push([start, end]);
    }
  }
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

function unescapeXml(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (entity, name: string) => {
    const lower = name.toLowerCase();
    if (lower === "amp") return "&";
    if (lower === "lt") return "<";
    if (lower === "gt") return ">";
    if (lower === "quot") return '"';
    if (lower === "apos") return "'";
    const code = lower.startsWith("#x") ? Number.parseInt(lower.slice(2), 16) : Number.parseInt(lower.slice(1), 10);
    // A code point out of Unicode's range stays as written: never a throw in the middle of a batch.
    return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

/**
 * The spans to protect in `text`, most specific first: emails and links, then phones (a phone
 * holds the digits an amount reads, « 699 12 34 56 FCFA »), then amounts; never overlapping.
 */
function spans(text: string): Array<[number, number]> {
  const taken: Array<[number, number]> = [];
  claim(text, ADDRESSES, taken);
  for (const span of phoneSpans(text, taken)) taken.push(span);
  claim(text, AMOUNTS, taken);
  return taken.sort((a, b) => a[0] - b[0]);
}

/** `text` with its phones, emails, links and amounts as tags, everything else escaped. */
export function protect(text: string): Protected {
  const table: string[] = [];
  let masked = "";
  let at = 0;
  for (const [start, end] of spans(text)) {
    masked += escapeXml(text.slice(at, start)) + `<${PROTECTED_TAG} id="${table.length}"/>`;
    table.push(text.slice(start, end));
    at = end;
  }
  return { masked: masked + escapeXml(text.slice(at)), table };
}

/** Any tag in a translated text: ours (`<x id="n"/>`) is the only one allowed. */
const ANY_TAG = /<[^>]*>/g;
const OUR_TAG = new RegExp(`^<${PROTECTED_TAG}\\s+id\\s*=\\s*"(\\d+)"\\s*/>$`);

/**
 * The translation with each tag replaced by its piece, unescaped; null when a tag is missing,
 * repeated, unknown, or another tag appears (the caller then shows the original, `failed`).
 */
export function restore(translated: string, table: readonly string[]): string | null {
  const seen = new Set<number>();
  let out = "";
  let at = 0;
  for (const match of translated.matchAll(ANY_TAG)) {
    const ours = OUR_TAG.exec(match[0]);
    if (!ours) return null;
    const id = Number(ours[1]);
    if (id >= table.length || seen.has(id)) return null;
    seen.add(id);
    out += unescapeXml(translated.slice(at, match.index)) + table[id]!;
    at = match.index + match[0].length;
  }
  if (seen.size !== table.length) return null;
  return out + unescapeXml(translated.slice(at));
}

/** Whether a masked text is only tags and spaces: nothing for the provider to translate. */
export function onlyProtected(masked: string): boolean {
  return !/\p{L}/u.test(masked.replace(ANY_TAG, ""));
}
