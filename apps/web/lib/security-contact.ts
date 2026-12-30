/*
 * The rule of `SECURITY_CONTACT` (story 13-02), apart from `security-txt.ts` because `next.config.ts`
 * reads it through `env.ts`: nothing here may import through the `@/` alias, which Next does not
 * resolve while it loads its config (the build would stop).
 */

/** The names reserved for examples and tests (RFC 2606, RFC 6761): copied from an example, never a real address. */
const PLACEHOLDER_HOST = /(^|\.)(invalid|example|test|localhost|example\.(com|net|org))$/i;
const PLACEHOLDER = "is a placeholder address: give one that is read";

/** Why a contact is refused (RFC 9116: a `mailto:`, `tel:` or `https:` URI), or null. */
export function securityContactProblem(value: string): string | null {
  const mailHost = /^mailto:[^@\s]+@([^@\s]+\.[^@\s]+)$/.exec(value)?.[1];
  if (mailHost) return PLACEHOLDER_HOST.test(mailHost) ? PLACEHOLDER : null;
  if (/^tel:\+\d{6,15}$/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return "must be a mailto:, tel: or https: URI";
    return PLACEHOLDER_HOST.test(url.hostname) ? PLACEHOLDER : null;
  } catch {
    return "must be a mailto:, tel: or https: URI";
  }
}
