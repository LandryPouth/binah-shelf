/*
 * The rule of `SECURITY_CONTACT` (story 13-02), apart from `security-txt.ts` because `next.config.ts`
 * reads it through `env.ts`: nothing here may import through the `@/` alias, which Next does not
 * resolve while it loads its config (the build would stop).
 */

/** Why a contact is refused (RFC 9116: a `mailto:`, `tel:` or `https:` URI), or null. */
export function securityContactProblem(value: string): string | null {
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) || /^tel:\+\d{6,15}$/.test(value)) return null;
  try {
    return new URL(value).protocol === "https:" ? null : "must be a mailto:, tel: or https: URI";
  } catch {
    return "must be a mailto:, tel: or https: URI";
  }
}
