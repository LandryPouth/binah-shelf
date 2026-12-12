import { safeNext } from "@binah/shared";
import { localeOfPath, withLocale, withoutLocale } from "./locale";

/** The rule lives in `@binah/shared` (one implementation, the API holds an equal copy). */
export { safeNext };

/**
 * The sign-in address that brings the reader back to `next` (a path of this site), in the
 * language of `next` (story 12-01): `/en/account` → `/en/login?next=%2Fen%2Faccount`.
 */
export function loginHref(next: string): string {
  const path = safeNext(next);
  const locale = localeOfPath(path);
  const login = locale ? withLocale("/login", locale) : "/login";
  return withoutLocale(path) === "/" ? login : `${login}?next=${encodeURIComponent(path)}`;
}
