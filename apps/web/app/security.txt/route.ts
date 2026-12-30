import { securityTxt } from "@/lib/security-txt";

/**
 * Served at `/.well-known/security.txt` through next.config's rewrite (story 13-02). Written once, by
 * the build: its expiry says how long ago the site was last deployed, instead of renewing for ever.
 */
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(securityTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
