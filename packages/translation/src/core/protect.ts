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

/** Between the digits of a phone: space, dot, dash, non-breaking hyphen, no-break or narrow no-break space. */
const SEP = "[ .\\-\\u2011\\u00a0\\u202f]";
/** Never right after a digit or a dash (an ISBN's « 2-07-… »), never right before one. */
const NOT_AFTER = "(?<![\\p{N}\\-\\u2011])";
const NOT_BEFORE = "(?![\\p{N}\\-\\u2011])";
/** An amount's unit: F, FCFA, F CFA, XAF, francs, frs. */
const UNIT = "(?:F\\s?CFA|FCFA|XAF|francs?|frs?|F)";

/**
 * The pieces to keep, most specific first: an email before a link (a domain is inside an email),
 * links before numbers (a link may hold digits), an amount before a phone (« 150.000 FCFA »).
 */
const PATTERNS: readonly RegExp[] = [
  // Emails.
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu,
  // Links: a scheme or www, or a bare domain with a known ending (wa.me/…, monsite.cm).
  /\b(?:https?:\/\/|www\.)[^\s<>"']*[^\s<>"'.,;:!?)]/giu,
  /\b[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.(?:cm|com|net|org|fr|me|ly|io|africa|info|biz|co|gl|link)\b(?:\/[^\s<>"']*[^\s<>"'.,;:!?)])?/giu,
  // Amounts: digits (thousands by space, no-break space or dot) then a unit.
  new RegExp(`(?<![\\p{L}\\p{N}])\\d{1,3}(?:[ \\u00a0\\u202f.]\\d{3})*(?:,\\d+)?\\s?${UNIT}(?![\\p{L}\\p{N}])`, "giu"),
  new RegExp(`(?<![\\p{L}\\p{N}])\\d{4,}(?:,\\d+)?\\s?${UNIT}(?![\\p{L}\\p{N}])`, "giu"),
  // International numbers: + or 00, then at least 8 digits, separators between.
  new RegExp(`(?<![\\p{L}\\p{N}])(?:\\+|00)\\d(?:${SEP}?\\d){7,14}(?![\\p{N}])`, "gu"),
  // Cameroon's country code written without + or 00 (« 237699123456 »).
  new RegExp(`${NOT_AFTER}237${SEP}?[26](?:${SEP}?\\d){8}${NOT_BEFORE}`, "gu"),
  // Cameroon numbers: 9 digits from 6 (mobile) or 2 (landline), separators between.
  new RegExp(`${NOT_AFTER}[26](?:${SEP}?\\d){8}${NOT_BEFORE}`, "gu"),
];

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

/** The spans to protect in `text`: each pattern in turn, a span never overlapping an earlier one. */
function spans(text: string): Array<[number, number]> {
  const taken: Array<[number, number]> = [];
  for (const pattern of PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      taken.push([start, end]);
    }
  }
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
