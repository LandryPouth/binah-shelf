import { safeNext } from "@binah/shared";

/** The rule lives in `@binah/shared` (one implementation, the API holds an equal copy). */
export { safeNext };

/** The sign-in address that brings the reader back to `next` (a path of this site). */
export function loginHref(next: string): string {
  const path = safeNext(next);
  return path === "/" ? "/login" : `/login?next=${encodeURIComponent(path)}`;
}
