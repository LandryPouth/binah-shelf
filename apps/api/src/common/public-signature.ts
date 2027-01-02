import { firstNameAndInitial } from './first-name-and-initial.js';
import { checkPlainText } from './text-guard/text-guard.js';

// A digit of any script, what an address or a link is written with, and their look-alikes.
const NOT_IN_A_NAME = /[\p{N}@/:<⁄∕∶꞉]/u;
const DOT_BEFORE_A_LETTER = /[.。｡](?=\p{L})/u;
// « J.P. », « J.-P. »: a word of initials may hold its dots.
const INITIALS = /^(?:\p{L}\p{M}*\.-?)+$/u;

/**
 * The name a public rating is signed with (« Aïcha N. », story 18-04), or null when the account's
 * name cannot be published: a page says « Un lecteur » then. The name is a person's own free text,
 * and a social account without one is named after its email's local part, which nothing records:
 * a name equal to it is taken for that, whatever the account signed up with.
 */
export function publicSignature(name: string, email: string): string | null {
  const checked = checkPlainText(name, { max: Number.POSITIVE_INFINITY });
  if (!checked.ok || checked.value === '') return null;
  const text = checked.value;
  if (NOT_IN_A_NAME.test(text) || !/\p{L}/u.test(text)) return null;
  if (text.split(/\s+/).some((word) => DOT_BEFORE_A_LETTER.test(word) && !INITIALS.test(word))) return null;
  const localPart = email.slice(0, email.lastIndexOf('@')).normalize('NFKC');
  if (text.toLocaleLowerCase('fr') === localPart.toLocaleLowerCase('fr')) return null;
  return firstNameAndInitial(text);
}
