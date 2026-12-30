/*
 * `/.well-known/security.txt` (RFC 9116, story 13-02): how a researcher reports a flaw. The contact
 * is the operator's `SECURITY_CONTACT` (required for the production build); elsewhere the
 * repository's private vulnerability report form stands in.
 */
import { securityContactProblem } from "@/lib/security-contact";
import { siteUrl, type SeoEnv } from "@/lib/seo";

type Env = SeoEnv & { SECURITY_CONTACT?: string };

/** Where a report goes until the operator names an address (development and previews only). */
export const FALLBACK_SECURITY_CONTACT = "https://github.com/LandryPouth/binah-shelf/security/advisories/new";
/** RFC 9116 asks for an expiry under a year: the file is written by the build and good for 180 days after it. */
export const SECURITY_TXT_LIFETIME_DAYS = 180;

/**
 * The file's text for `env` at `now`: Contact, Expires, Preferred-Languages, and Canonical when the
 * site's address is set (production): a preview or a local build announces none, never localhost.
 */
export function securityTxt(env: Env = process.env, now: Date = new Date()): string {
  const configured = env.SECURITY_CONTACT?.trim();
  const contact = configured && !securityContactProblem(configured) ? configured : FALLBACK_SECURITY_CONTACT;
  const expires = new Date(now.getTime() + SECURITY_TXT_LIFETIME_DAYS * 24 * 60 * 60 * 1000);
  expires.setUTCHours(0, 0, 0, 0);
  return [
    `Contact: ${contact}`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    "Preferred-Languages: fr, en",
    ...(env.NEXT_PUBLIC_SITE_URL?.trim() ? [`Canonical: ${siteUrl(env)}/.well-known/security.txt`] : []),
    "",
  ].join("\n");
}
