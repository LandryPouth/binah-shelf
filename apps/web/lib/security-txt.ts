/*
 * `/.well-known/security.txt` (RFC 9116, story 13-02): how a researcher reports a flaw. The contact
 * is the operator's `SECURITY_CONTACT` (required for the production build); elsewhere the
 * repository's private vulnerability report form stands in.
 */
import { siteUrl, type SeoEnv } from "@/lib/seo";

type Env = SeoEnv & { SECURITY_CONTACT?: string };

/** Where a report goes until the operator names an address (development and previews only). */
export const FALLBACK_SECURITY_CONTACT = "https://github.com/LandryPouth/binah-shelf/security/advisories/new";
/** RFC 9116 asks for an expiry under a year: each answer is good for 180 days from now. */
export const SECURITY_TXT_LIFETIME_DAYS = 180;

/** Why a contact is refused (RFC 9116: a `mailto:`, `tel:` or `https:` URI), or null. */
export function securityContactProblem(value: string): string | null {
  if (/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) || /^tel:\+\d{6,15}$/.test(value)) return null;
  try {
    return new URL(value).protocol === "https:" ? null : "must be a mailto:, tel: or https: URI";
  } catch {
    return "must be a mailto:, tel: or https: URI";
  }
}

/** The file's text for `env` at `now`: Contact, Expires, Preferred-Languages, Canonical. */
export function securityTxt(env: Env = process.env, now: Date = new Date()): string {
  const configured = env.SECURITY_CONTACT?.trim();
  const contact = configured && !securityContactProblem(configured) ? configured : FALLBACK_SECURITY_CONTACT;
  const expires = new Date(now.getTime() + SECURITY_TXT_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
  expires.setUTCHours(0, 0, 0, 0);
  return [
    `Contact: ${contact}`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    "Preferred-Languages: fr, en",
    `Canonical: ${siteUrl(env)}/.well-known/security.txt`,
    "",
  ].join("\n");
}
