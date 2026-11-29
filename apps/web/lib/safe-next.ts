/**
 * Where to go after signing in: a path of this site only. Anything else (an absolute
 * URL, `//host`, a backslash trick, the sign-in pages themselves) falls back to `/`.
 */
export function safeNext(next: string | string[] | undefined | null): string {
  const value = Array.isArray(next) ? next[0] : next;
  if (typeof value !== "string" || value.length > 2048) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  // Control characters (a newline in a header, a NUL): only printable characters pass.
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return "/";
  }
  const path = value.split(/[?#]/)[0]!;
  if (path === "/login" || path === "/signup") return "/";
  return value;
}

/** The sign-in address that brings the reader back to `next` (a path of this site). */
export function loginHref(next: string): string {
  const path = safeNext(next);
  return path === "/" ? "/login" : `/login?next=${encodeURIComponent(path)}`;
}
